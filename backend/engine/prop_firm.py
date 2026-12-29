"""Prop Firm Challenge Simulator & Deterministic Monte Carlo Pass-Probability Predictor."""

from __future__ import annotations

import math
import random
from statistics import median
from typing import Any, Literal

import polars as pl
from pydantic import BaseModel, Field


class PropFirmConfig(BaseModel):
    preset_name: str = "FTMO 2-Step ($100k)"
    account_size_usd: float = Field(default=100_000.0, ge=5_000.0, le=2_000_000.0)
    steps: Literal[1, 2] = 2
    phase1_target_pct: float = Field(default=10.0, ge=1.0, le=50.0)
    phase2_target_pct: float = Field(default=5.0, ge=0.0, le=50.0)
    max_daily_loss_pct: float = Field(default=5.0, ge=0.5, le=25.0)
    max_overall_loss_pct: float = Field(default=10.0, ge=1.0, le=50.0)
    trailing_drawdown: bool = False
    min_trading_days: int = Field(default=4, ge=0, le=60)
    max_days: int = Field(default=60, ge=5, le=365)
    leverage: float = Field(default=100.0, ge=1.0, le=500.0)
    risk_per_trade_pct: float = Field(default=1.0, ge=0.1, le=2.0)
    simulations: int = Field(default=2000, ge=200, le=10_000)
    seed: int = 42


class RiskSensitivityPoint(BaseModel):
    risk_per_trade_pct: float
    pass_probability_pct: float
    daily_breach_prob_pct: float
    overall_breach_prob_pct: float


class PropFirmEvaluationResult(BaseModel):
    run_id: str
    preset_name: str
    steps: int
    simulations: int
    sample_trades_used: int
    avg_trades_per_active_day: float
    pass_probability_pct: float
    phase1_pass_prob_pct: float
    phase2_pass_prob_pct: float
    daily_breach_prob_pct: float
    overall_breach_prob_pct: float
    timeout_prob_pct: float
    median_days_to_pass: float | None
    historical_passed_phase1: bool
    historical_max_daily_dd_pct: float
    historical_max_overall_dd_pct: float
    historical_total_return_pct: float
    risk_rating: Literal["Strong Edge", "Moderate Odds", "High Risk", "Unlikely"]
    recommendation: str
    risk_sensitivity: list[RiskSensitivityPoint]
    config: PropFirmConfig


def _simulate_single_phase(
    rng: random.Random,
    trade_returns_pct: list[float],
    trades_per_day: int,
    target_pct: float,
    max_daily_loss_pct: float,
    max_overall_loss_pct: float,
    trailing_drawdown: bool,
    min_trading_days: int,
    max_days: int,
) -> tuple[Literal["pass", "daily_breach", "overall_breach", "timeout"], int]:
    """Simulate one prop-firm evaluation phase on a normalized equity base of 100.0."""
    equity = 100.0
    peak_equity = 100.0
    target_level = 100.0 + target_pct
    n_pool = len(trade_returns_pct)

    for day in range(1, max_days + 1):
        day_start = equity
        daily_floor = day_start * (1.0 - max_daily_loss_pct / 100.0)

        for _ in range(trades_per_day):
            r_pct = trade_returns_pct[rng.randrange(n_pool)]
            equity = equity * (1.0 + r_pct / 100.0)
            if equity > peak_equity:
                peak_equity = equity

            overall_floor = (
                peak_equity * (1.0 - max_overall_loss_pct / 100.0)
                if trailing_drawdown
                else 100.0 * (1.0 - max_overall_loss_pct / 100.0)
            )
            if equity <= daily_floor:
                return "daily_breach", day
            if equity <= overall_floor:
                return "overall_breach", day

        if equity >= target_level and day >= min_trading_days:
            return "pass", day

    return "timeout", max_days


def _run_monte_carlo(
    scaled_returns_pct: list[float],
    trades_per_day: int,
    cfg: PropFirmConfig,
) -> dict[str, Any]:
    rng = random.Random(cfg.seed)
    p1_passes = 0
    full_passes = 0
    daily_breaches = 0
    overall_breaches = 0
    timeouts = 0
    pass_days: list[int] = []

    for _ in range(cfg.simulations):
        res1, d1 = _simulate_single_phase(
            rng=rng,
            trade_returns_pct=scaled_returns_pct,
            trades_per_day=trades_per_day,
            target_pct=cfg.phase1_target_pct,
            max_daily_loss_pct=cfg.max_daily_loss_pct,
            max_overall_loss_pct=cfg.max_overall_loss_pct,
            trailing_drawdown=cfg.trailing_drawdown,
            min_trading_days=cfg.min_trading_days,
            max_days=cfg.max_days,
        )
        if res1 == "daily_breach":
            daily_breaches += 1
            continue
        if res1 == "overall_breach":
            overall_breaches += 1
            continue
        if res1 == "timeout":
            timeouts += 1
            continue

        p1_passes += 1
        if cfg.steps == 1 or cfg.phase2_target_pct <= 0:
            full_passes += 1
            pass_days.append(d1)
            continue

        res2, d2 = _simulate_single_phase(
            rng=rng,
            trade_returns_pct=scaled_returns_pct,
            trades_per_day=trades_per_day,
            target_pct=cfg.phase2_target_pct,
            max_daily_loss_pct=cfg.max_daily_loss_pct,
            max_overall_loss_pct=cfg.max_overall_loss_pct,
            trailing_drawdown=cfg.trailing_drawdown,
            min_trading_days=cfg.min_trading_days,
            max_days=cfg.max_days,
        )
        if res2 == "pass":
            full_passes += 1
            pass_days.append(d1 + d2)
        elif res2 == "daily_breach":
            daily_breaches += 1
        elif res2 == "overall_breach":
            overall_breaches += 1
        else:
            timeouts += 1

    n = float(cfg.simulations)
    p1_prob = (p1_passes / n) * 100.0
    full_prob = (full_passes / n) * 100.0
    p2_cond = (full_passes / p1_passes * 100.0) if p1_passes > 0 else 0.0
    return {
        "pass_prob": round(full_prob, 2),
        "p1_prob": round(p1_prob, 2),
        "p2_prob": round(p2_cond, 2) if cfg.steps == 2 else 100.0,
        "daily_breach_prob": round((daily_breaches / n) * 100.0, 2),
        "overall_breach_prob": round((overall_breaches / n) * 100.0, 2),
        "timeout_prob": round((timeouts / n) * 100.0, 2),
        "median_days": round(float(median(pass_days)), 1) if pass_days else None,
    }


def evaluate_prop_firm_challenge(
    run_id: str,
    trades_df: pl.DataFrame,
    equity_df: pl.DataFrame,
    base_risk_per_trade_pct: float,
    cfg: PropFirmConfig,
) -> PropFirmEvaluationResult:
    """Evaluate historical compliance and run bootstrap Monte Carlo pass-probability prediction."""
    if trades_df.height == 0:
        return PropFirmEvaluationResult(
            run_id=run_id,
            preset_name=cfg.preset_name,
            steps=cfg.steps,
            simulations=cfg.simulations,
            sample_trades_used=0,
            avg_trades_per_active_day=0.0,
            pass_probability_pct=0.0,
            phase1_pass_prob_pct=0.0,
            phase2_pass_prob_pct=0.0,
            daily_breach_prob_pct=0.0,
            overall_breach_prob_pct=0.0,
            timeout_prob_pct=100.0,
            median_days_to_pass=None,
            historical_passed_phase1=False,
            historical_max_daily_dd_pct=0.0,
            historical_max_overall_dd_pct=0.0,
            historical_total_return_pct=0.0,
            risk_rating="Unlikely",
            recommendation="No executed trades in this run. Run a backtest with active trades first.",
            risk_sensitivity=[],
            config=cfg,
        )

    # Empirical trade returns (% of account at entry)
    raw_returns = [float(x) for x in trades_df["return_pct"].to_list()]
    base_risk = max(0.05, float(base_risk_per_trade_pct or 1.0))

    # Empirical active trading days & average trades per active trading day
    active_days = (
        trades_df.select(pl.col("entry_time_utc").dt.date().n_unique()).item() or 1
    )
    avg_trades_per_day = max(1.0, len(raw_returns) / float(active_days))
    sim_trades_per_day = max(1, min(12, int(round(avg_trades_per_day))))

    # Historical daily & overall drawdown from equity_df
    hist_total_ret = 0.0
    hist_max_overall_dd = 0.0
    hist_max_daily_dd = 0.0
    if equity_df.height >= 2:
        eq0 = float(equity_df["equity"][0])
        eq_end = float(equity_df["equity"][-1])
        hist_total_ret = ((eq_end - eq0) / eq0) * 100.0 if eq0 > 0 else 0.0
        hist_max_overall_dd = float(equity_df["drawdown_pct"].max() or 0.0)
        daily_eq = (
            equity_df.group_by_dynamic("timestamp_utc", every="1d", closed="left", label="left")
            .agg(
                [
                    pl.col("equity").first().alias("day_open"),
                    pl.col("equity").min().alias("day_low"),
                ]
            )
            .with_columns(
                (((pl.col("day_open") - pl.col("day_low")) / pl.col("day_open")) * 100.0).alias(
                    "day_dd"
                )
            )
        )
        if daily_eq.height > 0:
            hist_max_daily_dd = max(0.0, float(daily_eq["day_dd"].max() or 0.0))

    hist_passed_p1 = (
        hist_total_ret >= cfg.phase1_target_pct
        and hist_max_daily_dd < cfg.max_daily_loss_pct
        and hist_max_overall_dd < cfg.max_overall_loss_pct
        and active_days >= cfg.min_trading_days
    )

    # Scale empirical trade returns proportionally to selected challenge risk_per_trade_pct
    scale = cfg.risk_per_trade_pct / base_risk
    scaled_returns = [max(-95.0, r * scale) for r in raw_returns]
    mc = _run_monte_carlo(scaled_returns, sim_trades_per_day, cfg)

    # Risk sensitivity curve across [0.5%, 1.0%, 1.5%, 2.0%] risk per trade
    sensitivity: list[RiskSensitivityPoint] = []
    for test_risk in (0.5, 1.0, 1.5, 2.0):
        s_scale = test_risk / base_risk
        s_rets = [max(-95.0, r * s_scale) for r in raw_returns]
        s_cfg = cfg.model_copy(update={"risk_per_trade_pct": test_risk, "simulations": min(cfg.simulations, 1000)})
        s_mc = _run_monte_carlo(s_rets, sim_trades_per_day, s_cfg)
        sensitivity.append(
            RiskSensitivityPoint(
                risk_per_trade_pct=test_risk,
                pass_probability_pct=s_mc["pass_prob"],
                daily_breach_prob_pct=s_mc["daily_breach_prob"],
                overall_breach_prob_pct=s_mc["overall_breach_prob"],
            )
        )

    pass_prob = mc["pass_prob"]
    if pass_prob >= 60.0:
        rating: Literal["Strong Edge", "Moderate Odds", "High Risk", "Unlikely"] = "Strong Edge"
    elif pass_prob >= 35.0:
        rating = "Moderate Odds"
    elif pass_prob >= 15.0:
        rating = "High Risk"
    else:
        rating = "Unlikely"

    best_sens = max(sensitivity, key=lambda pt: pt.pass_probability_pct)
    if best_sens.pass_probability_pct > pass_prob + 3.0:
        rec = (
            f"Adjusting risk/trade to {best_sens.risk_per_trade_pct:.1f}% improves estimated pass "
            f"odds from {pass_prob:.1f}% to {best_sens.pass_probability_pct:.1f}% "
            f"(overall breach drops to {best_sens.overall_breach_prob_pct:.1f}%)."
        )
    elif mc["daily_breach_prob"] > mc["overall_breach_prob"] and mc["daily_breach_prob"] > 20.0:
        rec = (
            f"Daily loss limit ({cfg.max_daily_loss_pct:.1f}%) is the #1 failure driver "
            f"({mc['daily_breach_prob']:.1f}%). Consider lowering risk/trade or capping daily trades."
        )
    elif pass_prob >= 55.0:
        rec = (
            f"Positive expectancy aligns well with {cfg.preset_name} rules "
            f"(median {mc['median_days']} trading days to pass)."
        )
    else:
        rec = (
            f"Current trade distribution yields {pass_prob:.1f}% pass odds over {cfg.simulations} "
            f"bootstrapped paths. Improve Profit Factor or reduce stop variance before risking challenge fees."
        )

    # Guard against NaN
    if math.isnan(hist_max_daily_dd):
        hist_max_daily_dd = 0.0

    return PropFirmEvaluationResult(
        run_id=run_id,
        preset_name=cfg.preset_name,
        steps=cfg.steps,
        simulations=cfg.simulations,
        sample_trades_used=len(raw_returns),
        avg_trades_per_active_day=round(avg_trades_per_day, 2),
        pass_probability_pct=pass_prob,
        phase1_pass_prob_pct=mc["p1_prob"],
        phase2_pass_prob_pct=mc["p2_prob"],
        daily_breach_prob_pct=mc["daily_breach_prob"],
        overall_breach_prob_pct=mc["overall_breach_prob"],
        timeout_prob_pct=mc["timeout_prob"],
        median_days_to_pass=mc["median_days"],
        historical_passed_phase1=hist_passed_p1,
        historical_max_daily_dd_pct=round(hist_max_daily_dd, 2),
        historical_max_overall_dd_pct=round(hist_max_overall_dd, 2),
        historical_total_return_pct=round(hist_total_ret, 2),
        risk_rating=rating,
        recommendation=rec,
        risk_sensitivity=sensitivity,
        config=cfg,
    )
