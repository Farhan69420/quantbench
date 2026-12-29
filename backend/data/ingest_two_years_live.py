"""Ingest 2 years of live Massive 5m OHLCV bars (deriving 15m, 1h, 4h, 1d locally) for all 6 symbols."""

from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

from backend.config import PROJECT_ROOT, get_settings, load_symbols_config
from backend.data.cache import ParquetBarCache, resample_bars
from backend.data.massive_client import MassiveClient

ALL_UNIVERSE_SYMBOLS = ("XAUUSD", "GBPJPY", "USDCHF", "BTCUSD", "NQ", "S&P")
DERIVED_TFS = ("15m", "1h", "4h", "1d")


def ingest_two_years_5m(
    symbols: tuple[str, ...] = ALL_UNIVERSE_SYMBOLS,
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
    api_calls_made = 0

    for idx, sym in enumerate(symbols):
        existing_source = cache.get_data_source(sym)
        existing_5m = cache.load_bars(sym, "5m")

        # If we already have full live/proxy 5m data cached, just ensure 15m/1h/4h/1d are derived!
        if existing_source.startswith("massive_") and existing_5m.height > 20_000:
            print(
                f"[{idx + 1}/{len(symbols)}] {sym} already cached ({existing_source}, {existing_5m.height:,} 5m bars) — deriving 4h & 1d...",
                flush=True,
            )
            for tf in DERIVED_TFS:
                if not cache.list_partition_files(sym, tf):
                    derived_df = resample_bars(existing_5m, tf)
                    cache.write_bars(sym, tf, derived_df, data_source=existing_source)
            data_source = existing_source
            df_5m = existing_5m
        else:
            if api_calls_made > 0:
                time.sleep(page_pause_seconds)
            print(
                f"[{idx + 1}/{len(symbols)}] Ingesting {sym} ({symbols_cfg.symbols[sym].massive_ticker}, {lookback_days}d @ 5m base)...",
                flush=True,
            )
            summary = cache.ingest_symbol(
                symbol=sym,
                start_utc=start_utc,
                end_utc=end_utc,
                dry_run=False,
                client=client,
                base_timeframe="5m",
                derive_timeframes=DERIVED_TFS,
                page_pause_seconds=page_pause_seconds,
                replace_synthetic_with_live=True,
            )
            api_calls_made += 1
            data_source = summary.data_source
            df_5m = cache.load_bars(sym, "5m")

        df_15m = cache.load_bars(sym, "15m")
        df_1h = cache.load_bars(sym, "1h")
        df_4h = cache.load_bars(sym, "4h")
        df_1d = cache.load_bars(sym, "1d")
        first_ts = df_5m["timestamp_utc"][0].isoformat() if df_5m.height > 0 else "-"
        last_ts = df_5m["timestamp_utc"][-1].isoformat() if df_5m.height > 0 else "-"
        row = {
            "symbol": sym,
            "ticker": symbols_cfg.symbols[sym].massive_ticker,
            "data_source": data_source,
            "first_bar_utc": first_ts,
            "last_bar_utc": last_ts,
            "bars_5m": df_5m.height,
            "bars_15m": df_15m.height,
            "bars_1h": df_1h.height,
            "bars_4h": df_4h.height,
            "bars_1d": df_1d.height,
        }
        report_rows.append(row)
        print(
            f"  -> {sym}: {data_source} | 5m={df_5m.height:,} | 15m={df_15m.height:,} "
            f"| 1h={df_1h.height:,} | 4h={df_4h.height:,} | 1d={df_1d.height:,} | {first_ts[:10]} -> {last_ts[:10]}",
            flush=True,
        )

    doc_path = PROJECT_ROOT / "docs" / "DATA_COVERAGE.md"
    lines = [
        "# Data Coverage Report (2-Year Live Massive 5m Base — All 6 Symbols)",
        "",
        f"- **Generated (UTC):** `{end_utc.isoformat()}`",
        f"- **Base Timeframe:** `5m` (`1m` skipped; `15m`, `1h`, `4h`, and `1d` derived locally via Polars without inventing gap bars)",
        f"- **Lookback Window:** `{start_utc.date()}` to `{end_utc.date()}` ({lookback_days} days, within Massive free-tier 2-year cap)",
        "",
        "## Live Cached Universe",
        "",
        "| Symbol | Source Ticker | Data Source | First Bar (UTC) | Last Bar (UTC) | 5m | 15m | 1h | 4h | 1d | Notes |",
        "|---|---|---|---|---|---:|---:|---:|---:|---:|---|",
    ]
    for r in report_rows:
        sym = str(r["symbol"])
        lines.append(
            f"| `{sym}` | `{r['ticker']}` | `{r['data_source']}` "
            f"| `{r['first_bar_utc']}` | `{r['last_bar_utc']}` "
            f"| {r['bars_5m']:,} | {r['bars_15m']:,} | {r['bars_1h']:,} "
            f"| {r['bars_4h']:,} | {r['bars_1d']:,} | {symbols_cfg.symbols[sym].notes} |"
        )
    lines.append("")
    doc_path.write_text("\n".join(lines), encoding="utf-8")
    return report_rows


if __name__ == "__main__":
    ingest_two_years_5m()
