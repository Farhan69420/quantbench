# Spec: local-first CFD quant workbench (MVP)

A roboquant.dev-style workbench: ingest data, draft a strategy, backtest, walk-forward, inspect results.

## 1. Data (`backend/data/massive_client.py`, `cache.py`)
- Env: `MASSIVE_API_KEY`, `MASSIVE_BASE_URL`. Without a key, or with `--dry-run`, use synthetic bars.
- Universe (2-year lookback) and source mapping in `config/symbols.json`:

| Symbol | Source | Notes |
|---|---|---|
| XAUUSD | forex `C:XAUUSD` | Check gaps; history has sparse periods |
| GBPJPY | forex `C:GBPJPY` | |
| USDCHF | forex `C:USDCHF` | |
| BTCUSD | crypto `X:BTCUSD` | 24/7 session |
| NQ | CME futures | Discover contract tickers from docs; build a continuous series and record the roll rule |
| S&P | index `I:SPX` or ES futures | Depends on plan; index has no volume |

- **First task:** probe each symbol with the real key and write `docs/DATA_COVERAGE.md` (available, date range, gaps, plan errors). If a symbol is unavailable, ask me before using a proxy.
- Store 1m bars; derive 5m, 15m, 1h locally. Never fill gaps with invented bars.
- Columns: `timestamp_utc, open, high, low, close, volume, spread_bps`. `spread_bps` comes from per-symbol config unless real quotes are available. Forex volume is a quote count, not traded volume.
- Parquet under `data/parquet/{symbol}/{timeframe}/`. Deduplicate on timestamp, fetch only missing ranges, paginate, back off on rate limits.

## 2. Engine (`backend/engine/sim_broker.py`, `runner.py`)
- Event-driven bar replay. Backtest and simulated paper runs share signal, order and risk interfaces.
- `config/broker.json`, per symbol: contract size, tick size, lot step, min lot, quote currency, spread_bps, slippage, commission (default 0; optional $0-3 per lot or 0-0.5 bps), swap long/short (off by default), rollover time, session and timezone.
- Account currency USD. Convert JPY and CHF P&L at the rate at exit time.
- Apply each cost exactly once. If bar prices are mid, buy at mid + half spread and sell at mid - half spread.
- If stop and target are both inside one bar, assume the stop filled first. Handle gaps through stops at the open.
- Risk per trade default 1% (max 2%), position size from stop distance. Daily drawdown lockout configurable (default 4%).
- Strategies: EMA crossover, and 15m Opening Range Breakout with a configurable session open per symbol.
- Walk-forward: 12-month train, 3-month test, 3-month step (4 folds on 2 years). Purge trades that overlap the test window, apply a configurable embargo (default 1 day), and report out-of-sample results separately.
- Persist `runs/{run_id}/`: `metadata.json` (git SHA, data hash, config, seed, data source), `equity.parquet`, `trades.parquet`, `metrics.json`.

## 3. Ollama strategy builder (`backend/ai/ollama_builder.py`)
- `OLLAMA_HOST` (default `http://localhost:11434`), `OLLAMA_MODEL` (default `qwen2.5-coder:7b`).
- Output a schema-validated spec JSON plus a Python module implementing the strategy interface.
- Validate the AST with an import **allowlist**; block `eval`, `exec`, `open`, dunder access, file, network and process calls.
- Run the smoke test in a separate process with a timeout and no secrets in its environment. Register only on pass, after showing me the code. AST checks are not a full sandbox; say so in the README.
- If Ollama is offline, return a clear error; the rest of the app keeps working.

## 4. CLI and MCP
- One service layer shared by API, CLI and MCP (official MCP Python SDK, stdio).
- Tools: `ingest_data`, `run_backtest`, `run_walk_forward`, `list_runs`, with typed schemas.

## 5. Landing page (`web/src/app/page.tsx`)
- Dark `#09090B`, subtle grid and radial glow, emerald and indigo accents.
- Sticky glass navbar (Features, Execution, Architecture, `Launch Workbench` to `/workbench`).
- Hero: staggered fade-in, gradient headline, CTAs `Launch Workbench` and `Draft with Ollama`, tilted terminal preview with hover parallax (marked as sample data).
- Bento grid: CFD universe, Parquet engine, SimBroker, Ollama builder, walk-forward.
- Pipeline strip: Ingest, Draft, Backtest, Walk-Forward. Footer status badge driven by a real health endpoint.
- Responsive; respect `prefers-reduced-motion`.

## 6. Workbench (`web/src/app/workbench/page.tsx`)
- Symbol and timeframe selector, cost controls, run selector, Run Backtest and Run Walk-Forward buttons.
- Candles, volume, trade markers, synced equity and drawdown panes.
- Sharpe (state the annualization), Profit Factor, max drawdown, trade count, trade journal.
- `Draft Strategy (Ollama)` slide-over.
- Loading, empty and error states. Downsample long ranges so charts stay responsive.

## 7. Phases and checks
1. Scaffold, data layer, coverage report. Tests: cache dedup, incremental fetch.
2. Engine and strategies. Tests: spread and commission math (hand-calculated), currency conversion, next-bar fills, daily lockout, walk-forward boundaries, no lookahead.
3. API, CLI, MCP. Tests: endpoints and tool schemas; `uvicorn` starts cleanly.
4. Ollama builder. Tests: schema validation, malicious code rejected (mocked model).
5. Web. `npm run build` passes with zero type errors; verify both pages in the browser at desktop and mobile widths with screenshots.

Deliver `.env.example` with `MASSIVE_API_KEY`, `MASSIVE_BASE_URL`, `OLLAMA_HOST`, `OLLAMA_MODEL`.
