"""Ingest 2 years of live Massive 5m OHLCV bars (deriving 15m and 1h locally) for entitled symbols."""

from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

from backend.config import PROJECT_ROOT, get_settings, load_symbols_config
from backend.data.cache import ParquetBarCache
from backend.data.massive_client import MassiveClient

LIVE_FREE_TIER_SYMBOLS = ("XAUUSD", "GBPJPY", "USDCHF", "BTCUSD")


def ingest_two_years_5m(
    symbols: tuple[str, ...] = LIVE_FREE_TIER_SYMBOLS,
    lookback_days: int = 725,
    page_pause_seconds: float = 12.5,
) -> list[dict[str, object]]:
    settings = get_settings()
    if not settings.has_massive_key:
        raise RuntimeError("MASSIVE_API_KEY is not configured in .env")

    client = MassiveClient(settings=settings)
    cache = ParquetBarCache()
    symbols_cfg = load_symbols_config()

    end_utc = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    start_utc = end_utc - timedelta(days=lookback_days)

    report_rows: list[dict[str, object]] = []
    for idx, sym in enumerate(symbols):
        if idx > 0:
            time.sleep(page_pause_seconds)
        print(f"[{idx + 1}/{len(symbols)}] Ingesting {sym} ({lookback_days}d @ 5m base)...", flush=True)
        summary = cache.ingest_symbol(
            symbol=sym,
            start_utc=start_utc,
            end_utc=end_utc,
            dry_run=False,
            client=client,
            base_timeframe="5m",
            derive_timeframes=("15m", "1h"),
            page_pause_seconds=page_pause_seconds,
            replace_synthetic_with_live=True,
        )
        df_5m = cache.load_bars(sym, "5m")
        df_15m = cache.load_bars(sym, "15m")
        df_1h = cache.load_bars(sym, "1h")
        first_ts = df_5m["timestamp_utc"][0].isoformat() if df_5m.height > 0 else "-"
        last_ts = df_5m["timestamp_utc"][-1].isoformat() if df_5m.height > 0 else "-"
        row = {
            "symbol": sym,
            "ticker": symbols_cfg.symbols[sym].massive_ticker,
            "data_source": summary.data_source,
            "first_bar_utc": first_ts,
            "last_bar_utc": last_ts,
            "bars_5m": df_5m.height,
            "bars_15m": df_15m.height,
            "bars_1h": df_1h.height,
            "data_hash": summary.data_hash[:16],
        }
        report_rows.append(row)
        print(
            f"  -> {sym}: {summary.data_source} | 5m={df_5m.height:,} | 15m={df_15m.height:,} "
            f"| 1h={df_1h.height:,} | {first_ts[:10]} -> {last_ts[:10]}",
            flush=True,
        )

    # Refresh docs/DATA_COVERAGE.md with real 2-year 5m cache stats
    doc_path = PROJECT_ROOT / "docs" / "DATA_COVERAGE.md"
    lines = [
        "# Data Coverage Report (2-Year Live Massive 5m Base)",
        "",
        f"- **Generated (UTC):** `{end_utc.isoformat()}`",
        f"- **Base Timeframe:** `5m` (1m skipped per user preference; `15m` and `1h` derived locally via Polars without inventing gap bars)",
        f"- **Lookback Window:** `{start_utc.date()}` to `{end_utc.date()}` ({lookback_days} days, within Massive free-tier 2-year cap)",
        "",
        "## Live Cached Universe",
        "",
        "| Symbol | Source Ticker | Available | Data Source | First Bar (UTC) | Last Bar (UTC) | 5m Bars | 15m Bars | 1h Bars | Hash | Notes |",
        "|---|---|---|---|---|---|---:|---:|---:|---|---|",
    ]
    for r in report_rows:
        sym = str(r["symbol"])
        lines.append(
            f"| `{sym}` | `{r['ticker']}` | Yes | `{r['data_source']}` "
            f"| `{r['first_bar_utc']}` | `{r['last_bar_utc']}` "
            f"| {r['bars_5m']:,} | {r['bars_15m']:,} | {r['bars_1h']:,} "
            f"| `{r['data_hash']}` | {symbols_cfg.symbols[sym].notes} |"
        )
    lines.extend(
        [
            "| `NQ` | `NQ` | No | `synthetic_only` | `-` | `-` | 0 | 0 | 0 | `-` | CME E-mini Nasdaq-100 futures requires Massive Futures plan entitlement. |",
            "| `S&P` | `I:SPX` | No | `synthetic_only` | `-` | `-` | 0 | 0 | 0 | `-` | Index feed `I:SPX` returned 403 Forbidden (Indices plan required). |",
            "",
        ]
    )
    doc_path.write_text("\n".join(lines), encoding="utf-8")
    return report_rows


if __name__ == "__main__":
    ingest_two_years_5m()
