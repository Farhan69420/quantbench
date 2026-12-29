"""Base strategy interface enforcing strict no-lookahead bar-by-bar evaluation."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Sequence

from backend.engine.models import Bar, OpenPosition, Signal


class BaseStrategy(ABC):
    """Abstract base class for built-in and AI-generated CFD strategies.

    Contract:
    - `on_bar` receives ONLY the current bar and historical bars up to `index` (inclusive).
    - Returned `Signal` is queued on bar `index` close and executed no earlier than bar `index + 1` open.
    """

    name: str = "base"
    description: str = "Base strategy interface"
    default_params: dict[str, Any] = {}

    def __init__(self, params: dict[str, Any] | None = None) -> None:
        merged = dict(self.default_params)
        if params:
            merged.update(params)
        self.params: dict[str, Any] = merged

    def reset(self) -> None:
        """Reset any internal rolling state before starting a replay."""

    def param_grid(self) -> list[dict[str, Any]]:
        """Optional small parameter grid used during walk-forward training folds."""
        return [dict(self.params)]

    @abstractmethod
    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        """Return a Signal at bar close, or None for no action."""
