"""CLI exposing ingest_data, run_backtest, run_walk_forward, list_runs, and coverage probe."""

from __future__ import annotations

import json
import typer

from backend.data.probe_coverage import run_coverage_probe
from backend.engine.models import BrokerOverride
from backend.services.workbench_service import (
    BacktestRequest,
    IngestRequest,
    WalkForwardRequest,
    WorkbenchService,
)

app = typer.Typer(help="Local-first CFD Quant Workbench CLI")


@app.command("ingest-data")
def ingest_data_cmd(
    symbol: str = typer.Option("XAUUSD", help="Symbol from config/symbols.json"),
    lookback_days: int = typer.Option(30, help="Lookback days to ingest (up to 730 for 2 years)"),
    dry_run: bool = typer.Option(False, "--dry-run", help="Use deterministic synthetic bars offline"),
    seed: int = typer.Option(42, help="Deterministic seed for synthetic generation"),
) -> None:
    svc = WorkbenchService()
    result = svc.ingest_data(
        IngestRequest(symbol=symbol, lookback_days=lookback_days, dry_run=dry_run, seed=seed)
    )
    typer.echo(json.dumps(result, indent=2))


@app.command("run-backtest")
def run_backtest_cmd(
    symbol: str = typer.Option("XAUUSD"),
    timeframe: str = typer.Option("15m"),
    strategy: str = typer.Option("ema_crossover"),
    lookback_days: int = typer.Option(30),
    spread_bps: float | None = typer.Option(None),
    commission_per_lot_usd: float | None = typer.Option(None),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
) -> None:
    svc = WorkbenchService()
    override = BrokerOverride(
        spread_bps=spread_bps,
        commission_per_lot_usd=commission_per_lot_usd,
    )
    result = svc.run_backtest(
        BacktestRequest(
            symbol=symbol,
            timeframe=timeframe,
            strategy_name=strategy,
            lookback_days=lookback_days,
            dry_run=dry_run,
            broker_override=override,
        )
    )
    typer.echo(json.dumps(result, indent=2))


@app.command("run-walk-forward")
def run_walk_forward_cmd(
    symbol: str = typer.Option("XAUUSD"),
    timeframe: str = typer.Option("1h"),
    strategy: str = typer.Option("ema_crossover"),
    lookback_days: int = typer.Option(730),
    train_days: int = typer.Option(365),
    test_days: int = typer.Option(91),
    step_days: int = typer.Option(91),
    embargo_days: int = typer.Option(1),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
) -> None:
    svc = WorkbenchService()
    result = svc.run_walk_forward(
        WalkForwardRequest(
            symbol=symbol,
            timeframe=timeframe,
            strategy_name=strategy,
            lookback_days=lookback_days,
            train_days=train_days,
            test_days=test_days,
            step_days=step_days,
            embargo_days=embargo_days,
            dry_run=dry_run,
        )
    )
    typer.echo(json.dumps(result, indent=2))


@app.command("list-runs")
def list_runs_cmd(
    symbol: str | None = typer.Option(None),
    run_type: str | None = typer.Option(None),
    limit: int = typer.Option(20),
) -> None:
    svc = WorkbenchService()
    runs = svc.list_runs(symbol=symbol, run_type=run_type, limit=limit)
    typer.echo(json.dumps({"runs": runs}, indent=2))


@app.command("probe-coverage")
def probe_coverage_cmd(
    dry_run: bool = typer.Option(False, "--dry-run"),
    lookback_days: int = typer.Option(14),
) -> None:
    results = run_coverage_probe(dry_run=dry_run, lookback_days=lookback_days)
    typer.echo(json.dumps([r.__dict__ for r in results], indent=2))


if __name__ == "__main__":
    app()
