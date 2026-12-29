# Data Coverage Report

- **Generated (UTC):** `2026-12-29T07:58:00+00:00`
- **Probe Mode:** Massive Live API (`https://api.massive.com`)
- **Probe Window:** `2026-12-15T07:58:00+00:00` to `2026-12-29T07:58:00+00:00` (14 days sample; full ingest defaults to 730 days / 2 years)

> **Transparency Notice:** Synthetic dry-run bars are strictly for offline development and automated tests. They are labeled `data_source = "synthetic"` in Parquet metadata, run `metadata.json`, and the UI. To probe live market coverage, configure `MASSIVE_API_KEY` in `.env` and run `python -m backend.data.probe_coverage`.

## Universe Coverage Matrix

| Symbol | Source Ticker | Available | Data Source | First Bar (UTC) | Last Bar (UTC) | 1m Bars | Gaps > 1m | Largest Gap (min) | Error | Notes |
|---|---|---|---|---|---|---:|---:|---:|---|---|
| `XAUUSD` | `C:XAUUSD` | Yes | `massive_live` | `2026-12-15T07:58:00+00:00` | `2026-12-28T23:59:00+00:00` | 11653 | 12 | 4381.0 | None | Forex spot metals feed; verify sparse weekend/holiday periods and never fabricate gap bars. |
| `GBPJPY` | `C:GBPJPY` | Yes | `massive_live` | `2026-12-15T07:58:00+00:00` | `2026-12-28T23:59:00+00:00` | 12223 | 22 | 2881.0 | None | Forex quote volume is tick/quote count rather than traded notional volume. |
| `USDCHF` | `C:USDCHF` | Yes | `massive_live` | `2026-12-15T07:58:00+00:00` | `2026-12-28T23:59:00+00:00` | 12182 | 18 | 2881.0 | None | Forex quote volume is tick/quote count rather than traded notional volume. |
| `BTCUSD` | `X:BTCUSD` | Yes | `massive_live` | `2026-12-15T07:58:00+00:00` | `2026-12-28T23:59:00+00:00` | 19682 | 0 | 0.0 | None | 24/7 crypto session with no weekend market close. |
| `NQ` | `NQ` | No | `massive_live` | `-` | `-` | 0 | 0 | 0.0 | No bars returned for requested window. | CME E-mini Nasdaq-100 futures continuous series; requires Futures entitlement on Massive. |
| `S&P` | `I:SPX` | No | `massive_live` | `-` | `-` | 0 | 0 | 0.0 | Client error '403 Forbidden' for url 'https://api.massive.com/v2/aggs/ticker/I:SPX/range/1/minute/1797321480000/1798531080000?adjusted=true&sort=asc&limit=50000' (Indices entitlement required) | Index feed I:SPX carries zero/null volume by exchange convention; ES futures requires Futures plan. |

## Roll & Volume Conventions

- **Forex (`XAUUSD`, `GBPJPY`, `USDCHF`):** `volume` represents tick/quote count, not traded notional volume. Weekend closures (Fri 22:00 UTC to Sun 22:00 UTC) and rollover maintenance gaps are preserved—no bars are fabricated across gaps.
- **Crypto (`BTCUSD`):** 24/7 continuous session with traded volume.
- **Futures (`NQ`):** Quarterly CME IMM contracts (`H`, `M`, `U`, `Z`) stitched continuously with a 5-business-day pre-third-Friday roll rule. Roll timestamps are recorded in `FetchResult.roll_events`.
- **Index (`S&P`):** `I:SPX` carries zero volume (`0.0`) by exchange convention; ES futures fallback requires Futures plan entitlement (never substituted silently without user approval).
- **Derived Timeframes:** `5m`, `15m`, and `1h` are resampled locally from cached `1m` Parquet bars via Polars `group_by_dynamic` without inventing empty buckets across market closures.
