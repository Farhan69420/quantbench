"""Core domain models for signals, orders, fills, positions, trades, and run artifacts."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

Side = Literal["long", "short"]
SignalSide = Literal["long", "short", "flat"]
ExitReason = Literal["stop_loss", "take_profit", "signal_exit", "end_of_run", "lockout_close"]


@dataclass(frozen=True)
class Bar:
    timestamp_utc: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float
    spread_bps: float


@dataclass(frozen=True)
class Signal:
    side: SignalSide
    stop_loss: float | None = None
    take_profit: float | None = None
    reason: str = ""


@dataclass(frozen=True)
class PendingOrder:
    order_id: str
    symbol: str
    side: Side
    stop_loss: float
    take_profit: float | None
    signal_bar_index: int
    created_at_utc: datetime
    reason: str = ""


@dataclass
class OpenPosition:
    position_id: str
    symbol: str
    side: Side
    lots: float
    entry_time_utc: datetime
    entry_bar_index: int
    entry_mid: float
    entry_price: float
    stop_loss: float
    take_profit: float | None
    entry_commission_usd: float
    entry_spread_cost_quote: float
    entry_slippage_cost_quote: float
    swap_usd: float = 0.0
    last_rollover_date_utc: str | None = None
    reason: str = ""


class TradeRecord(BaseModel):
    trade_id: str
    symbol: str
    side: Side
    lots: float
    entry_time_utc: datetime
    exit_time_utc: datetime
    entry_mid: float
    exit_mid: float
    entry_price: float
    exit_price: float
    stop_loss: float
    take_profit: float | None = None
    fx_rate_at_exit: float
    gross_pnl_quote: float
    gross_pnl_usd: float
    spread_cost_usd: float
    slippage_cost_usd: float
    commission_usd: float
    swap_usd: float
    net_pnl_usd: float
    return_pct: float
    exit_reason: ExitReason
    reason: str = ""


class BrokerOverride(BaseModel):
    initial_balance_usd: float | None = None
    leverage: float | None = Field(default=None, ge=1.0, le=500.0)
    spread_bps: float | None = None
    slippage_bps: float | None = None
    commission_per_lot_usd: float | None = None
    commission_bps: float | None = None
    swap_enabled: bool | None = None
    risk_per_trade_pct: float | None = Field(default=None, ge=0.05, le=2.0)
    daily_drawdown_lockout_pct: float | None = Field(default=None, ge=0.5, le=50.0)
    max_overall_drawdown_pct: float | None = Field(default=None, ge=1.0, le=80.0)
    trailing_drawdown: bool = False
    daily_drawdown_basis: Literal["equity", "balance"] = "equity"
    max_lot_size: float | None = Field(default=None, ge=0.01, le=500.0)
    max_daily_trades: int | None = Field(default=None, ge=1, le=200)
    session_filter_enabled: bool = True


class RunMetrics(BaseModel):
    initial_balance_usd: float
    final_equity_usd: float
    total_return_pct: float
    cagr_pct: float
    sharpe_ratio: float
    sharpe_annualization_note: str
    profit_factor: float
    max_drawdown_pct: float
    win_rate_pct: float
    trade_count: int
    winning_trades: int
    losing_trades: int
    avg_trade_usd: float
    total_commission_usd: float
    total_spread_cost_usd: float
    total_slippage_cost_usd: float
    total_swap_usd: float
    daily_lockout_triggers: int
    leverage_used: float = 100.0
    peak_margin_used_pct: float = 0.0
    overall_drawdown_breached: bool = False
    max_daily_loss_pct_observed: float = 0.0


class WalkForwardFoldResult(BaseModel):
    fold_index: int
    train_start_utc: str
    train_end_utc: str
    embargo_end_utc: str
    test_start_utc: str
    test_end_utc: str
    purged_train_trades: int
    selected_params: dict[str, Any]
    train_metrics: RunMetrics
    oos_metrics: RunMetrics


class RunMetadata(BaseModel):
    run_id: str
    run_type: Literal["backtest", "paper", "walk_forward"]
    created_at_utc: str
    git_sha: str
    data_hash: str
    data_source: str
    symbol: str
    timeframe: str
    strategy_name: str
    strategy_params: dict[str, Any]
    broker_config: dict[str, Any]
    seed: int
    bar_count: int
    start_utc: str
    end_utc: str
