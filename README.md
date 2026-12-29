# QuantBench — Local-First CFD Quant Workbench (MVP)

A roboquant.dev-style local quant testing workbench in a monorepo:
- **Backend / Engine:** Python 3.11+, FastAPI, DuckDB, Polars, Parquet, pytest
- **Frontend:** Next.js 15 (App Router), strict TypeScript, Tailwind CSS v4, Framer Motion, Lucide Icons, TradingView Lightweight Charts v5
- **CLI / MCP:** Shared service layer exposed via Typer CLI and official MCP Python SDK (`stdio`)
- **AI Strategy Builder:** Groq free-tier OpenAI-compatible API (`openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b`) with live rate-limit tracking, automatic 429 retry/failover, AST import allowlist, and isolated subprocess pytest smoke checks

## CFD Universe
`XAUUSD`, `GBPJPY`, `USDCHF`, `NQ`, `S&P`, `BTCUSD` — 2-year lookback window, timezone-aware UTC `1m` Parquet storage under `data/parquet/{symbol}/{timeframe}/` with local `5m`, `15m`, and `1h` derivation (zero fabricated gap bars).

## Quickstart

### 1. Environment & Python Backend
```powershell
copy .env.example .env
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"

# Start FastAPI server (port 8000)
.\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Next.js Frontend (port 3000)
```powershell
cd web
npm.cmd install
npm.cmd run dev
```
Open:
- Landing page: `http://localhost:3000`
- Trading workbench: `http://localhost:3000/workbench`

### 3. CLI & MCP Server
```powershell
# Data ingestion & coverage probe (uses deterministic synthetic bars offline when MASSIVE_API_KEY is unset)
.\.venv\Scripts\python.exe -m backend.data.probe_coverage
.\.venv\Scripts\python.exe -m backend.cli.main ingest-data --symbol XAUUSD --lookback-days 60 --dry-run

# Backtest & purged walk-forward
.\.venv\Scripts\python.exe -m backend.cli.main run-backtest --symbol XAUUSD --timeframe 15m --strategy ema_crossover
.\.venv\Scripts\python.exe -m backend.cli.main run-walk-forward --symbol XAUUSD --timeframe 1h --strategy ema_crossover
.\.venv\Scripts\python.exe -m backend.cli.main list-runs

# MCP stdio server (exposes ingest_data, run_backtest, run_walk_forward, list_runs)
.\.venv\Scripts\python.exe -m backend.mcp.server
```

### 4. Automated Checks
```powershell
# Backend test suite (24 offline tests)
.\.venv\Scripts\pytest.exe backend/tests/ -v

# Frontend strict typecheck & production build
cd web
npm.cmd run typecheck
npm.cmd run build
```

## Engine & Accounting Guarantees
- **No lookahead:** Signals generated at bar `N` close execute no earlier than bar `N+1` open.
- **Single-counted CFD costs:** Mid-price bars fill buys at `mid + half_spread + slippage` and sells at `mid - half_spread - slippage`; explicit commission defaults to `$0.00` (spread-only) with per-symbol configurable flat (`$0-$3/lot`) and notional (`0-0.5 bps`) fees plus optional overnight swap/rollover.
- **USD account FX conversion:** JPY and CHF quote P&L convert to USD at the exit-time exchange rate.
- **Conservative intrabar fills:** Gaps through stop-loss fill at bar open; if both stop and target lie within one bar, stop fills first.
- **Risk controls:** Position sizing derived from stop distance (default 1% risk, max 2%) and configurable daily drawdown lockout (default 4%).
- **Walk-forward validation:** 12-month train / 3-month test / 3-month step (4 folds on 2 years) with overlapping-trade purging, 1-day default embargo, and separate out-of-sample reporting.
- **Run reproducibility:** Every run persists `metadata.json` (git SHA, data SHA-256 hash, config, seed, data source), `equity.parquet`, `trades.parquet`, and `metrics.json` under `runs/{run_id}/`.

## Security Notice — Groq AI Strategy Builder
- Uses Groq's OpenAI-compatible `/chat/completions` API with a 3-model free-tier pool (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`), automatic short-429 retry, and automatic daily-429 failover.
- Generated strategy code is parsed and validated against a strict AST import allowlist (`math`, `statistics`, `datetime`, `zoneinfo`, `dataclasses`, `typing`, `backend.strategies.base`, `backend.engine.models`) and blocks `eval`, `exec`, `open`, dunder attribute access, file I/O, network calls, and subprocess execution.
- Smoke checks run in a separate process with a timeout and a scrubbed environment containing no secrets.
- **Important limitation:** AST inspection and scrubbed subprocess execution are **not a full OS/container sandbox**. Always review generated code before clicking **Approve & Add** or **Add & Run Backtest**.
- Without `GROQ_API_KEY` (or when all 3 models hit their daily cap), the AI builder surfaces a clean notice while backtesting, walk-forward validation, and charts continue functioning normally.

## Known Limitations
- Without `MASSIVE_API_KEY`, ingestion and coverage probing run in deterministic synthetic dry-run mode and explicitly label datasets as `synthetic` in metadata and UI badges.
- `NQ` continuous series follows a documented quarterly IMM roll rule (5 business days before 3rd Friday); live futures data requires Massive Futures entitlement.
- `S&P` (`I:SPX`) carries `0.0` volume by exchange convention; ES futures are never silently substituted without user approval.
- When `GBPJPY` runs without an auxiliary live USDJPY bar stream, exit-time JPY conversion falls back to `conversion_rates_default.USDJPY` in `config/broker.json`.
