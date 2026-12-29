# Project rules: local-first CFD quant workbench

Read `docs/SPEC.md` before planning or coding. If it conflicts with these rules, stop and ask.

## Hard constraints
- No live-money broker routing, auth, billing, DOM/Level-2, or LLM hosting in Docker/VPS manifests.
- Never hardcode, print, log or commit secrets. Read them from env; keep `.env` in `.gitignore`.
- Tests run fully offline using deterministic synthetic fixtures.
- All timestamps are timezone-aware UTC. Session logic converts with IANA zones (handles DST).
- No lookahead: a signal from bar N close fills no earlier than bar N+1 open.
- Never present synthetic or proxy data as real. Label it in run metadata and in the UI.

## Stack
- Python 3.11+, FastAPI, DuckDB, Polars (Pandas only where a library requires it), Parquet, pytest.
- Next.js App Router, strict TypeScript, Tailwind, Framer Motion, Lucide, Lightweight Charts.
- Use current stable versions, pin them in lockfiles, and check official docs for APIs instead of guessing.

## Layout
`backend/{data,engine,strategies,ai,api,cli,mcp,tests}`, `web/`, `config/`, `docs/`, `runs/` (gitignored), `data/parquet/` (gitignored)

## Working method
- Work one phase at a time. Do not start the next until its checks pass.
- Run the checks and show real output. Never claim success without running them.
- Do not delete, skip or weaken a test to make it pass.
- No placeholders, TODOs or pseudocode in delivered code.
- Ask before adding paid services or deleting data.
- After each phase, update `README.md` with run commands and known limitations, then commit.
