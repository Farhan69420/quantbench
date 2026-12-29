# Data Coverage Report (2-Year Live Massive 5m Base)

- **Generated (UTC):** `2026-12-29T17:19:00+00:00`
- **Base Timeframe:** `5m` (1m skipped per user preference; `15m` and `1h` derived locally via Polars without inventing gap bars)
- **Lookback Window:** `2025-01-03` to `2026-12-29` (725 days, within Massive free-tier 2-year cap)

## Live Cached Universe

| Symbol | Source Ticker | Available | Data Source | First Bar (UTC) | Last Bar (UTC) | 5m Bars | 15m Bars | 1h Bars | Hash | Notes |
|---|---|---|---|---|---|---:|---:|---:|---|---|
| `XAUUSD` | `C:XAUUSD` | Yes | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 139,796 | 47,065 | 12,246 | `a60be701335103d4` | Forex spot metals feed; verify sparse weekend/holiday periods and never fabricate gap bars. |
| `GBPJPY` | `C:GBPJPY` | Yes | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 136,538 | 45,762 | 11,584 | `7a68317ea91ee2d5` | Forex quote volume is tick/quote count rather than traded notional volume. |
| `USDCHF` | `C:USDCHF` | Yes | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 146,083 | 48,944 | 12,344 | `bc8b1a74554cd81d` | Forex quote volume is tick/quote count rather than traded notional volume. |
| `BTCUSD` | `X:BTCUSD` | Yes | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 208,593 | 69,531 | 17,383 | `c1e331747f7427a1` | 24/7 crypto session with no weekend market close. |
| `NQ` | `NQ` | No | `synthetic_only` | `-` | `-` | 0 | 0 | 0 | `-` | CME E-mini Nasdaq-100 futures requires Massive Futures plan entitlement. |
| `S&P` | `I:SPX` | No | `synthetic_only` | `-` | `-` | 0 | 0 | 0 | `-` | Index feed `I:SPX` returned 403 Forbidden (Indices plan required). |
