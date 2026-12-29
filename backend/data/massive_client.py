"""Massive (Polygon-compatible) market data client with deterministic synthetic fallback."""

from __future__ import annotations

import hashlib
import math
import random
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import polars as pl

from backend.config import (
    BrokerFileConfig,
    RuntimeSettings,
    SymbolsFileConfig,
    get_settings,
    load_broker_config,
    load_symbols_config,
)

CANONICAL_COLUMNS = [
    "timestamp_utc",
    "open",
    "high",
    "low",
    "close",
    "volume",
    "spread_bps",
]

CANONICAL_SCHEMA: dict[str, pl.DataType] = {
    "timestamp_utc": pl.Datetime(time_unit="ms", time_zone="UTC"),
    "open": pl.Float64,
    "high": pl.Float64,
    "low": pl.Float64,
    "close": pl.Float64,
    "volume": pl.Float64,
    "spread_bps": pl.Float64,
}

TIMEFRAME_TO_MASSIVE_RANGE: dict[str, tuple[int, str]] = {
    "1m": (1, "minute"),
    "5m": (5, "minute"),
    "15m": (15, "minute"),
    "1h": (1, "hour"),
    "4h": (4, "hour"),
    "1d": (1, "day"),
}


@dataclass(frozen=True)
class FetchResult:
    symbol: str
    df: pl.DataFrame
    data_source: str  # "massive_live" or "synthetic"
    source_ticker: str
    roll_events: list[dict[str, Any]]
    warnings: list[str]


@dataclass(frozen=True)
class CoverageProbeResult:
    symbol: str
    massive_ticker: str
    available: bool
    data_source: str
    first_bar_utc: str | None
    last_bar_utc: str | None
    bar_count: int
    gap_count: int
    largest_gap_minutes: float
    error: str | None
    notes: str


def empty_bars_df() -> pl.DataFrame:
    return pl.DataFrame(schema=CANONICAL_SCHEMA)


def _third_friday(year: int, month: int) -> date:
    first_day = date(year, month, 1)
    # Friday is weekday() == 4
    offset = (4 - first_day.weekday()) % 7
    first_friday = first_day + timedelta(days=offset)
    return first_friday + timedelta(days=14)


def _subtract_business_days(d: date, n_days: int) -> date:
    current = d
    remaining = n_days
    while remaining > 0:
        current -= timedelta(days=1)
        if current.weekday() < 5:
            remaining -= 1
    return current


def build_imm_contract_schedule(
    root: str,
    start_utc: datetime,
    end_utc: datetime,
) -> list[dict[str, Any]]:
    """Build quarterly IMM futures contract schedule (H/M/U/Z) with 5-business-day pre-expiry roll."""
    imm_months = [(3, "H"), (6, "M"), (9, "U"), (12, "Z")]
    contracts: list[tuple[str, datetime, datetime]] = []

    start_year = start_utc.year - 1
    end_year = end_utc.year + 1
    roll_dates: list[tuple[str, datetime]] = []

    for yr in range(start_year, end_year + 1):
        for month_num, code in imm_months:
            expiry = _third_friday(yr, month_num)
            roll_day = _subtract_business_days(expiry, 5)
            roll_dt = datetime(roll_day.year, roll_day.month, roll_day.day, 21, 0, tzinfo=timezone.utc)
            ticker = f"{root}{code}{str(yr)[-2:]}"
            roll_dates.append((ticker, roll_dt))

    schedule: list[dict[str, Any]] = []
    for idx in range(len(roll_dates)):
        ticker, roll_end = roll_dates[idx]
        seg_start = roll_dates[idx - 1][1] if idx > 0 else datetime(start_year, 1, 1, tzinfo=timezone.utc)
        seg_end = roll_end
        clipped_start = max(seg_start, start_utc)
        clipped_end = min(seg_end, end_utc)
        if clipped_start < clipped_end:
            contracts.append((ticker, clipped_start, clipped_end))
            schedule.append(
                {
                    "contract": ticker,
                    "start_utc": clipped_start.isoformat(),
                    "end_utc": clipped_end.isoformat(),
                    "roll_rule": "5_business_days_before_third_friday",
                }
            )
    return schedule


def _is_market_open(symbol: str, ts_utc: datetime, broker_cfg: BrokerFileConfig) -> bool:
    """Return whether a 1-minute bar naturally occurs at ts_utc (never fabricating gap bars)."""
    sym_cfg = broker_cfg.symbols[symbol]
    if sym_cfg.is_24_7:
        return True

    wd = ts_utc.weekday()  # Mon=0 .. Sun=6
    if symbol in ("XAUUSD", "GBPJPY", "USDCHF"):
        # FX/Metals market: closed Friday 22:00 UTC -> Sunday 22:00 UTC.
        if wd == 5:
            return False
        if wd == 4 and ts_utc.hour >= 22:
            return False
        if wd == 6 and ts_utc.hour < 22:
            return False
        # Realistic daily FX rollover maintenance gap (21:55-22:00 UTC) and occasional XAUUSD sparse lull
        if ts_utc.hour == 21 and ts_utc.minute >= 55:
            return False
        if symbol == "XAUUSD" and ts_utc.hour == 22 and ts_utc.minute < 5:
            return False
        return True

    # Equity index / futures (NQ, S&P): RTH + extended electronic hours in America/New_York
    ny_tz = ZoneInfo(sym_cfg.session_timezone)
    local_dt = ts_utc.astimezone(ny_tz)
    local_wd = local_dt.weekday()
    if local_wd == 5:
        return False
    if local_wd == 6 and local_dt.hour < 18:
        return False
    if local_wd == 4 and local_dt.hour >= 17:
        return False
    # Daily CME maintenance break 17:00-18:00 America/New_York
    if local_dt.hour == 17:
        return False
    # For S&P index (I:SPX), restrict to cash session 09:30 - 16:00 NY
    if symbol == "S&P":
        minutes_since_midnight = local_dt.hour * 60 + local_dt.minute
        return (9 * 60 + 30) <= minutes_since_midnight < (16 * 60)
    return True


def generate_synthetic_1m_bars(
    symbol: str,
    start_utc: datetime,
    end_utc: datetime,
    seed: int = 42,
    symbols_cfg: SymbolsFileConfig | None = None,
    broker_cfg: BrokerFileConfig | None = None,
) -> FetchResult:
    """Generate deterministic synthetic 1m OHLCV bars in canonical schema for offline testing."""
    s_cfg = symbols_cfg or load_symbols_config()
    b_cfg = broker_cfg or load_broker_config()
    if symbol not in s_cfg.symbols or symbol not in b_cfg.symbols:
        raise ValueError(f"Unsupported symbol: {symbol}")

    if start_utc.tzinfo is None or end_utc.tzinfo is None:
        raise ValueError("start_utc and end_utc must be timezone-aware UTC datetimes")

    start_utc = start_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
    end_utc = end_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
    if end_utc <= start_utc:
        return FetchResult(
            symbol=symbol,
            df=empty_bars_df(),
            data_source="synthetic",
            source_ticker=s_cfg.symbols[symbol].massive_ticker,
            roll_events=[],
            warnings=["Empty requested range."],
        )

    sym_broker = b_cfg.symbols[symbol]
    sym_source = s_cfg.symbols[symbol]

    # Anchor deterministic seed on symbol + epoch start so overlapping chunks stay consistent.
    seed_bytes = hashlib.sha256(f"{symbol}:{seed}".encode("utf-8")).digest()
    base_seed = int.from_bytes(seed_bytes[:8], "big")

    # Compute deterministic price walk anchored to 2020-01-01 so chunks align cleanly.
    minutes_per_year = 525_600.0
    sigma_1m = sym_broker.synthetic_annual_vol / math.sqrt(minutes_per_year)
    tick = sym_broker.tick_size

    def _round_tick(val: float) -> float:
        return round(round(val / tick) * tick, 8)

    timestamps: list[datetime] = []
    opens: list[float] = []
    highs: list[float] = []
    lows: list[float] = []
    closes: list[float] = []
    volumes: list[float] = []
    spreads: list[float] = []

    # Advance bar-by-bar using deterministic minute index RNG for stable values across incremental ranges.
    epoch = datetime(2020, 1, 1, tzinfo=timezone.utc)
    start_idx = int((start_utc - epoch).total_seconds() // 60)
    end_idx = int((end_utc - epoch).total_seconds() // 60)

    # Deterministic smooth macro wave + regime trend + local random walk
    rng = random.Random(base_seed + (start_idx // 1440))
    price = sym_broker.synthetic_base_price * (
        1.0
        + 0.08 * math.sin(start_idx / 43200.0)
        + 0.04 * math.cos(start_idx / 11520.0)
    )
    price = max(tick * 10, _round_tick(price))

    current = start_utc
    bar_idx = start_idx
    while current < end_utc:
        if _is_market_open(symbol, current, b_cfg):
            # Re-seed per UTC day for reproducibility across incremental fetches
            if current.hour == 0 and current.minute == 0:
                rng = random.Random(base_seed + (bar_idx // 1440))

            # Mild intraday volatility expansion near session open for ORB & trend clarity
            regime_drift = 0.000015 * math.sin(bar_idx / 240.0)
            shock = rng.gauss(regime_drift, sigma_1m)
            # Occasional momentum impulse burst (~1% of bars)
            if rng.random() < 0.01:
                shock *= 2.4

            o = price
            c = max(tick * 10, _round_tick(o * math.exp(shock)))
            wick_up = abs(rng.gauss(0.0, sigma_1m * 0.65)) * max(o, c)
            wick_dn = abs(rng.gauss(0.0, sigma_1m * 0.65)) * min(o, c)
            h = _round_tick(max(o, c) + wick_up)
            l = max(tick * 5, _round_tick(min(o, c) - wick_dn))
            if l > min(o, c):
                l = min(o, c)
            if h < max(o, c):
                h = max(o, c)

            if sym_source.volume_semantics == "index_no_volume":
                vol = 0.0
            elif sym_source.volume_semantics == "quote_count":
                vol = float(int(max(1, rng.lognormvariate(3.8, 0.55))))
            else:
                vol = round(max(0.1, rng.lognormvariate(5.0, 0.7)), 2)

            timestamps.append(current)
            opens.append(o)
            highs.append(h)
            lows.append(l)
            closes.append(c)
            volumes.append(vol)
            spreads.append(float(sym_broker.spread_bps))
            price = c

        current += timedelta(minutes=1)
        bar_idx += 1

    if not timestamps:
        df = empty_bars_df()
    else:
        df = pl.DataFrame(
            {
                "timestamp_utc": timestamps,
                "open": opens,
                "high": highs,
                "low": lows,
                "close": closes,
                "volume": volumes,
                "spread_bps": spreads,
            },
            schema=CANONICAL_SCHEMA,
        )

    roll_events = (
        build_imm_contract_schedule("NQ", start_utc, end_utc)
        if symbol == "NQ"
        else []
    )

    return FetchResult(
        symbol=symbol,
        df=df,
        data_source="synthetic",
        source_ticker=sym_source.massive_ticker,
        roll_events=roll_events,
        warnings=[
            "Synthetic deterministic bars generated (--dry-run or MASSIVE_API_KEY not configured)."
        ],
    )


class MassiveClient:
    """Client for Massive (Polygon-compatible) REST endpoints with pagination & rate-limit backoff."""

    def __init__(
        self,
        settings: RuntimeSettings | None = None,
        symbols_cfg: SymbolsFileConfig | None = None,
        broker_cfg: BrokerFileConfig | None = None,
        timeout_seconds: float = 30.0,
        max_retries: int = 8,
    ) -> None:
        self.settings = settings or get_settings()
        self.symbols_cfg = symbols_cfg or load_symbols_config()
        self.broker_cfg = broker_cfg or load_broker_config()
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries

    def _headers(self) -> dict[str, str]:
        if not self.settings.has_massive_key:
            return {}
        return {"Authorization": f"Bearer {self.settings.massive_api_key}"}

    def _request_with_backoff(
        self,
        client: httpx.Client,
        url: str,
        params: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        delay = 15.0
        last_error: Exception | None = None
        for attempt in range(self.max_retries):
            try:
                resp = client.get(url, params=params, headers=self._headers())
                if resp.status_code == 429 or resp.status_code >= 500:
                    retry_after = resp.headers.get("Retry-After")
                    if retry_after and retry_after.replace(".", "", 1).isdigit():
                        sleep_sec = float(retry_after)
                    elif resp.status_code == 429:
                        sleep_sec = min(delay, 65.0)
                    else:
                        sleep_sec = min(2.0 * (2**attempt), 30.0)
                    time.sleep(sleep_sec)
                    delay = min(delay + 15.0, 65.0)
                    continue
                resp.raise_for_status()
                return resp.json()
            except httpx.HTTPError as exc:
                last_error = exc
                if attempt + 1 < self.max_retries:
                    time.sleep(min(2.0 * (2**attempt), 30.0))
                else:
                    raise
        if last_error is not None:
            raise last_error
        raise RuntimeError("Request failed without response")

    def _fetch_live_v2_aggs(
        self,
        ticker: str,
        start_utc: datetime,
        end_utc: datetime,
        spread_bps: float,
        zero_volume: bool = False,
        timeframe: str = "5m",
        page_pause_seconds: float = 0.0,
    ) -> pl.DataFrame:
        if timeframe not in TIMEFRAME_TO_MASSIVE_RANGE:
            raise ValueError(f"Unsupported Massive timeframe: {timeframe}")
        mult, span = TIMEFRAME_TO_MASSIVE_RANGE[timeframe]
        from_ms = int(start_utc.timestamp() * 1000)
        to_ms = int(end_utc.timestamp() * 1000)
        url = (
            f"{self.settings.massive_base_url}"
            f"/v2/aggs/ticker/{ticker}/range/{mult}/{span}/{from_ms}/{to_ms}"
        )
        params: dict[str, Any] | None = {
            "adjusted": "true",
            "sort": "asc",
            "limit": 50000,
        }

        rows: list[dict[str, Any]] = []
        with httpx.Client(timeout=self.timeout_seconds) as client:
            next_url: str | None = url
            first_page = True
            while next_url:
                if not first_page and page_pause_seconds > 0:
                    time.sleep(page_pause_seconds)
                payload = self._request_with_backoff(
                    client,
                    next_url,
                    params=params if first_page else None,
                )
                first_page = False
                for bar in payload.get("results") or []:
                    ts_ms = int(bar["t"])
                    ts_dt = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc)
                    rows.append(
                        {
                            "timestamp_utc": ts_dt,
                            "open": float(bar["o"]),
                            "high": float(bar["h"]),
                            "low": float(bar["l"]),
                            "close": float(bar["c"]),
                            "volume": 0.0 if zero_volume else float(bar.get("v", 0.0) or 0.0),
                            "spread_bps": float(spread_bps),
                        }
                    )
                next_url = payload.get("next_url")

        if not rows:
            return empty_bars_df()
        return (
            pl.DataFrame(rows, schema=CANONICAL_SCHEMA)
            .unique(subset=["timestamp_utc"], keep="last")
            .sort("timestamp_utc")
        )

    def fetch_bars(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        timeframe: str = "5m",
        dry_run: bool = False,
        seed: int = 42,
        page_pause_seconds: float = 0.0,
    ) -> FetchResult:
        """Fetch OHLCV bars at the requested base timeframe (5m or 1m) from Massive or synthetic."""
        if symbol not in self.symbols_cfg.symbols:
            raise ValueError(
                f"Unknown symbol: {symbol}. Valid: {list(self.symbols_cfg.symbols.keys())}"
            )
        if timeframe not in TIMEFRAME_TO_MASSIVE_RANGE:
            raise ValueError(f"Unsupported timeframe: {timeframe}")

        if dry_run or not self.settings.has_massive_key:
            base = generate_synthetic_1m_bars(
                symbol=symbol,
                start_utc=start_utc,
                end_utc=end_utc,
                seed=seed,
                symbols_cfg=self.symbols_cfg,
                broker_cfg=self.broker_cfg,
            )
            if timeframe == "1m" or base.df.height == 0:
                return base
            resampled = (
                base.df.group_by_dynamic(
                    index_column="timestamp_utc",
                    every=timeframe,
                    closed="left",
                    label="left",
                )
                .agg(
                    [
                        pl.col("open").first().alias("open"),
                        pl.col("high").max().alias("high"),
                        pl.col("low").min().alias("low"),
                        pl.col("close").last().alias("close"),
                        pl.col("volume").sum().alias("volume"),
                        pl.col("spread_bps").mean().alias("spread_bps"),
                    ]
                )
                .sort("timestamp_utc")
            )
            return FetchResult(
                symbol=symbol,
                df=resampled,
                data_source=base.data_source,
                source_ticker=base.source_ticker,
                roll_events=base.roll_events,
                warnings=base.warnings,
            )

        sym_src = self.symbols_cfg.symbols[symbol]
        sym_brk = self.broker_cfg.symbols[symbol]
        roll_events: list[dict[str, Any]] = []
        warnings: list[str] = []

        if symbol == "NQ" and sym_src.massive_ticker == "NQ":
            schedule = build_imm_contract_schedule("NQ", start_utc, end_utc)
            frames: list[pl.DataFrame] = []
            for seg in schedule:
                seg_start = datetime.fromisoformat(seg["start_utc"])
                seg_end = datetime.fromisoformat(seg["end_utc"])
                seg_df = self._fetch_live_v2_aggs(
                    ticker=seg["contract"],
                    start_utc=seg_start,
                    end_utc=seg_end,
                    spread_bps=sym_brk.spread_bps,
                    timeframe=timeframe,
                    page_pause_seconds=page_pause_seconds,
                )
                if seg_df.height > 0:
                    frames.append(seg_df)
                    roll_events.append(seg)
            df = (
                pl.concat(frames).unique(subset=["timestamp_utc"], keep="last").sort("timestamp_utc")
                if frames
                else empty_bars_df()
            )
            source_label = "massive_live"
        else:
            df = self._fetch_live_v2_aggs(
                ticker=sym_src.massive_ticker,
                start_utc=start_utc,
                end_utc=end_utc,
                spread_bps=sym_brk.spread_bps,
                zero_volume=(sym_src.volume_semantics == "index_no_volume"),
                timeframe=timeframe,
                page_pause_seconds=page_pause_seconds,
            )
            if sym_src.asset_class == "index_proxy":
                source_label = f"massive_proxy_{sym_src.massive_ticker.lower()}"
            else:
                source_label = "massive_live"

        return FetchResult(
            symbol=symbol,
            df=df,
            data_source=source_label,
            source_ticker=sym_src.massive_ticker,
            roll_events=roll_events,
            warnings=warnings,
        )

    def fetch_1m_bars(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        dry_run: bool = False,
        seed: int = 42,
    ) -> FetchResult:
        """Backwards-compatible wrapper fetching 1m bars."""
        return self.fetch_bars(
            symbol=symbol,
            start_utc=start_utc,
            end_utc=end_utc,
            timeframe="1m",
            dry_run=dry_run,
            seed=seed,
        )

    def probe_symbol(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        dry_run: bool = False,
    ) -> CoverageProbeResult:
        """Probe a single symbol and compute bar count, range, and gap statistics."""
        sym_src = self.symbols_cfg.symbols[symbol]
        try:
            res = self.fetch_1m_bars(symbol, start_utc, end_utc, dry_run=dry_run)
            df = res.df
            if df.height == 0:
                return CoverageProbeResult(
                    symbol=symbol,
                    massive_ticker=sym_src.massive_ticker,
                    available=False,
                    data_source=res.data_source,
                    first_bar_utc=None,
                    last_bar_utc=None,
                    bar_count=0,
                    gap_count=0,
                    largest_gap_minutes=0.0,
                    error="No bars returned for requested window.",
                    notes=sym_src.notes,
                )

            diffs = df.select(
                (pl.col("timestamp_utc").diff().dt.total_seconds() / 60.0).alias("gap_min")
            ).drop_nulls()
            gaps = diffs.filter(pl.col("gap_min") > 1.0)
            largest_gap = float(gaps["gap_min"].max()) if gaps.height > 0 else 0.0
            first_ts = df["timestamp_utc"][0].isoformat()
            last_ts = df["timestamp_utc"][-1].isoformat()

            return CoverageProbeResult(
                symbol=symbol,
                massive_ticker=sym_src.massive_ticker,
                available=True,
                data_source=res.data_source,
                first_bar_utc=first_ts,
                last_bar_utc=last_ts,
                bar_count=df.height,
                gap_count=gaps.height,
                largest_gap_minutes=round(largest_gap, 2),
                error=None,
                notes=sym_src.notes,
            )
        except Exception as exc:
            return CoverageProbeResult(
                symbol=symbol,
                massive_ticker=sym_src.massive_ticker,
                available=False,
                data_source="massive_live" if (not dry_run and self.settings.has_massive_key) else "synthetic",
                first_bar_utc=None,
                last_bar_utc=None,
                bar_count=0,
                gap_count=0,
                largest_gap_minutes=0.0,
                error=str(exc),
                notes=sym_src.notes,
            )
