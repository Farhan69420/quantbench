# Local-First CFD Quant Workbench

A roboquant.dev-style local quant testing workbench built in a monorepo:
- **Backend / Engine:** Python 3.11+, FastAPI, DuckDB, Polars, Parquet, pytest
- **Frontend:** Next.js (App Router), strict TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, TradingView Lightweight Charts
- **CLI / MCP:** Unified service layer exposed via Typer CLI and official MCP Python SDK (`stdio`)
- **AI Strategy Builder:** Local Ollama integration with AST import allowlist and isolated subprocess smoke verification

## Universe
`XAUUSD`, `GBPJPY`, `USDCHF`, `NQ`, `S&P`, `BTCUSD` (2-year lookback, canonical UTC 1m Parquet storage with local 5m/15m/1h derivation).

## Setup
```bash
cp .env.example .env
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
```

## Run Commands (Backend, CLI, MCP, AI Builder)
```bash
# Start FastAPI backend
.\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload

# Run CLI commands
.\.venv\Scripts\python.exe -m backend.cli.main ingest-data --symbol XAUUSD --lookback-days 30 --dry-run
.\.venv\Scripts\python.exe -m backend.cli.main run-backtest --symbol XAUUSD --timeframe 15m --strategy ema_crossover
.\.venv\Scripts\python.exe -m backend.cli.main run-walk-forward --symbol XAUUSD --timeframe 1h --strategy ema_crossover
.\.venv\Scripts\python.exe -m backend.cli.main list-runs

# Start MCP stdio server (official MCP Python SDK)
.\.venv\Scripts\python.exe -m backend.mcp.server

# Run coverage probe & full offline test suite
.\.venv\Scripts\python.exe -m backend.data.probe_coverage
.\.venv\Scripts\pytest.exe backend/tests/ -v
```

## Engine & Accounting Guarantees
- **No lookahead:** Signals generated at bar `N` close fill no earlier than bar `N+1` open.
- **Single-counted CFD costs:** Mid-price bars fill buys at `mid + half_spread + slippage` and sells at `mid - half_spread - slippage`; optional flat (`$0-$3/lot`) and notional bps (`0-0.5 bps`) commissions are explicit cashflows.
- **FX conversion:** USD account currency converts JPY and CHF P&L at exit-time FX rates.
- **Conservative intrabar fills:** Gaps through stops fill at bar open; if both stop and target lie inside one bar, stop fills first.
- **Walk-forward validation:** 12-month train / 3-month test / 3-month step (4 folds on 2 years) with trade purging and configurable embargo (default 1 day).

## Security Notice — Ollama Strategy Builder
- Generated Python modules are validated with a strict AST import allowlist (`math`, `statistics`, `datetime`, `zoneinfo`, `dataclasses`, `typing`, `backend.strategies.base`, `backend.engine.models`) and block `eval`, `exec`, `open`, dunder attribute access, file I/O, networking, and subprocess calls.
- Smoke checks run in a separate process with a timeout and a scrubbed environment containing no API keys or secrets.
- **Important limitation:** AST checks and scrubbed subprocess execution are **not a full OS/container sandbox**. Always review generated strategy code before clicking **Approve & Register**.
- If local Ollama (`OLLAMA_HOST`, default `http://localhost:11434`) is offline, drafting returns a clear error while the rest of the workbench continues operating normally.

## Known Limitations
- Without `MASSIVE_API_KEY`, ingestion and coverage probing run in deterministic synthetic dry-run mode and explicitly label datasets as `synthetic`.
- `NQ` continuous series uses a documented quarterly IMM roll rule (5 business days before 3rd Friday); live futures data requires Massive Futures entitlement.
- `S&P` (`I:SPX`) carries `0.0` volume by exchange convention; ES futures are not silently substituted.
- When `GBPJPY` runs without an auxiliary live USDJPY bar stream, exit-time JPY conversion falls back to `conversion_rates_default.USDJPY` in `config/broker.json`.
