"""MCP stdio server exposing ingest_data, run_backtest, run_walk_forward, and list_runs."""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from backend.engine.models import BrokerOverride
from backend.services.workbench_service import (
    BacktestRequest,
    IngestRequest,
    WalkForwardRequest,
    WorkbenchService,
)


def create_mcp_server(service: WorkbenchService | None = None) -> FastMCP:
    mcp = FastMCP(
        name="quant-workbench",
        instructions=(
            "Local-first CFD quant testing workbench exposing data ingestion, "
            "event-driven CFD backtesting, purged/embargoed walk-forward validation, and run listing."
        ),
    )
    svc = service or WorkbenchService()

    @mcp.tool()
    def ingest_data(
        symbol: str,
        lookback_days: int = 30,
        dry_run: bool = True,
        seed: int = 42,
    ) -> dict[str, Any]:
        """Ingest 1m OHLCV bars into partitioned Parquet cache and derive 5m/15m/1h bars."""
        return svc.ingest_data(
            IngestRequest(
                symbol=symbol,
                lookback_days=lookback_days,
                dry_run=dry_run,
                seed=seed,
            )
        )

    @mcp.tool()
    def run_backtest(
        symbol: str = "XAUUSD",
        timeframe: str = "15m",
        strategy_name: str = "ema_crossover",
        lookback_days: int = 30,
        spread_bps: float | None = None,
        slippage_bps: float | None = None,
        commission_per_lot_usd: float | None = None,
        commission_bps: float | None = None,
        risk_per_trade_pct: float | None = None,
        daily_drawdown_lockout_pct: float | None = None,
        dry_run: bool = True,
    ) -> dict[str, Any]:
        """Run an event-driven CFD backtest with SimBroker and persist artifacts under runs/."""
        override = BrokerOverride(
            spread_bps=spread_bps,
            slippage_bps=slippage_bps,
            commission_per_lot_usd=commission_per_lot_usd,
            commission_bps=commission_bps,
            risk_per_trade_pct=risk_per_trade_pct,
            daily_drawdown_lockout_pct=daily_drawdown_lockout_pct,
        )
        return svc.run_backtest(
            BacktestRequest(
                symbol=symbol,
                timeframe=timeframe,
                strategy_name=strategy_name,
                lookback_days=lookback_days,
                dry_run=dry_run,
                broker_override=override,
            )
        )

    @mcp.tool()
    def run_walk_forward(
        symbol: str = "XAUUSD",
        timeframe: str = "1h",
        strategy_name: str = "ema_crossover",
        lookback_days: int = 730,
        train_days: int = 365,
        test_days: int = 91,
        step_days: int = 91,
        embargo_days: int = 1,
        dry_run: bool = True,
    ) -> dict[str, Any]:
        """Run a purged and embargoed rolling walk-forward validation and persist OOS results."""
        return svc.run_walk_forward(
            WalkForwardRequest(
                symbol=symbol,
                timeframe=timeframe,
                strategy_name=strategy_name,
                lookback_days=lookback_days,
                train_days=train_days,
                test_days=test_days,
                step_days=step_days,
                embargo_days=embargo_days,
                dry_run=dry_run,
            )
        )

    @mcp.tool()
    def list_runs(
        symbol: str | None = None,
        run_type: str | None = None,
        limit: int = 20,
    ) -> dict[str, Any]:
        """List persisted backtest, paper, and walk-forward runs with summary metrics."""
        return {"runs": svc.list_runs(symbol=symbol, run_type=run_type, limit=limit)}

    return mcp


def main() -> None:
    server = create_mcp_server()
    server.run(transport="stdio")


if __name__ == "__main__":
    main()
