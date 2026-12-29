# Data Coverage Report

- **Generated (UTC):** `2026-12-29T06:08:00+00:00`
- **Probe Mode:** Synthetic Dry-Run (`MASSIVE_API_KEY` not configured or `--dry-run` enabled)
- **Probe Window:** `2026-12-15T06:08:00+00:00` to `2026-12-29T06:08:00+00:00` (14 days sample; full ingest defaults to 730 days / 2 years)

> **Transparency Notice:** Synthetic dry-run bars are strictly for offline development and automated tests. They are labeled `data_source = "synthetic"` in Parquet metadata, run `metadata.json`, and the UI. To probe live market coverage, configure `MASSIVE_API_KEY` in `.env` and run `python -m backend.data.probe_coverage`.

## Universe Coverage Matrix

| Symbol | Source Ticker | Available | Data Source | First Bar (UTC) | Last Bar (UTC) | 1m Bars | Gaps > 1m | Largest Gap (min) | Error | Notes |
|---|---|---|---|---|---|---:|---:|---:|---|---|
| `XAUUSD` | `C:XAUUSD` | Yes | `synthetic` | `2026-12-15T06:08:00+00:00` | `2026-12-29T06:07:00+00:00` | 14300 | 10 | 2891.0 | None | Forex spot metals feed; verify sparse weekend/holiday periods and never fabricate gap bars. |
| `GBPJPY` | `C:GBPJPY` | Yes | `synthetic` | `2026-12-15T06:08:00+00:00` | `2026-12-29T06:07:00+00:00` | 14350 | 10 | 2886.0 | None | Forex quote volume is tick/quote count rather than traded notional volume. |
| `USDCHF` | `C:USDCHF` | Yes | `synthetic` | `2026-12-15T06:08:00+00:00` | `2026-12-29T06:07:00+00:00` | 14350 | 10 | 2886.0 | None | Forex quote volume is tick/quote count rather than traded notional volume. |
| `BTCUSD` | `X:BTCUSD` | Yes | `synthetic` | `2026-12-15T06:08:00+00:00` | `2026-12-29T06:07:00+00:00` | 20160 | 0 | 0.0 | None | 24/7 crypto session with no weekend market close. |
| `NQ` | `NQ` | Yes | `synthetic` | `2026-12-15T06:08:00+00:00` | `2026-12-29T06:07:00+00:00` | 13800 | 10 | 2941.0 | None | CME E-mini Nasdaq-100 futures continuous series; requires Futures entitlement on Massive. |
| `S&P` | `I:SPX` | Yes | `synthetic` | `2026-12-15T14:30:00+00:00` | `2026-12-28T20:59:00+00:00` | 3900 | 9 | 3931.0 | None | Index feed I:SPX carries zero/null volume by exchange convention; ES futures requires Futures plan. |

## Roll & Volume Conventions

- **Forex (`XAUUSD`, `GBPJPY`, `USDCHF`):** `volume` represents tick/quote count, not traded notional volume. Weekend closures (Fri 22:00 UTC to Sun 22:00 UTC) and rollover maintenance gaps are preserved—no bars are fabricated across gaps.
- **Crypto (`BTCUSD`):** 24/7 continuous session with traded volume.
- **Futures (`NQ`):** Quarterly CME IMM contracts (`H`, `M`, `U`, `Z`) stitched continuously with a 5-business-day pre-third-Friday roll rule. Roll timestamps are recorded in `FetchResult.roll_events`.
- **Index (`S&P`):** `I:SPX` carries zero volume (`0.0`) by exchange convention; ES futures fallback requires Futures plan entitlement (never substituted silently without user approval).
- **Derived Timeframes:** `5m`, `15m`, and `1h` are resampled locally from cached `1m` Parquet bars via Polars `group_by_dynamic` without inventing empty buckets across market closures.
