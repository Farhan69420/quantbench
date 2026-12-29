"""Baseline Strategy 1: Dual EMA Crossover with ATR-based stop-loss and take-profit."""

from __future__ import annotations

from typing import Any, Sequence

from backend.engine.models import Bar, OpenPosition, Signal
from backend.strategies.base import BaseStrategy


class EmaCrossoverStrategy(BaseStrategy):
    name = "ema_crossover"
    description = (
        "Trend-following fast/slow EMA crossover with ATR-scaled protective stop-loss and take-profit."
    )
    default_params = {
        "fast_period": 12,
        "slow_period": 26,
        "atr_period": 14,
        "sl_atr_mult": 1.5,
        "tp_atr_mult": 2.5,
    }

    def __init__(self, params: dict[str, Any] | None = None) -> None:
        super().__init__(params)
        self.reset()

    def reset(self) -> None:
        self._fast_ema: float | None = None
        self._slow_ema: float | None = None
        self._prev_fast: float | None = None
        self._prev_slow: float | None = None
        self._atr: float | None = None
        self._prev_close: float | None = None
        self._bar_count: int = 0

    def param_grid(self) -> list[dict[str, Any]]:
        base = dict(self.params)
        return [
            base,
            {**base, "fast_period": 8, "slow_period": 21},
            {**base, "fast_period": 15, "slow_period": 35},
        ]

    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        fast_p = max(2, int(self.params["fast_period"]))
        slow_p = max(fast_p + 1, int(self.params["slow_period"]))
        atr_p = max(2, int(self.params["atr_period"]))
        sl_mult = float(self.params["sl_atr_mult"])
        tp_mult = float(self.params["tp_atr_mult"])

        self._bar_count += 1
        alpha_fast = 2.0 / (fast_p + 1.0)
        alpha_slow = 2.0 / (slow_p + 1.0)

        self._prev_fast = self._fast_ema
        self._prev_slow = self._slow_ema

        if self._fast_ema is None:
            self._fast_ema = bar.close
            self._slow_ema = bar.close
        else:
            assert self._slow_ema is not None
            self._fast_ema = alpha_fast * bar.close + (1.0 - alpha_fast) * self._fast_ema
            self._slow_ema = alpha_slow * bar.close + (1.0 - alpha_slow) * self._slow_ema

        # True Range & Wilder ATR
        if self._prev_close is None:
            tr = bar.high - bar.low
        else:
            tr = max(
                bar.high - bar.low,
                abs(bar.high - self._prev_close),
                abs(bar.low - self._prev_close),
            )
        self._prev_close = bar.close

        if self._atr is None:
            self._atr = tr
        else:
            self._atr = ((self._atr * (atr_p - 1)) + tr) / atr_p

        if (
            self._bar_count <= slow_p
            or self._prev_fast is None
            or self._prev_slow is None
            or self._atr is None
            or self._atr <= 0
        ):
            return None

        crossed_up = self._prev_fast <= self._prev_slow and self._fast_ema > self._slow_ema
        crossed_dn = self._prev_fast >= self._prev_slow and self._fast_ema < self._slow_ema

        if crossed_up and (position is None or position.side == "short"):
            sl = bar.close - sl_mult * self._atr
            tp = bar.close + tp_mult * self._atr
            return Signal(side="long", stop_loss=sl, take_profit=tp, reason="ema_bullish_cross")

        if crossed_dn and (position is None or position.side == "long"):
            sl = bar.close + sl_mult * self._atr
            tp = bar.close - tp_mult * self._atr
            return Signal(side="short", stop_loss=sl, take_profit=tp, reason="ema_bearish_cross")

        return None
