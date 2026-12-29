"""Phase 2 tests: SimBroker math, FX conversion, next-bar fills, lockout, strategies, and walk-forward."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Sequence

import polars as pl
import pytest

from backend.data.massive_client import CANONICAL_SCHEMA
from backend.engine.models import Bar, BrokerOverride, OpenPosition, Signal, TradeRecord
from backend.engine.runner import run_replay
from backend.engine.walk_forward import (
    build_walk_forward_splits,
    purge_overlapping_trades,
    run_walk_forward,
)
from backend.strategies.base import BaseStrategy
from backend.strategies.ema_crossover import EmaCrossoverStrategy
from backend.strategies.orb_15m import OpeningRangeBreakout15mStrategy


class _ScriptedStrategy(BaseStrategy):
    name = "scripted_test"
    description = "Deterministic scripted signal emitter for unit tests."

    def __init__(self, script: dict[int, Signal]) -> None:
        super().__init__()
        self._script = script
        self.seen_history_lengths: list[int] = []

    def reset(self) -> None:
        self.seen_history_lengths = []

    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        self.seen_history_lengths.append(len(history))
        return self._script.get(index)


def _make_bars_df(rows: list[tuple[datetime, float, float, float, float, float]]) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "timestamp_utc": [r[0] for r in rows],
            "open": [r[1] for r in rows],
            "high": [r[2] for r in rows],
            "low": [r[3] for r in rows],
            "close": [r[4] for r in rows],
            "volume": [100.0 for _ in rows],
            "spread_bps": [r[5] for r in rows],
        },
        schema=CANONICAL_SCHEMA,
    )


def test_hand_calculated_spread_slippage_and_commission_applied_once() -> None:
    """Verify exact CFD cost math: mid +/- half-spread +/- slippage, plus optional commission."""
    # XAUUSD: contract_size=100, lot_step=0.01, min_lot=0.01, quote_currency=USD
    # Bar 0 (14:00 UTC): emit long signal with SL=1980.0 (stop dist ~20.2 USD/oz)
    # Bar 1 (14:15 UTC): open=2000.0 -> fills long at bar 1 open!
    # Bar 2 (14:30 UTC): open=2020.0 -> signal_exit from Bar 1 close fills at Bar 2 open!
    t0 = datetime(2025, 1, 6, 14, 0, tzinfo=timezone.utc)
    bars = _make_bars_df(
        [
            (t0, 1995.0, 2002.0, 1994.0, 2000.0, 10.0),
            (t0 + timedelta(minutes=15), 2000.0, 2010.0, 1990.0, 2008.0, 10.0),
            (t0 + timedelta(minutes=30), 2020.0, 2025.0, 2015.0, 2022.0, 10.0),
        ]
    )
    strat = _ScriptedStrategy(
        {
            0: Signal(side="long", stop_loss=1980.0, take_profit=2100.0, reason="enter"),
            1: Signal(side="flat", reason="exit"),
        }
    )

    # Case A: $0 commission, 10 bps spread (5 bps half-spread = $1.00 on 2000), 0 slippage
    res_zero_comm = run_replay(
        symbol="XAUUSD",
        timeframe="15m",
        bars_df=bars,
        strategy=strat,
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            spread_bps=10.0,
            slippage_bps=0.0,
            commission_per_lot_usd=0.0,
            commission_bps=0.0,
            risk_per_trade_pct=1.0,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    assert len(res_zero_comm.trades) == 1
    tr = res_zero_comm.trades[0]

    # Hand calculation:
    # entry_mid = 2000.0; half_spread = 2000 * 10 / 20000 = 1.0 -> entry_price = 2001.0
    # stop_dist = 2001.0 - 1980.0 = 21.0; risk_per_lot = 21.0 * 100 = 2100.0 USD
    # risk_budget = 1000.0 USD -> raw_lots = 1000/2100 = 0.47619 -> floored to 0.01 step = 0.47 lots
    # exit_mid = 2020.0; half_spread = 2020 * 10 / 20000 = 1.01 -> exit_price = 2018.99
    # gross_pnl_usd = (2018.99 - 2001.0) * 0.47 * 100 = 17.99 * 47 = 845.53 USD
    # spread_cost_usd = (1.0 + 1.01) * 0.47 * 100 = 94.47 USD (diagnostic, already inside fill prices)
    # commission_usd = 0.0 -> net_pnl_usd = 845.53 USD (NOT 845.53 - 94.47!)
    assert tr.entry_price == pytest.approx(2001.0, abs=1e-9)
    assert tr.exit_price == pytest.approx(2018.99, abs=1e-9)
    assert tr.lots == pytest.approx(0.47, abs=1e-9)
    assert tr.spread_cost_usd == pytest.approx(94.47, abs=1e-6)
    assert tr.commission_usd == pytest.approx(0.0, abs=1e-9)
    assert tr.net_pnl_usd == pytest.approx(845.53, abs=1e-6)
    assert res_zero_comm.metrics.final_equity_usd == pytest.approx(100_845.53, abs=1e-2)

    # Case B: Add explicit $3.00/lot round-trip commission + 0.5 bps per side
    res_with_comm = run_replay(
        symbol="XAUUSD",
        timeframe="15m",
        bars_df=bars,
        strategy=strat,
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            spread_bps=10.0,
            slippage_bps=0.0,
            commission_per_lot_usd=3.0,
            commission_bps=0.5,
            risk_per_trade_pct=1.0,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    tr_c = res_with_comm.trades[0]
    expected_flat = 0.47 * 3.0
    expected_bps = ((0.47 * 100 * 2001.0) + (0.47 * 100 * 2018.99)) * (0.5 / 10_000.0)
    expected_comm = expected_flat + expected_bps
    assert tr_c.commission_usd == pytest.approx(expected_comm, abs=1e-6)
    assert tr_c.net_pnl_usd == pytest.approx(845.53 - expected_comm, abs=1e-6)


def test_jpy_and_chf_currency_conversion_at_exit_time() -> None:
    """Verify GBPJPY converts JPY P&L at exit-time USDJPY and USDCHF converts at exit-time USD/CHF."""
    t0 = datetime(2025, 1, 6, 10, 0, tzinfo=timezone.utc)
    t1 = t0 + timedelta(minutes=15)
    t2 = t0 + timedelta(minutes=30)

    # GBPJPY: quote currency JPY, contract_size=100_000, zero spread/slippage for exact check
    gbpjpy_bars = _make_bars_df(
        [
            (t0, 194.5, 195.2, 194.4, 195.0, 0.0),
            (t1, 195.0, 196.0, 194.8, 195.8, 0.0),
            (t2, 197.0, 197.5, 196.8, 197.2, 0.0),
        ]
    )
    strat = _ScriptedStrategy(
        {
            0: Signal(side="long", stop_loss=194.0, take_profit=205.0),
            1: Signal(side="flat"),
        }
    )
    fx_map = {t1: 150.0, t2: 155.0}
    res_jpy = run_replay(
        symbol="GBPJPY",
        timeframe="15m",
        bars_df=gbpjpy_bars,
        strategy=strat,
        fx_rates_by_ts=fx_map,
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            spread_bps=0.0,
            slippage_bps=0.0,
            commission_per_lot_usd=0.0,
            risk_per_trade_pct=1.0,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    tr_jpy = res_jpy.trades[0]
    assert tr_jpy.fx_rate_at_exit == pytest.approx(155.0)
    expected_usd = tr_jpy.gross_pnl_quote / 155.0
    assert tr_jpy.gross_pnl_usd == pytest.approx(expected_usd, abs=1e-6)
    assert tr_jpy.net_pnl_usd == pytest.approx(expected_usd, abs=1e-6)

    # USDCHF: quote currency CHF, converted at exit_mid (0.9000)
    usdchf_bars = _make_bars_df(
        [
            (t0, 0.8780, 0.8810, 0.8775, 0.8800, 0.0),
            (t1, 0.8800, 0.8920, 0.8790, 0.8900, 0.0),
            (t2, 0.9000, 0.9010, 0.8990, 0.9005, 0.0),
        ]
    )
    strat_chf = _ScriptedStrategy(
        {
            0: Signal(side="long", stop_loss=0.8700, take_profit=0.9500),
            1: Signal(side="flat"),
        }
    )
    res_chf = run_replay(
        symbol="USDCHF",
        timeframe="15m",
        bars_df=usdchf_bars,
        strategy=strat_chf,
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            spread_bps=0.0,
            slippage_bps=0.0,
            commission_per_lot_usd=0.0,
            risk_per_trade_pct=1.0,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    tr_chf = res_chf.trades[0]
    assert tr_chf.fx_rate_at_exit == pytest.approx(0.9000)
    assert tr_chf.gross_pnl_usd == pytest.approx(tr_chf.gross_pnl_quote / 0.9000, abs=1e-6)


def test_no_lookahead_next_bar_fill_and_intrabar_stop_precedence_and_gap() -> None:
    """Verify signal at bar N fills at bar N+1 open, stop beats TP inside same bar, and gap fills at open."""
    t0 = datetime(2025, 1, 7, 14, 0, tzinfo=timezone.utc)
    # Test 1: Both SL (95) and TP (110) inside bar 2 -> stop must fill first at 95.0
    bars_ambig = _make_bars_df(
        [
            (t0, 99.0, 101.0, 98.5, 100.0, 0.0),
            (t0 + timedelta(minutes=15), 100.0, 103.0, 99.0, 102.0, 0.0),  # fills entry at 100.0
            (t0 + timedelta(minutes=30), 102.0, 115.0, 90.0, 112.0, 0.0),  # hits both SL=95 and TP=110
        ]
    )
    strat = _ScriptedStrategy({0: Signal(side="long", stop_loss=95.0, take_profit=110.0)})
    res = run_replay(
        symbol="BTCUSD",
        timeframe="15m",
        bars_df=bars_ambig,
        strategy=strat,
        broker_override=BrokerOverride(spread_bps=0.0, slippage_bps=0.0, session_filter_enabled=False),
        persist=False,
    )
    # History passed to on_bar must strictly grow 1, 2, 3 (never future bars)
    assert strat.seen_history_lengths == [1, 2, 3]
    assert len(res.trades) == 1
    assert res.trades[0].entry_time_utc == t0 + timedelta(minutes=15)  # strictly bar 1 open
    assert res.trades[0].exit_reason == "stop_loss"
    assert res.trades[0].exit_mid == pytest.approx(95.0)

    # Test 2: Gap down at bar 2 open (open=88.0 < SL=95.0) -> must fill at bar open 88.0
    bars_gap = _make_bars_df(
        [
            (t0, 99.0, 101.0, 98.5, 100.0, 0.0),
            (t0 + timedelta(minutes=15), 100.0, 103.0, 99.0, 102.0, 0.0),
            (t0 + timedelta(minutes=30), 88.0, 92.0, 87.0, 91.0, 0.0),
        ]
    )
    res_gap = run_replay(
        symbol="BTCUSD",
        timeframe="15m",
        bars_df=bars_gap,
        strategy=strat,
        broker_override=BrokerOverride(spread_bps=0.0, slippage_bps=0.0, session_filter_enabled=False),
        persist=False,
    )
    assert res_gap.trades[0].exit_reason == "stop_loss"
    assert res_gap.trades[0].exit_mid == pytest.approx(88.0)


def test_daily_drawdown_lockout_blocks_same_day_reentry() -> None:
    """Breaching daily drawdown lockout closes/blocks trades until the next session day."""
    day1 = datetime(2025, 1, 8, 10, 0, tzinfo=timezone.utc)
    day2 = datetime(2025, 1, 9, 10, 0, tzinfo=timezone.utc)
    # Risk 2% per trade, lockout at 1.5%: Trade 1 gaps through SL losing >2% -> triggers lockout on day 1.
    # Second signal on day 1 must be blocked; signal on day 2 must execute!
    bars = _make_bars_df(
        [
            (day1, 100.0, 101.0, 99.0, 100.0, 0.0),  # bar 0: signal long 1
            (day1 + timedelta(minutes=15), 100.0, 101.0, 99.5, 100.5, 0.0),  # bar 1: fills long 1
            (day1 + timedelta(minutes=30), 90.0, 91.0, 89.0, 90.0, 0.0),  # bar 2: gap SL loss (~4%), lockout!
            (day1 + timedelta(minutes=45), 90.0, 91.0, 89.5, 90.5, 0.0),  # bar 3: signal long 2 (same day)
            (day1 + timedelta(minutes=60), 90.5, 92.0, 90.0, 91.5, 0.0),  # bar 4: MUST BE BLOCKED
            (day2, 92.0, 93.0, 91.5, 92.5, 0.0),  # bar 5: next day signal long 3
            (day2 + timedelta(minutes=15), 92.5, 95.0, 92.0, 94.5, 0.0),  # bar 6: allowed & fills!
        ]
    )
    strat = _ScriptedStrategy(
        {
            0: Signal(side="long", stop_loss=95.0, take_profit=120.0),
            3: Signal(side="long", stop_loss=85.0, take_profit=110.0),
            5: Signal(side="long", stop_loss=87.5, take_profit=110.0),
        }
    )
    res = run_replay(
        symbol="BTCUSD",
        timeframe="15m",
        bars_df=bars,
        strategy=strat,
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            spread_bps=0.0,
            slippage_bps=0.0,
            risk_per_trade_pct=2.0,
            daily_drawdown_lockout_pct=1.5,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    assert res.metrics.daily_lockout_triggers == 1
    assert len(res.trades) == 2
    assert res.trades[0].entry_time_utc == day1 + timedelta(minutes=15)
    assert res.trades[1].entry_time_utc == day2 + timedelta(minutes=15)


def test_builtin_strategies_and_artifact_persistence(tmp_path: Path) -> None:
    """Verify EMA crossover & 15m ORB execute cleanly and persist metadata, equity, trades, metrics."""
    # Construct 3 sessions of 15m bars in NY timezone (DST-aware) with clear trend & ORB breakout
    rows: list[tuple[datetime, float, float, float, float, float]] = []
    price = 19500.0
    for day_offset in range(4):
        # 09:30 EST = 14:30 UTC in January
        sess_start = datetime(2025, 1, 6 + day_offset, 14, 30, tzinfo=timezone.utc)
        for step in range(26):
            ts = sess_start + timedelta(minutes=15 * step)
            # Opening bar establishes range, then strong directional breakout
            delta = 4.0 if step == 0 else (18.0 if day_offset % 2 == 0 else -16.0)
            o = price
            c = o + delta
            h = max(o, c) + 5.0
            l = min(o, c) - 5.0
            rows.append((ts, o, h, l, c, 0.8))
            price = c

    df = _make_bars_df(rows)

    res_orb = run_replay(
        symbol="NQ",
        timeframe="15m",
        bars_df=df,
        strategy=OpeningRangeBreakout15mStrategy(),
        run_type="backtest",
        data_source="synthetic",
        persist=True,
        runs_dir=tmp_path,
    )
    assert res_orb.run_dir is not None
    assert (res_orb.run_dir / "metadata.json").exists()
    assert (res_orb.run_dir / "metrics.json").exists()
    assert (res_orb.run_dir / "equity.parquet").exists()
    assert (res_orb.run_dir / "trades.parquet").exists()
    meta = json.loads((res_orb.run_dir / "metadata.json").read_text(encoding="utf-8"))
    assert meta["data_source"] == "synthetic"
    assert len(meta["data_hash"]) == 64
    assert res_orb.metrics.trade_count >= 2

    # Verify identical replay contract for simulated paper run with EMA crossover
    res_paper = run_replay(
        symbol="NQ",
        timeframe="15m",
        bars_df=df,
        strategy=EmaCrossoverStrategy({"fast_period": 4, "slow_period": 10}),
        run_type="paper",
        data_source="synthetic",
        persist=False,
    )
    assert res_paper.metadata.run_type == "paper"
    assert res_paper.equity_df.height == df.height


def test_walk_forward_two_year_boundaries_purge_and_embargo(tmp_path: Path) -> None:
    """Verify 2-year dataset yields 4 folds (12m train / 3m test / 3m step) with embargo & purge."""
    start = datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc)
    end = start + timedelta(days=730)

    splits = build_walk_forward_splits(
        start, end, train_days=365, test_days=91, step_days=91, embargo_days=1
    )
    assert len(splits) == 4
    for sp in splits:
        # Strict embargo gap of 1 day between train_end and test_start
        assert (sp.test_start_utc - sp.train_end_utc) == timedelta(days=1)
        assert sp.train_end_utc < sp.test_start_utc < sp.test_end_utc
    # Non-overlapping sequential OOS test windows
    for i in range(1, len(splits)):
        assert splits[i].test_start_utc == splits[i - 1].test_end_utc

    # Verify purge helper strips overlapping trades crossing embargo cutoff
    cutoff = datetime(2025, 1, 1, 0, 0, tzinfo=timezone.utc)
    dummy_t1 = TradeRecord(
        trade_id="T1",
        symbol="BTCUSD",
        side="long",
        lots=0.1,
        entry_time_utc=cutoff - timedelta(days=3),
        exit_time_utc=cutoff - timedelta(hours=2),
        entry_mid=100.0,
        exit_mid=105.0,
        entry_price=100.0,
        exit_price=105.0,
        stop_loss=95.0,
        fx_rate_at_exit=1.0,
        gross_pnl_quote=50.0,
        gross_pnl_usd=50.0,
        spread_cost_usd=0.0,
        slippage_cost_usd=0.0,
        commission_usd=0.0,
        swap_usd=0.0,
        net_pnl_usd=50.0,
        return_pct=0.05,
        exit_reason="take_profit",
    )
    dummy_t2 = dummy_t1.model_copy(
        update={
            "trade_id": "T2",
            "entry_time_utc": cutoff - timedelta(hours=4),
            "exit_time_utc": cutoff + timedelta(hours=6),
        }
    )
    kept, purged = purge_overlapping_trades([dummy_t1, dummy_t2], cutoff)
    assert purged == 1
    assert [t.trade_id for t in kept] == ["T1"]

    # End-to-end 2-year hourly walk-forward run (fast deterministic series)
    import math

    hourly_rows = []
    cur = start
    p = 50000.0
    step_i = 0
    while cur < end:
        # Oscillating macro trend so EMA generates trades across all 4 folds
        drift = 120.0 * math.sin(step_i / 48.0)
        o = p
        c = max(10000.0, o + drift)
        h = max(o, c) + 80.0
        l = min(o, c) - 80.0
        hourly_rows.append((cur, o, h, l, c, 4.0))
        p = c
        cur += timedelta(hours=1)
        step_i += 1

    df_2y = _make_bars_df(hourly_rows)
    wf = run_walk_forward(
        symbol="BTCUSD",
        timeframe="1h",
        bars_df=df_2y,
        strategy_factory=lambda params: EmaCrossoverStrategy(params),
        data_source="synthetic",
        train_days=365,
        test_days=91,
        step_days=91,
        embargo_days=1,
        persist=True,
        runs_dir=tmp_path,
    )
    assert len(wf.folds) == 4
    assert wf.oos_equity_df.height > 0
    assert wf.run_dir is not None and (wf.run_dir / "metrics.json").exists()
    metrics_json = json.loads((wf.run_dir / "metrics.json").read_text(encoding="utf-8"))
    assert metrics_json["oos_only"] is True
    assert metrics_json["fold_count"] == 4
