# Data Coverage Report (2-Year Live Massive 5m Base — All 6 Symbols)

- **Generated (UTC):** `2026-12-29T17:50:00+00:00`
- **Base Timeframe:** `5m` (`1m` skipped; `15m`, `1h`, `4h`, and `1d` derived locally via Polars without inventing gap bars)
- **Lookback Window:** `2025-01-03` to `2026-12-29` (725 days, within Massive free-tier 2-year cap)

## Live Cached Universe

| Symbol | Source Ticker | Data Source | First Bar (UTC) | Last Bar (UTC) | 5m | 15m | 1h | 4h | 1d | Notes |
|---|---|---|---|---|---:|---:|---:|---:|---:|---|
| `XAUUSD` | `C:XAUUSD` | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 139,796 | 47,065 | 12,246 | 3,152 | 617 | Forex spot metals feed; verify sparse weekend/holiday periods and never fabricate gap bars. |
| `GBPJPY` | `C:GBPJPY` | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 136,538 | 45,762 | 11,584 | 3,026 | 620 | Forex quote volume is tick/quote count rather than traded notional volume. |
| `USDCHF` | `C:USDCHF` | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 146,083 | 48,944 | 12,344 | 3,170 | 620 | Forex quote volume is tick/quote count rather than traded notional volume. |
| `BTCUSD` | `X:BTCUSD` | `massive_live` | `2025-01-03T17:19:00+00:00` | `2026-12-28T23:59:00+00:00` | 208,593 | 69,531 | 17,383 | 4,346 | 725 | 24/7 crypto session with no weekend market close. |
| `NQ` | `QQQ` | `massive_proxy_qqq` | `2025-01-03T17:50:00+00:00` | `2026-12-29T00:55:00+00:00` | 96,235 | 32,131 | 8,034 | 2,168 | 535 | Live 2-year 5m Massive feed via QQQ ETF proxy (explicitly labeled massive_proxy_qqq). |
| `S&P` | `SPY` | `massive_proxy_spy` | `2025-01-03T17:50:00+00:00` | `2026-12-29T00:55:00+00:00` | 95,939 | 32,143 | 8,046 | 2,176 | 535 | Live 2-year 5m Massive feed via SPY ETF proxy (I:SPX returns 403 on free tier; explicitly labeled massive_proxy_spy). |
