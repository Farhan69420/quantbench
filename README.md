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

## Phase 1 Commands
```bash
# Run coverage probe (uses synthetic dry-run unless MASSIVE_API_KEY is set)
.\.venv\Scripts\python.exe -m backend.data.probe_coverage

# Run data layer tests (fully offline)
.\.venv\Scripts\pytest.exe backend/tests/test_data_layer.py -v
```

## Known Limitations
- Without `MASSIVE_API_KEY`, ingestion and coverage probing run in deterministic synthetic dry-run mode and explicitly label datasets as `synthetic`.
- `NQ` continuous series uses a documented quarterly IMM roll rule (5 business days before 3rd Friday); live futures data requires Massive Futures entitlement.
- `S&P` (`I:SPX`) carries `0.0` volume by exchange convention; ES futures are not silently substituted.
