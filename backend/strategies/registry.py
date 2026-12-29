"""Strategy registry discovering built-in and approved generated strategies."""

from __future__ import annotations

import importlib.util
import inspect
from pathlib import Path
from typing import Any

from backend.strategies.base import BaseStrategy
from backend.strategies.ema_crossover import EmaCrossoverStrategy
from backend.strategies.orb_15m import OpeningRangeBreakout15mStrategy

GENERATED_DIR = Path(__file__).resolve().parent / "generated"

BUILTIN_STRATEGIES: dict[str, type[BaseStrategy]] = {
    EmaCrossoverStrategy.name: EmaCrossoverStrategy,
    OpeningRangeBreakout15mStrategy.name: OpeningRangeBreakout15mStrategy,
}


def _load_generated_strategies(generated_dir: Path | None = None) -> dict[str, type[BaseStrategy]]:
    found: dict[str, type[BaseStrategy]] = {}
    target_dir = generated_dir or GENERATED_DIR
    if not target_dir.exists():
        return found
    for py_file in sorted(target_dir.glob("*.py")):
        if py_file.name.startswith("_"):
            continue
        module_name = f"backend.strategies.generated.{py_file.stem}"
        spec = importlib.util.spec_from_file_location(module_name, py_file)
        if spec is None or spec.loader is None:
            continue
        mod = importlib.util.module_from_spec(spec)
        try:
            spec.loader.exec_module(mod)
        except Exception:
            continue
        for _, obj in inspect.getmembers(mod, inspect.isclass):
            if issubclass(obj, BaseStrategy) and obj is not BaseStrategy:
                found[obj.name] = obj
    return found


def list_strategies(generated_dir: Path | None = None) -> list[dict[str, Any]]:
    all_strats = {**BUILTIN_STRATEGIES, **_load_generated_strategies(generated_dir)}
    result: list[dict[str, Any]] = []
    for name, cls in sorted(all_strats.items()):
        result.append(
            {
                "name": name,
                "description": cls.description,
                "default_params": dict(cls.default_params),
                "source": "builtin" if name in BUILTIN_STRATEGIES else "ollama_generated",
            }
        )
    return result


def create_strategy(
    name: str,
    params: dict[str, Any] | None = None,
    generated_dir: Path | None = None,
) -> BaseStrategy:
    all_strats = {**BUILTIN_STRATEGIES, **_load_generated_strategies(generated_dir)}
    if name not in all_strats:
        raise ValueError(f"Unknown strategy '{name}'. Available: {sorted(all_strats.keys())}")
    return all_strats[name](params=params)
