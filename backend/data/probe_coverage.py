"""Coverage probe runner that inspects all universe symbols and writes docs/DATA_COVERAGE.md."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

from backend.config import PROJECT_ROOT, get_settings, load_symbols_config
from backend.data.massive_client import CoverageProbeResult, MassiveClient


def run_coverage_probe(
    dry_run: bool = False,
    lookback_days: int = 14,
    output_path: Path | None = None,
) -> list[CoverageProbeResult]:
    """Probe every symbol in config/symbols.json and render docs/DATA_COVERAGE.md."""
    settings = get_settings()
    symbols_cfg = load_symbols_config()
    client = MassiveClient(settings=settings, symbols_cfg=symbols_cfg)

    effective_dry_run = dry_run or not settings.has_massive_key
    end_utc = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    start_utc = end_utc - timedelta(days=lookback_days)

    results: list[CoverageProbeResult] = []
    for symbol in symbols_cfg.symbols:
        results.append(
            client.probe_symbol(
                symbol=symbol,
                start_utc=start_utc,
                end_utc=end_utc,
                dry_run=effective_dry_run,
            )
        )

    out_file = output_path or (PROJECT_ROOT / "docs" / "DATA_COVERAGE.md")
    out_file.parent.mkdir(parents=True, exist_ok=True)

    mode_label = (
        "Synthetic Dry-Run (`MASSIVE_API_KEY` not configured or `--dry-run` enabled)"
        if effective_dry_run
        else f"Massive Live API (`{settings.massive_base_url}`)"
    )

    lines = [
        "# Data Coverage Report",
        "",
        f"- **Generated (UTC):** `{end_utc.isoformat()}`",
        f"- **Probe Mode:** {mode_label}",
        f"- **Probe Window:** `{start_utc.isoformat()}` to `{end_utc.isoformat()}` ({lookback_days} days sample; full ingest defaults to 730 days / 2 years)",
        "",
        "> **Transparency Notice:** Synthetic dry-run bars are strictly for offline development and automated tests. They are labeled `data_source = \"synthetic\"` in Parquet metadata, run `metadata.json`, and the UI. To probe live market coverage, configure `MASSIVE_API_KEY` in `.env` and run `python -m backend.data.probe_coverage`.",
        "",
        "## Universe Coverage Matrix",
        "",
        "| Symbol | Source Ticker | Available | Data Source | First Bar (UTC) | Last Bar (UTC) | 1m Bars | Gaps > 1m | Largest Gap (min) | Error | Notes |",
        "|---|---|---|---|---|---|---:|---:|---:|---|---|",
    ]

    for r in results:
        clean_err = (r.error or "None").replace("\r", " ").replace("\n", " ").replace("|", "/")
        lines.append(
            f"| `{r.symbol}` | `{r.massive_ticker}` | {'Yes' if r.available else 'No'} "
            f"| `{r.data_source}` | `{r.first_bar_utc or '-'}` | `{r.last_bar_utc or '-'}` "
            f"| {r.bar_count} | {r.gap_count} | {r.largest_gap_minutes} "
            f"| {clean_err} | {r.notes} |"
        )

    lines.extend(
        [
            "",
            "## Roll & Volume Conventions",
            "",
            "- **Forex (`XAUUSD`, `GBPJPY`, `USDCHF`):** `volume` represents tick/quote count, not traded notional volume. Weekend closures (Fri 22:00 UTC to Sun 22:00 UTC) and rollover maintenance gaps are preserved—no bars are fabricated across gaps.",
            "- **Crypto (`BTCUSD`):** 24/7 continuous session with traded volume.",
            "- **Futures (`NQ`):** Quarterly CME IMM contracts (`H`, `M`, `U`, `Z`) stitched continuously with a 5-business-day pre-third-Friday roll rule. Roll timestamps are recorded in `FetchResult.roll_events`.",
            "- **Index (`S&P`):** `I:SPX` carries zero volume (`0.0`) by exchange convention; ES futures fallback requires Futures plan entitlement (never substituted silently without user approval).",
            "- **Derived Timeframes:** `5m`, `15m`, and `1h` are resampled locally from cached `1m` Parquet bars via Polars `group_by_dynamic` without inventing empty buckets across market closures.",
            "",
        ]
    )

    out_file.write_text("\n".join(lines), encoding="utf-8")
    return results


if __name__ == "__main__":
    probe_results = run_coverage_probe()
    for item in probe_results:
        print(
            f"{item.symbol:7s} | {item.data_source:12s} | available={item.available} "
            f"| bars={item.bar_count:6d} | gaps={item.gap_count:4d} | max_gap_min={item.largest_gap_minutes}"
        )
