"""Purged and embargoed rolling walk-forward validation runner sized for 2-year datasets."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Mapping

import polars as pl

from backend.config import RUNS_DIR, BrokerFileConfig, load_broker_config
from backend.data.cache import compute_data_hash
from backend.engine.models import (
    BrokerOverride,
    RunMetadata,
    RunMetrics,
    TradeRecord,
    WalkForwardFoldResult,
)
from backend.engine.runner import (
    compute_metrics,
    equity_curve_to_df,
    get_git_sha,
    persist_run_artifacts,
    run_replay,
    trades_to_df,
)
from backend.strategies.base import BaseStrategy


@dataclass(frozen=True)
class WalkForwardSplit:
    fold_index: int
    train_start_utc: datetime
    train_end_utc: datetime  # effective train end after applying embargo
    embargo_end_utc: datetime  # equals test_start_utc
    test_start_utc: datetime
    test_end_utc: datetime


@dataclass
class WalkForwardResult:
    run_id: str
    run_dir: Path | None
    metadata: RunMetadata
    oos_metrics: RunMetrics
    folds: list[WalkForwardFoldResult]
    oos_equity_df: pl.DataFrame
    oos_trades_df: pl.DataFrame
    oos_trades: list[TradeRecord]


def build_walk_forward_splits(
    start_utc: datetime,
    end_utc: datetime,
    *,
    train_days: int = 365,
    test_days: int = 91,
    step_days: int = 91,
    embargo_days: int = 1,
) -> list[WalkForwardSplit]:
    """Generate rolling purged/embargoed splits (12m train / 3m test / 3m step -> 4 folds on 2 years)."""
    if train_days <= embargo_days:
        raise ValueError("train_days must exceed embargo_days")
    if test_days <= 0 or step_days <= 0:
        raise ValueError("test_days and step_days must be positive")
    if embargo_days < 0:
        raise ValueError("embargo_days must be non-negative")

    start_utc = start_utc.astimezone(timezone.utc)
    end_utc = end_utc.astimezone(timezone.utc)

    splits: list[WalkForwardSplit] = []
    fold_idx = 0
    cursor_train_start = start_utc

    while True:
        raw_train_end = cursor_train_start + timedelta(days=train_days)
        test_start = raw_train_end
        test_end = test_start + timedelta(days=test_days)
        if test_end > end_utc + timedelta(days=2):
            break
        actual_test_end = min(test_end, end_utc)
        effective_train_end = test_start - timedelta(days=embargo_days)
        if effective_train_end <= cursor_train_start or actual_test_end <= test_start:
            break

        splits.append(
            WalkForwardSplit(
                fold_index=fold_idx,
                train_start_utc=cursor_train_start,
                train_end_utc=effective_train_end,
                embargo_end_utc=test_start,
                test_start_utc=test_start,
                test_end_utc=actual_test_end,
            )
        )
        fold_idx += 1
        cursor_train_start = cursor_train_start + timedelta(days=step_days)

    return splits


def purge_overlapping_trades(
    trades: list[TradeRecord],
    purge_cutoff_utc: datetime,
) -> tuple[list[TradeRecord], int]:
    """Remove training trades whose exit_time_utc reaches into the embargo/test window."""
    kept: list[TradeRecord] = []
    purged_count = 0
    for t in trades:
        if t.exit_time_utc > purge_cutoff_utc:
            purged_count += 1
        else:
            kept.append(t)
    return kept, purged_count


def run_walk_forward(
    symbol: str,
    timeframe: str,
    bars_df: pl.DataFrame,
    strategy_factory: Callable[[dict[str, Any] | None], BaseStrategy],
    *,
    base_params: dict[str, Any] | None = None,
    data_source: str = "synthetic",
    broker_cfg: BrokerFileConfig | None = None,
    broker_override: BrokerOverride | None = None,
    fx_rates_by_ts: Mapping[datetime, float] | None = None,
    train_days: int = 365,
    test_days: int = 91,
    step_days: int = 91,
    embargo_days: int = 1,
    seed: int = 42,
    persist: bool = True,
    runs_dir: Path | None = None,
) -> WalkForwardResult:
    """Run purged/embargoed walk-forward optimization and aggregate out-of-sample results."""
    if bars_df.height == 0:
        raise ValueError(f"Empty bars DataFrame for walk-forward on {symbol}")

    b_cfg = broker_cfg or load_broker_config()
    sym_cfg = b_cfg.symbols[symbol]

    start_utc = bars_df["timestamp_utc"][0].astimezone(timezone.utc)
    end_utc = bars_df["timestamp_utc"][-1].astimezone(timezone.utc)
    splits = build_walk_forward_splits(
        start_utc,
        end_utc,
        train_days=train_days,
        test_days=test_days,
        step_days=step_days,
        embargo_days=embargo_days,
    )
    if not splits:
        raise ValueError(
            f"Dataset range ({start_utc.date()} to {end_utc.date()}) is too short for "
            f"train_days={train_days}, test_days={test_days}."
        )

    probe_strat = strategy_factory(base_params)
    candidate_grid = probe_strat.param_grid() or [dict(probe_strat.params)]

    ov_base = broker_override or BrokerOverride()
    initial_bal = (
        ov_base.initial_balance_usd
        if ov_base.initial_balance_usd is not None
        else b_cfg.initial_balance_usd
    )
    running_oos_equity = initial_bal

    fold_results: list[WalkForwardFoldResult] = []
    oos_equity_frames: list[pl.DataFrame] = []
    oos_all_trades: list[TradeRecord] = []
    oos_lockouts = 0

    for split in splits:
        # Train bars strictly before embargo boundary
        train_df = bars_df.filter(
            (pl.col("timestamp_utc") >= pl.lit(split.train_start_utc))
            & (pl.col("timestamp_utc") < pl.lit(split.train_end_utc))
        )
        # Test bars strictly inside OOS test fold
        test_df = bars_df.filter(
            (pl.col("timestamp_utc") >= pl.lit(split.test_start_utc))
            & (pl.col("timestamp_utc") < pl.lit(split.test_end_utc))
        )
        if train_df.height < 10 or test_df.height < 5:
            continue

        # Select best candidate on purged train performance
        best_params = dict(candidate_grid[0])
        best_train_metrics: RunMetrics | None = None
        best_purged = 0
        best_score = float("-inf")

        for cand_params in candidate_grid:
            strat = strategy_factory(cand_params)
            train_res = run_replay(
                symbol=symbol,
                timeframe=timeframe,
                bars_df=train_df,
                strategy=strat,
                run_type="backtest",
                data_source=data_source,
                broker_cfg=b_cfg,
                broker_override=ov_base,
                fx_rates_by_ts=fx_rates_by_ts,
                seed=seed,
                persist=False,
            )
            kept_trades, purged_n = purge_overlapping_trades(train_res.trades, split.train_end_utc)
            purged_metrics = compute_metrics(
                initial_balance_usd=train_res.metrics.initial_balance_usd,
                equity_df=train_res.equity_df,
                trades=kept_trades,
                daily_lockout_triggers=train_res.metrics.daily_lockout_triggers,
                is_24_7=sym_cfg.is_24_7,
            )
            score = purged_metrics.sharpe_ratio
            if score > best_score:
                best_score = score
                best_params = dict(cand_params)
                best_train_metrics = purged_metrics
                best_purged = purged_n

        assert best_train_metrics is not None

        # Evaluate strictly out-of-sample carrying forward OOS account balance
        oos_ov = ov_base.model_copy(update={"initial_balance_usd": running_oos_equity})
        oos_strat = strategy_factory(best_params)
        oos_res = run_replay(
            symbol=symbol,
            timeframe=timeframe,
            bars_df=test_df,
            strategy=oos_strat,
            run_type="backtest",
            data_source=data_source,
            broker_cfg=b_cfg,
            broker_override=oos_ov,
            fx_rates_by_ts=fx_rates_by_ts,
            seed=seed,
            persist=False,
        )
        running_oos_equity = oos_res.metrics.final_equity_usd
        oos_lockouts += oos_res.metrics.daily_lockout_triggers
        oos_equity_frames.append(oos_res.equity_df)
        oos_all_trades.extend(oos_res.trades)

        fold_results.append(
            WalkForwardFoldResult(
                fold_index=split.fold_index,
                train_start_utc=split.train_start_utc.isoformat(),
                train_end_utc=split.train_end_utc.isoformat(),
                embargo_end_utc=split.embargo_end_utc.isoformat(),
                test_start_utc=split.test_start_utc.isoformat(),
                test_end_utc=split.test_end_utc.isoformat(),
                purged_train_trades=best_purged,
                selected_params=best_params,
                train_metrics=best_train_metrics,
                oos_metrics=oos_res.metrics,
            )
        )

    if not fold_results:
        raise ValueError("No valid walk-forward folds contained sufficient bars.")

    # Stitch OOS equity & recompute drawdown across the combined OOS curve
    combined_eq = pl.concat(oos_equity_frames).sort("timestamp_utc")
    peak = initial_bal
    stitched_rows: list[dict[str, Any]] = []
    for row in combined_eq.iter_rows(named=True):
        eq = float(row["equity"])
        if eq > peak:
            peak = eq
        dd = ((peak - eq) / peak) * 100.0 if peak > 0 else 0.0
        stitched_rows.append(
            {
                "timestamp_utc": row["timestamp_utc"],
                "equity": eq,
                "balance": float(row["balance"]),
                "drawdown_pct": dd,
            }
        )
    oos_equity_df = equity_curve_to_df(stitched_rows)
    oos_trades_df = trades_to_df(oos_all_trades)
    oos_metrics = compute_metrics(
        initial_balance_usd=initial_bal,
        equity_df=oos_equity_df,
        trades=oos_all_trades,
        daily_lockout_triggers=oos_lockouts,
        is_24_7=sym_cfg.is_24_7,
    )

    ts_tag = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    short_uid = uuid.uuid4().hex[:8]
    safe_sym = symbol.replace("&", "P")
    run_id = f"walk_forward_{safe_sym}_{timeframe}_{probe_strat.name}_{ts_tag}_{short_uid}"

    metadata = RunMetadata(
        run_id=run_id,
        run_type="walk_forward",
        created_at_utc=datetime.now(timezone.utc).isoformat(),
        git_sha=get_git_sha(),
        data_hash=compute_data_hash(bars_df),
        data_source=data_source,
        symbol=symbol,
        timeframe=timeframe,
        strategy_name=probe_strat.name,
        strategy_params={
            "base_params": dict(probe_strat.params),
            "train_days": train_days,
            "test_days": test_days,
            "step_days": step_days,
            "embargo_days": embargo_days,
        },
        broker_config=ov_base.model_dump(),
        seed=seed,
        bar_count=bars_df.height,
        start_utc=start_utc.isoformat(),
        end_utc=end_utc.isoformat(),
    )

    metrics_payload = {
        **oos_metrics.model_dump(),
        "oos_only": True,
        "fold_count": len(fold_results),
        "folds": [f.model_dump() for f in fold_results],
    }

    run_dir: Path | None = None
    if persist:
        run_dir = persist_run_artifacts(
            runs_dir=runs_dir or RUNS_DIR,
            metadata=metadata,
            metrics_payload=metrics_payload,
            equity_df=oos_equity_df,
            trades_df=oos_trades_df,
        )

    return WalkForwardResult(
        run_id=run_id,
        run_dir=run_dir,
        metadata=metadata,
        oos_metrics=oos_metrics,
        folds=fold_results,
        oos_equity_df=oos_equity_df,
        oos_trades_df=oos_trades_df,
        oos_trades=oos_all_trades,
    )
