"""Tests for CFD leverage margin caps, overall drawdown lockout, 4h/1d resampling, and prop-firm Monte Carlo."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Sequence

import polars as pl
import pytest
from fastapi.testclient import TestClient

from backend.api.main import create_app
from backend.data.cache import resample_bars
from backend.data.massive_client import CANONICAL_SCHEMA
from backend.engine.models import Bar, BrokerOverride, OpenPosition, Signal
from backend.engine.prop_firm import PropFirmConfig, evaluate_prop_firm_challenge
from backend.engine.runner import run_replay
from backend.services.workbench_service import WorkbenchService
from backend.strategies.base import BaseStrategy


class _OneShotLong(BaseStrategy):
    name = "oneshot_long"
    description = "Emits one long signal on bar 0."

    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        if index == 0:
            # Very tight stop so risk sizing wants huge lots -> leverage cap should bind!
            return Signal(side="long", stop_loss=bar.close - 1.0, take_profit=bar.close + 20.0)
        return None


def _make_df(rows: list[tuple[datetime, float, float, float, float]]) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "timestamp_utc": [r[0] for r in rows],
            "open": [r[1] for r in rows],
            "high": [r[2] for r in rows],
            "low": [r[3] for r in rows],
            "close": [r[4] for r in rows],
            "volume": [100.0 for _ in rows],
            "spread_bps": [0.0 for _ in rows],
        },
        schema=CANONICAL_SCHEMA,
    )


def test_cfd_leverage_caps_position_size_and_tracks_margin() -> None:
    t0 = datetime(2025, 2, 3, 14, 0, tzinfo=timezone.utc)
    # XAUUSD contract_size=100, price=2000 -> 1 lot notional = $200,000.
    # Account = $100,000, risk=2% ($2,000), stop_dist=$1 -> risk sizing wants 20 lots ($4M notional).
    # With 1:10 leverage, max notional = $1,000,000 -> max_margin_lots = 5.00 lots!
    df = _make_df(
        [
            (t0, 2000.0, 2001.0, 1999.5, 2000.0),
            (t0 + timedelta(minutes=5), 2000.0, 2005.0, 1999.5, 2004.0),
            (t0 + timedelta(minutes=10), 2004.0, 2008.0, 2003.0, 2006.0),
        ]
    )
    res = run_replay(
        symbol="XAUUSD",
        timeframe="5m",
        bars_df=df,
        strategy=_OneShotLong(),
        broker_override=BrokerOverride(
            initial_balance_usd=100_000.0,
            leverage=10.0,
            risk_per_trade_pct=2.0,
            spread_bps=0.0,
            slippage_bps=0.0,
            session_filter_enabled=False,
        ),
        persist=False,
    )
    assert len(res.trades) == 1
    assert res.trades[0].lots == pytest.approx(5.0, abs=1e-6)
    assert res.metrics.leverage_used == pytest.approx(10.0)
    assert res.metrics.peak_margin_used_pct == pytest.approx(100.0, abs=0.5)


def test_resample_5m_to_4h_and_1d() -> None:
    t0 = datetime(2025, 3, 3, 0, 0, tzinfo=timezone.utc)
    # 48 hours of 5m bars -> 12 bars at 4h, 2 bars at 1d
    rows = [
        (t0 + timedelta(minutes=5 * i), 100.0 + i * 0.1, 101.0 + i * 0.1, 99.5 + i * 0.1, 100.5 + i * 0.1)
        for i in range(48 * 12)
    ]
    df_5m = _make_df(rows)
    df_4h = resample_bars(df_5m, "4h")
    df_1d = resample_bars(df_5m, "1d")
    assert df_4h.height == 12
    assert df_1d.height == 2


def test_prop_firm_monte_carlo_and_endpoint(tmp_path: Path) -> None:
    # Strong positive expectancy trade set should yield high pass probability
    t0 = datetime(2025, 1, 2, 10, 0, tzinfo=timezone.utc)
    returns = [1.8, 1.8, -0.9, 1.8, -0.9, 1.8, 1.8, -0.9, 1.8, 1.8] * 4
    trades_df = pl.DataFrame(
        {
            "entry_time_utc": [t0 + timedelta(days=i // 2, hours=(i % 2) * 2) for i in range(len(returns))],
            "return_pct": returns,
        }
    )
    eq_vals = [100_000.0]
    for r in returns:
        eq_vals.append(eq_vals[-1] * (1.0 + r / 100.0))
    equity_df = pl.DataFrame(
        {
            "timestamp_utc": [t0 + timedelta(days=i // 2) for i in range(len(eq_vals))],
            "equity": eq_vals,
            "balance": eq_vals,
            "drawdown_pct": [0.0 for _ in eq_vals],
        }
    )

    cfg = PropFirmConfig(
        preset_name="FTMO 2-Step ($100k)",
        steps=2,
        phase1_target_pct=10.0,
        phase2_target_pct=5.0,
        max_daily_loss_pct=5.0,
        max_overall_loss_pct=10.0,
        min_trading_days=4,
        max_days=60,
        risk_per_trade_pct=1.0,
        simulations=500,
        seed=42,
    )
    eval_res = evaluate_prop_firm_challenge("run_demo", trades_df, equity_df, 1.0, cfg)
    assert eval_res.pass_probability_pct > 75.0
    assert eval_res.risk_rating == "Strong Edge"
    assert len(eval_res.risk_sensitivity) == 4
    assert eval_res.median_days_to_pass is not None

    # Verify FastAPI /api/prop-firm/evaluate endpoint works end-to-end
    svc = WorkbenchService(cache_dir=tmp_path / "parquet", runs_dir=tmp_path / "runs")
    app = create_app(service=svc)
    client = TestClient(app)
    bt = client.post(
        "/api/backtest",
        json={"symbol": "BTCUSD", "timeframe": "15m", "lookback_days": 5, "dry_run": True},
    )
    assert bt.status_code == 200
    run_id = bt.json()["run_id"]
    pf = client.post(
        "/api/prop-firm/evaluate",
        json={"run_id": run_id, "config": cfg.model_dump()},
    )
    assert pf.status_code == 200
    assert 0.0 <= pf.json()["pass_probability_pct"] <= 100.0
