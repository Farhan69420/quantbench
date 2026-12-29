"""Baseline Strategy 2: 15-Minute Opening Range Breakout with configurable per-symbol session open."""

from __future__ import annotations

from typing import Any, Sequence
from zoneinfo import ZoneInfo

from backend.engine.models import Bar, OpenPosition, Signal
from backend.strategies.base import BaseStrategy


def _hhmm_to_minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


class OpeningRangeBreakout15mStrategy(BaseStrategy):
    name = "orb_15m"
    description = (
        "15-minute Opening Range Breakout using each symbol's IANA timezone and configurable session open (DST-aware)."
    )
    default_params = {
        "orb_minutes": 15,
        "rr_multiple": 2.0,
        "max_trades_per_day": 1,
        "min_range_bps": 2.0,
        "session_open_override": None,
        "session_timezone_override": None,
    }

    def __init__(self, params: dict[str, Any] | None = None) -> None:
        super().__init__(params)
        self.reset()

    def reset(self) -> None:
        self._current_day: str | None = None
        self._orb_high: float | None = None
        self._orb_low: float | None = None
        self._orb_ready: bool = False
        self._trades_today: int = 0

    def param_grid(self) -> list[dict[str, Any]]:
        base = dict(self.params)
        return [
            base,
            {**base, "rr_multiple": 1.5},
            {**base, "rr_multiple": 2.5},
        ]

    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        sym_cfg = context.get("broker_symbol_config") or {}
        tz_name = (
            self.params.get("session_timezone_override")
            or sym_cfg.get("session_timezone")
            or "America/New_York"
        )
        open_str = (
            self.params.get("session_open_override")
            or sym_cfg.get("orb_session_open")
            or sym_cfg.get("session_open")
            or "09:30"
        )
        close_str = sym_cfg.get("session_close") or "16:00"
        is_24_7 = bool(sym_cfg.get("is_24_7", False))

        tz = ZoneInfo(tz_name)
        local_dt = bar.timestamp_utc.astimezone(tz)
        day_key = local_dt.date().isoformat()

        if self._current_day != day_key:
            self._current_day = day_key
            self._orb_high = None
            self._orb_low = None
            self._orb_ready = False
            self._trades_today = 0

        orb_minutes = max(5, int(self.params["orb_minutes"]))
        open_min = _hhmm_to_minutes(open_str)
        orb_end_min = open_min + orb_minutes
        close_min = _hhmm_to_minutes(close_str)
        cur_min = local_dt.hour * 60 + local_dt.minute

        # Accumulate bars whose start falls inside [open_min, open_min + orb_minutes)
        if open_min <= cur_min < orb_end_min:
            self._orb_high = bar.high if self._orb_high is None else max(self._orb_high, bar.high)
            self._orb_low = bar.low if self._orb_low is None else min(self._orb_low, bar.low)
            self._orb_ready = True
            return None

        # Before ORB window completes, or outside trading session
        if not self._orb_ready or cur_min < orb_end_min:
            return None
        if not is_24_7 and cur_min >= close_min:
            if position is not None:
                return Signal(side="flat", reason="orb_session_close_exit")
            return None

        max_trades = int(self.params["max_trades_per_day"])
        if position is not None or self._trades_today >= max_trades:
            return None

        assert self._orb_high is not None and self._orb_low is not None
        orb_range = self._orb_high - self._orb_low
        min_range = bar.close * (float(self.params["min_range_bps"]) / 10_000.0)
        if orb_range <= max(min_range, 1e-9):
            return None

        rr = float(self.params["rr_multiple"])
        if bar.close > self._orb_high:
            self._trades_today += 1
            return Signal(
                side="long",
                stop_loss=self._orb_low,
                take_profit=bar.close + rr * orb_range,
                reason="orb_15m_breakout_long",
            )
        if bar.close < self._orb_low:
            self._trades_today += 1
            return Signal(
                side="short",
                stop_loss=self._orb_high,
                take_profit=bar.close - rr * orb_range,
                reason="orb_15m_breakout_short",
            )
        return None
