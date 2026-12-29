"""Event-driven backtest & simulated paper runner with run artifact persistence."""

from __future__ import annotations

import json
import math
import subprocess
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Mapping

import polars as pl

from backend.config import PROJECT_ROOT, RUNS_DIR, BrokerFileConfig, load_broker_config
from backend.data.cache import compute_data_hash
from backend.engine.models import (
    Bar,
    BrokerOverride,
    RunMetadata,
    RunMetrics,
    TradeRecord,
)
from backend.engine.sim_broker import SimBroker
from backend.strategies.base import BaseStrategy


@dataclass
class ReplayResult:
    run_id: str
    run_dir: Path | None
    metadata: RunMetadata
    metrics: RunMetrics
    equity_df: pl.DataFrame
    trades_df: pl.DataFrame
    trades: list[TradeRecord]


def get_git_sha() -> str:
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=PROJECT_ROOT,
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return out or "unknown"
    except Exception:
        return "unknown"


def df_to_bars(df: pl.DataFrame) -> list[Bar]:
    """Convert canonical Polars bar DataFrame to a list of immutable Bar records."""
    if df.height == 0:
        return []
    bars: list[Bar] = []
    for row in df.iter_rows(named=True):
        ts = row["timestamp_utc"]
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        else:
            ts = ts.astimezone(timezone.utc)
        bars.append(
            Bar(
                timestamp_utc=ts,
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                close=float(row["close"]),
                volume=float(row["volume"]),
                spread_bps=float(row["spread_bps"]),
            )
        )
    return bars


def equity_curve_to_df(rows: list[dict[str, Any]]) -> pl.DataFrame:
    schema = {
        "timestamp_utc": pl.Datetime(time_unit="ms", time_zone="UTC"),
        "equity": pl.Float64,
        "balance": pl.Float64,
        "drawdown_pct": pl.Float64,
    }
    if not rows:
        return pl.DataFrame(schema=schema)
    return pl.DataFrame(rows, schema=schema).sort("timestamp_utc")


def trades_to_df(trades: list[TradeRecord]) -> pl.DataFrame:
    schema = {
        "trade_id": pl.Utf8,
        "symbol": pl.Utf8,
        "side": pl.Utf8,
        "lots": pl.Float64,
        "entry_time_utc": pl.Datetime(time_unit="ms", time_zone="UTC"),
        "exit_time_utc": pl.Datetime(time_unit="ms", time_zone="UTC"),
        "entry_mid": pl.Float64,
        "exit_mid": pl.Float64,
        "entry_price": pl.Float64,
        "exit_price": pl.Float64,
        "stop_loss": pl.Float64,
        "take_profit": pl.Float64,
        "fx_rate_at_exit": pl.Float64,
        "gross_pnl_quote": pl.Float64,
        "gross_pnl_usd": pl.Float64,
        "spread_cost_usd": pl.Float64,
        "slippage_cost_usd": pl.Float64,
        "commission_usd": pl.Float64,
        "swap_usd": pl.Float64,
        "net_pnl_usd": pl.Float64,
        "return_pct": pl.Float64,
        "exit_reason": pl.Utf8,
        "reason": pl.Utf8,
    }
    if not trades:
        return pl.DataFrame(schema=schema)
    return pl.DataFrame([t.model_dump() for t in trades], schema=schema)


def compute_metrics(
    initial_balance_usd: float,
    equity_df: pl.DataFrame,
    trades: list[TradeRecord],
    daily_lockout_triggers: int,
    is_24_7: bool,
    *,
    leverage_used: float = 100.0,
    peak_margin_used_pct: float = 0.0,
    overall_drawdown_breached: bool = False,
    max_daily_loss_pct_observed: float = 0.0,
) -> RunMetrics:
    final_equity = (
        float(equity_df["equity"][-1]) if equity_df.height > 0 else float(initial_balance_usd)
    )
    total_return_pct = (
        ((final_equity - initial_balance_usd) / initial_balance_usd) * 100.0
        if initial_balance_usd > 0
        else 0.0
    )

    # Compute CAGR over elapsed calendar span
    cagr_pct = 0.0
    if equity_df.height >= 2 and initial_balance_usd > 0 and final_equity > 0:
        span_days = (
            equity_df["timestamp_utc"][-1] - equity_df["timestamp_utc"][0]
        ).total_seconds() / 86400.0
        if span_days >= 1.0:
            years = span_days / 365.25
            cagr_pct = ((final_equity / initial_balance_usd) ** (1.0 / years) - 1.0) * 100.0

    # Daily equity return Sharpe ratio with explicit annualization factor
    ann_days = 365 if is_24_7 else 252
    ann_note = f"Daily equity returns annualized by sqrt({ann_days})"
    sharpe = 0.0
    if equity_df.height >= 2:
        daily = (
            equity_df.group_by_dynamic("timestamp_utc", every="1d", closed="left", label="left")
            .agg(pl.col("equity").last().alias("equity"))
            .sort("timestamp_utc")
        )
        if daily.height >= 2:
            rets = daily.select(pl.col("equity").pct_change().drop_nulls().alias("r"))["r"].to_list()
            if len(rets) >= 2:
                mean_r = sum(rets) / len(rets)
                var_r = sum((r - mean_r) ** 2 for r in rets) / (len(rets) - 1)
                std_r = math.sqrt(var_r)
                if std_r > 1e-12:
                    sharpe = (mean_r / std_r) * math.sqrt(ann_days)

    max_dd = float(equity_df["drawdown_pct"].max()) if equity_df.height > 0 else 0.0

    wins = [t for t in trades if t.net_pnl_usd > 0]
    losses = [t for t in trades if t.net_pnl_usd < 0]
    gross_profit = sum(t.net_pnl_usd for t in wins)
    gross_loss = abs(sum(t.net_pnl_usd for t in losses))
    if gross_loss > 0:
        profit_factor = gross_profit / gross_loss
    elif gross_profit > 0:
        profit_factor = 99.99
    else:
        profit_factor = 0.0

    trade_count = len(trades)
    win_rate = (len(wins) / trade_count * 100.0) if trade_count > 0 else 0.0
    avg_trade = (sum(t.net_pnl_usd for t in trades) / trade_count) if trade_count > 0 else 0.0

    return RunMetrics(
        initial_balance_usd=round(initial_balance_usd, 2),
        final_equity_usd=round(final_equity, 2),
        total_return_pct=round(total_return_pct, 4),
        cagr_pct=round(cagr_pct, 4),
        sharpe_ratio=round(sharpe, 4),
        sharpe_annualization_note=ann_note,
        profit_factor=round(min(profit_factor, 99.99), 4),
        max_drawdown_pct=round(max_dd, 4),
        win_rate_pct=round(win_rate, 2),
        trade_count=trade_count,
        winning_trades=len(wins),
        losing_trades=len(losses),
        avg_trade_usd=round(avg_trade, 2),
        total_commission_usd=round(sum(t.commission_usd for t in trades), 2),
        total_spread_cost_usd=round(sum(t.spread_cost_usd for t in trades), 2),
        total_slippage_cost_usd=round(sum(t.slippage_cost_usd for t in trades), 2),
        total_swap_usd=round(sum(t.swap_usd for t in trades), 2),
        daily_lockout_triggers=daily_lockout_triggers,
        leverage_used=round(leverage_used, 2),
        peak_margin_used_pct=round(peak_margin_used_pct, 2),
        overall_drawdown_breached=overall_drawdown_breached,
        max_daily_loss_pct_observed=round(max_daily_loss_pct_observed, 4),
    )


def persist_run_artifacts(
    runs_dir: Path,
    metadata: RunMetadata,
    metrics_payload: dict[str, Any],
    equity_df: pl.DataFrame,
    trades_df: pl.DataFrame,
) -> Path:
    run_dir = runs_dir / metadata.run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "metadata.json").write_text(
        metadata.model_dump_json(indent=2), encoding="utf-8"
    )
    (run_dir / "metrics.json").write_text(
        json.dumps(metrics_payload, indent=2), encoding="utf-8"
    )
    equity_df.write_parquet(run_dir / "equity.parquet", compression="zstd")
    trades_df.write_parquet(run_dir / "trades.parquet", compression="zstd")
    return run_dir


def run_replay(
    symbol: str,
    timeframe: str,
    bars_df: pl.DataFrame,
    strategy: BaseStrategy,
    *,
    run_type: Literal["backtest", "paper"] = "backtest",
    data_source: str = "synthetic",
    broker_cfg: BrokerFileConfig | None = None,
    broker_override: BrokerOverride | None = None,
    fx_rates_by_ts: Mapping[datetime, float] | None = None,
    seed: int = 42,
    persist: bool = True,
    runs_dir: Path | None = None,
    close_at_end: bool = True,
) -> ReplayResult:
    """Execute identical event-driven bar replay for both backtests and simulated paper runs."""
    if bars_df.height == 0:
        raise ValueError(f"Cannot run {run_type} on empty bar dataset for {symbol} ({timeframe}).")

    b_cfg = broker_cfg or load_broker_config()
    broker = SimBroker(
        symbol=symbol,
        broker_cfg=b_cfg,
        override=broker_override,
        fx_rates_by_ts=fx_rates_by_ts,
    )
    strategy.reset()

    bars = df_to_bars(bars_df)
    history: list[Bar] = []
    context: dict[str, Any] = {
        "symbol": symbol,
        "timeframe": timeframe,
        "run_type": run_type,
        "broker_symbol_config": broker.sym_cfg.model_dump(),
    }

    for idx, bar in enumerate(bars):
        # 1. Process pending orders at bar open, rollover swaps, stops/targets, daily lockout
        broker.on_bar_open_and_intrabar(idx, bar)

        # 2. Append ONLY up to current bar index so strategy can never access future bars
        history.append(bar)

        # 3. Evaluate strategy on bar close -> pending order fills no earlier than bar idx + 1 open
        signal = strategy.on_bar(idx, bar, history, broker.position, context)
        broker.submit_signal_on_close(idx, bar, signal)

    if close_at_end and bars:
        broker.force_close_end_of_run(bars[-1])

    equity_df = equity_curve_to_df(broker.equity_curve)
    trades_df = trades_to_df(broker.trades)
    metrics = compute_metrics(
        initial_balance_usd=broker.initial_balance_usd,
        equity_df=equity_df,
        trades=broker.trades,
        daily_lockout_triggers=broker.daily_lockout_triggers,
        is_24_7=broker.sym_cfg.is_24_7,
        leverage_used=broker.leverage,
        peak_margin_used_pct=broker.peak_margin_used_pct,
        overall_drawdown_breached=broker.overall_drawdown_breached,
        max_daily_loss_pct_observed=broker.max_daily_loss_pct_observed,
    )

    ts_tag = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    short_uid = uuid.uuid4().hex[:8]
    safe_sym = symbol.replace("&", "P")
    run_id = f"{run_type}_{safe_sym}_{timeframe}_{strategy.name}_{ts_tag}_{short_uid}"

    metadata = RunMetadata(
        run_id=run_id,
        run_type=run_type,
        created_at_utc=datetime.now(timezone.utc).isoformat(),
        git_sha=get_git_sha(),
        data_hash=compute_data_hash(bars_df),
        data_source=data_source,
        symbol=symbol,
        timeframe=timeframe,
        strategy_name=strategy.name,
        strategy_params=dict(strategy.params),
        broker_config=broker.effective_config_dict(),
        seed=seed,
        bar_count=bars_df.height,
        start_utc=bars[0].timestamp_utc.isoformat(),
        end_utc=bars[-1].timestamp_utc.isoformat(),
    )

    run_dir: Path | None = None
    if persist:
        run_dir = persist_run_artifacts(
            runs_dir=runs_dir or RUNS_DIR,
            metadata=metadata,
            metrics_payload=metrics.model_dump(),
            equity_df=equity_df,
            trades_df=trades_df,
        )

    return ReplayResult(
        run_id=run_id,
        run_dir=run_dir,
        metadata=metadata,
        metrics=metrics,
        equity_df=equity_df,
        trades_df=trades_df,
        trades=broker.trades,
    )
