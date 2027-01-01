"""Groq OpenAI-compatible strategy builder with 3-model pool, header tracking, and 429 fallback."""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import httpx
from pydantic import BaseModel, Field, field_validator

from backend.config import PROJECT_ROOT, RuntimeSettings, get_settings
from backend.strategies.registry import BUILTIN_STRATEGIES, GENERATED_DIR

# Ordered free-tier Groq model pool (10 RPM / 100 RPD / 8K TPM / 200K TPD each)
GROQ_MODEL_POOL: tuple[dict[str, Any], ...] = (
    {
        "id": "openai/gpt-oss-120b",
        "label": "GPT-OSS 120B",
        "tier_role": "Primary • Strongest reasoning",
        "rpm_limit": 10,
        "rpd_limit": 100,
        "tpm_limit": 8_000,
        "tpd_limit": 200_000,
    },
    {
        "id": "qwen/qwen3.8-27b",
        "label": "Qwen 3.8 27B",
        "tier_role": "Coding & structured JSON",
        "rpm_limit": 10,
        "rpd_limit": 100,
        "tpm_limit": 8_000,
        "tpd_limit": 200_000,
    },
    {
        "id": "openai/gpt-oss-20b",
        "label": "GPT-OSS 20B",
        "tier_role": "Fast fallback",
        "rpm_limit": 10,
        "rpd_limit": 100,
        "tpm_limit": 8_000,
        "tpd_limit": 200_000,
    },
)

GROQ_MODEL_IDS: tuple[str, ...] = tuple(m["id"] for m in GROQ_MODEL_POOL)

# AST import allowlist & security blocklists (unchanged from original safety gate)
ALLOWED_IMPORT_MODULES: frozenset[str] = frozenset(
    {
        "math",
        "statistics",
        "datetime",
        "zoneinfo",
        "dataclasses",
        "typing",
        "backend.strategies.base",
        "backend.engine.models",
    }
)

BLOCKED_CALL_NAMES: frozenset[str] = frozenset(
    {
        "eval",
        "exec",
        "compile",
        "open",
        "__import__",
        "getattr",
        "setattr",
        "delattr",
        "globals",
        "locals",
        "vars",
        "dir",
        "breakpoint",
        "input",
        "memoryview",
        "exit",
        "quit",
        "help",
        "classmethod",
        "staticmethod",
    }
)

BLOCKED_NAME_REFS: frozenset[str] = frozenset(
    {
        "__builtins__",
        "__import__",
        "__loader__",
        "__spec__",
        "__file__",
        "__package__",
        "__subclasses__",
        "__globals__",
        "__code__",
        "__class__",
        "__mro__",
        "__bases__",
        "os",
        "sys",
        "subprocess",
        "socket",
        "http",
        "urllib",
        "httpx",
        "requests",
        "pathlib",
        "shutil",
        "importlib",
        "ctypes",
        "pickle",
    }
)

STRATEGY_NAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,48}$")
_DURATION_TOKEN_RE = re.compile(r"(\d+(?:\.\d+)?)(ms|h|m|s)")


class StrategySpec(BaseModel):
    name: str = Field(..., description="Unique snake_case strategy identifier")
    description: str = Field(..., min_length=5, max_length=400)
    indicators: list[str] = Field(default_factory=list)
    entry_rules: list[str] = Field(..., min_length=1)
    exit_rules: list[str] = Field(..., min_length=1)
    default_params: dict[str, int | float | str | bool] = Field(default_factory=dict)
    risk_notes: str = Field(default="Uses protective stop-loss on every entry signal.")

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not STRATEGY_NAME_RE.match(cleaned):
            raise ValueError(
                "Strategy name must be snake_case (3-49 chars, starting with a lowercase letter)."
            )
        if cleaned in BUILTIN_STRATEGIES:
            raise ValueError(f"Strategy name '{cleaned}' collides with a built-in strategy.")
        return cleaned


class AstValidationReport(BaseModel):
    valid: bool
    errors: list[str] = Field(default_factory=list)
    imported_modules: list[str] = Field(default_factory=list)
    strategy_class_name: str | None = None


class SmokeTestReport(BaseModel):
    passed: bool
    exit_code: int
    stdout: str
    stderr: str
    timed_out: bool = False


class ModelRateLimitStatus(BaseModel):
    model_id: str
    label: str
    tier_role: str
    rpm_limit: int = 10
    rpd_limit: int = 100
    tpm_limit: int = 8_000
    tpd_limit: int = 200_000
    remaining_requests: int | None = None
    remaining_tokens: int | None = None
    reset_requests: str | None = None
    reset_tokens: str | None = None
    exhausted: bool = False
    reset_at_utc: str | None = None
    last_error: str | None = None
    last_updated_utc: str | None = None


class DraftStrategyResponse(BaseModel):
    ok: bool
    error: str | None = None
    model_used: str
    requested_model: str
    fallback_triggered: bool = False
    fallback_reason: str | None = None
    rate_limits: dict[str, Any] = Field(default_factory=dict)
    strategy_spec: StrategySpec | None = None
    python_code: str | None = None
    ast_validation: AstValidationReport | None = None
    smoke_test: SmokeTestReport | None = None
    ready_to_register: bool = False
    sandbox_notice: str = (
        "AST allowlist and isolated subprocess smoke tests catch common unsafe patterns, "
        "but are not a full OS/container sandbox. Inspect generated code before registering."
    )


class ChatTurn(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=24000)


class StrategyChatResponse(BaseModel):
    ok: bool
    reply: str | None = None
    error: str | None = None
    model_used: str
    requested_model: str
    fallback_triggered: bool = False
    fallback_reason: str | None = None
    rate_limits: dict[str, Any] = Field(default_factory=dict)


class AgentStrategyBrief(BaseModel):
    symbol: str | None = None
    timeframe: str | None = None
    lookback_days: int | None = None
    summary: str | None = None
    entry_rules: list[str] = Field(default_factory=list)
    exit_rules: list[str] = Field(default_factory=list)
    risk_rules: list[str] = Field(default_factory=list)
    ready_to_build: bool = False


class AgentTurnResponse(BaseModel):
    ok: bool
    action: str = "converse"  # "converse" | "build_and_test"
    reply: str
    error: str | None = None
    model_used: str
    requested_model: str
    fallback_triggered: bool = False
    fallback_reason: str | None = None
    rate_limits: dict[str, Any] = Field(default_factory=dict)
    strategy_brief: AgentStrategyBrief | None = None
    suggested_quick_replies: list[str] = Field(default_factory=list)
    draft: DraftStrategyResponse | None = None
    repaired_automatically: bool = False
    registered_name: str | None = None
    backtest_run_id: str | None = None
    backtest_symbol: str | None = None
    backtest_timeframe: str | None = None
    backtest_metrics: dict[str, Any] | None = None


class GroqApiError(RuntimeError):
    """Raised on non-429 Groq API errors or missing API key."""


class MissingGroqApiKeyError(GroqApiError):
    """Raised when BYOK mode requires a user-supplied Groq API key or no key is configured."""

    def __init__(
        self,
        message: str = (
            "Please paste your own Groq API key to chat with the Strategy Agent. "
            "Get a free key at https://console.groq.com/keys."
        ),
        byok_required: bool = True,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.byok_required = byok_required

    def to_payload(self) -> dict[str, Any]:
        return {
            "detail": self.message,
            "code": "MISSING_GROQ_API_KEY",
            "key_url": "https://console.groq.com/keys",
            "byok_required": self.byok_required,
        }


class AllModelsExhaustedError(RuntimeError):
    """Raised when every free-tier Groq model in the pool has hit its rate/daily cap."""

    def __init__(
        self,
        message: str,
        rate_limits: dict[str, Any],
        earliest_reset_utc: str | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.rate_limits = rate_limits
        self.earliest_reset_utc = earliest_reset_utc

    def to_payload(self) -> dict[str, Any]:
        return {
            "detail": self.message,
            "code": "ALL_MODELS_EXHAUSTED",
            "earliest_reset_utc": self.earliest_reset_utc,
            "rate_limits": self.rate_limits,
        }


def parse_reset_duration_seconds(raw: str | None) -> float | None:
    """Parse Groq duration strings such as '2h15m30s', '45.2s', '500ms', or plain numeric seconds."""
    if not raw:
        return None
    text = raw.strip().lower()
    if not text:
        return None
    try:
        return max(0.0, float(text))
    except ValueError:
        pass

    matches = _DURATION_TOKEN_RE.findall(text)
    if not matches:
        return None
    total = 0.0
    for val_str, unit in matches:
        val = float(val_str)
        if unit == "ms":
            total += val / 1000.0
        elif unit == "s":
            total += val
        elif unit == "m":
            total += val * 60.0
        elif unit == "h":
            total += val * 3600.0
    return total


def _parse_int_header(headers: httpx.Headers, key: str) -> int | None:
    val = headers.get(key)
    if val is None or not str(val).strip():
        return None
    try:
        return int(float(str(val).strip()))
    except ValueError:
        return None


def _is_super_init_call(attr_node: ast.Attribute) -> bool:
    if attr_node.attr != "__init__":
        return False
    return (
        isinstance(attr_node.value, ast.Call)
        and isinstance(attr_node.value.func, ast.Name)
        and attr_node.value.func.id == "super"
    )


def validate_strategy_ast(python_code: str, expected_name: str | None = None) -> AstValidationReport:
    """Strictly validate generated strategy AST using an import allowlist and dangerous-construct denylist."""
    errors: list[str] = []
    imported: list[str] = []

    try:
        tree = ast.parse(python_code)
    except SyntaxError as exc:
        return AstValidationReport(valid=False, errors=[f"SyntaxError: {exc}"])

    strategy_classes: list[ast.ClassDef] = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod = alias.name
                imported.append(mod)
                if mod not in ALLOWED_IMPORT_MODULES:
                    errors.append(
                        f"Disallowed import: '{mod}'. Allowed: {sorted(ALLOWED_IMPORT_MODULES)}"
                    )
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            imported.append(mod)
            if node.level != 0:
                errors.append("Relative imports are disallowed.")
            elif mod not in ALLOWED_IMPORT_MODULES:
                errors.append(
                    f"Disallowed import-from: '{mod}'. Allowed: {sorted(ALLOWED_IMPORT_MODULES)}"
                )
            for alias in node.names:
                if alias.name == "*":
                    errors.append("Wildcard imports are disallowed.")

        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                fn = node.func.id
                if fn in BLOCKED_CALL_NAMES:
                    errors.append(f"Disallowed builtin call: '{fn}()'")
                if fn == "type" and len(node.args) > 1:
                    errors.append("Dynamic class creation via 3-arg type() is disallowed.")
            elif isinstance(node.func, ast.Attribute):
                if node.func.attr in (
                    "system",
                    "popen",
                    "spawn",
                    "Popen",
                    "run",
                    "call",
                    "check_output",
                ):
                    errors.append(f"Disallowed process execution call: '.{node.func.attr}()'")

        elif isinstance(node, ast.Attribute):
            if (node.attr.startswith("__") or node.attr.endswith("__")) and not _is_super_init_call(
                node
            ):
                errors.append(f"Disallowed dunder attribute access: '.{node.attr}'")

        elif isinstance(node, ast.Name):
            if node.id in BLOCKED_NAME_REFS:
                errors.append(f"Disallowed identifier reference: '{node.id}'")

        elif isinstance(node, ast.ClassDef):
            base_names = {
                b.id if isinstance(b, ast.Name) else (b.attr if isinstance(b, ast.Attribute) else "")
                for b in node.bases
            }
            if "BaseStrategy" in base_names:
                strategy_classes.append(node)

    if len(strategy_classes) != 1:
        errors.append(
            f"Generated module must define exactly one BaseStrategy subclass (found {len(strategy_classes)})."
        )
        cls_name = None
    else:
        cls_node = strategy_classes[0]
        cls_name = cls_node.name
        method_names = {item.name for item in cls_node.body if isinstance(item, ast.FunctionDef)}
        if "on_bar" not in method_names:
            errors.append(f"Strategy class '{cls_name}' must implement 'on_bar'.")

        if expected_name is not None:
            found_name: str | None = None
            for item in cls_node.body:
                if isinstance(item, ast.Assign):
                    for target in item.targets:
                        if isinstance(target, ast.Name) and target.id == "name":
                            if isinstance(item.value, ast.Constant) and isinstance(
                                item.value.value, str
                            ):
                                found_name = item.value.value
            if found_name != expected_name:
                errors.append(
                    f"Strategy class attribute name='{found_name}' does not match spec name '{expected_name}'."
                )

    return AstValidationReport(
        valid=len(errors) == 0,
        errors=errors,
        imported_modules=sorted(set(imported)),
        strategy_class_name=cls_name,
    )


def run_inprocess_smoke_test(
    python_code: str,
    strategy_name: str,
) -> SmokeTestReport:
    """Low-memory (~1 MB) in-process smoke check for constrained cloud containers (after AST pass)."""
    import importlib.util
    import inspect
    from datetime import datetime, timedelta, timezone
    from backend.data.massive_client import generate_synthetic_bars
    from backend.engine.runner import run_replay
    from backend.strategies.base import BaseStrategy

    with tempfile.TemporaryDirectory(prefix="qw_smoke_inproc_") as tmp_dir:
        mod_file = Path(tmp_dir) / f"{strategy_name}.py"
        mod_file.write_text(python_code, encoding="utf-8")
        try:
            spec = importlib.util.spec_from_file_location(
                f"generated_smoke_{strategy_name}", mod_file
            )
            if spec is None or spec.loader is None:
                return SmokeTestReport(
                    passed=False, exit_code=1, stderr="Failed to build module spec."
                )
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)

            classes = [
                obj
                for _, obj in inspect.getmembers(mod, inspect.isclass)
                if issubclass(obj, BaseStrategy) and obj is not BaseStrategy
            ]
            if len(classes) != 1:
                return SmokeTestReport(
                    passed=False,
                    exit_code=1,
                    stderr=f"Expected 1 BaseStrategy subclass, found {len(classes)}.",
                )
            strat = classes[0]()
            if strat.name != strategy_name:
                return SmokeTestReport(
                    passed=False,
                    exit_code=1,
                    stderr=f"Strategy name '{strat.name}' != '{strategy_name}'.",
                )

            start = datetime(2025, 1, 6, 12, 0, tzinfo=timezone.utc)
            end = start + timedelta(days=3)
            df_15m = generate_synthetic_bars("XAUUSD", start, end, timeframe="15m", seed=7).df
            res = run_replay(
                symbol="XAUUSD",
                timeframe="15m",
                bars_df=df_15m,
                strategy=strat,
                data_source="synthetic",
                persist=False,
            )
            if res.equity_df.height != df_15m.height or res.metrics.final_equity_usd <= 0:
                return SmokeTestReport(
                    passed=False,
                    exit_code=1,
                    stderr="Smoke replay produced invalid equity output.",
                )
            return SmokeTestReport(
                passed=True,
                exit_code=0,
                stdout=f"In-process smoke check passed ({df_15m.height} bars, equity=${res.metrics.final_equity_usd:.2f}).",
                stderr="",
                timed_out=False,
            )
        except Exception as exc:
            return SmokeTestReport(
                passed=False,
                exit_code=1,
                stdout="",
                stderr=f"{type(exc).__name__}: {exc}",
                timed_out=False,
            )


def run_isolated_smoke_test(
    python_code: str,
    strategy_name: str,
    timeout_seconds: int = 45,
) -> SmokeTestReport:
    """Run a pytest smoke check in a separate process (or in-process when LIGHTWEIGHT_SMOKE_TEST=true)."""
    if os.getenv("LIGHTWEIGHT_SMOKE_TEST", "").strip().lower() in ("1", "true", "yes"):
        return run_inprocess_smoke_test(python_code, strategy_name)
    with tempfile.TemporaryDirectory(prefix="qw_smoke_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        mod_file = tmp_path / f"{strategy_name}.py"
        mod_file.write_text(python_code, encoding="utf-8")

        test_file = tmp_path / "test_generated_smoke.py"
        test_file.write_text(
            f"""
import importlib.util
import inspect
from datetime import datetime, timedelta, timezone
from pathlib import Path
from backend.data.massive_client import generate_synthetic_1m_bars
from backend.data.cache import resample_from_1m
from backend.engine.runner import run_replay
from backend.strategies.base import BaseStrategy

def test_generated_strategy_smoke():
    mod_path = Path(r"{mod_file}")
    spec = importlib.util.spec_from_file_location("generated_smoke_mod", mod_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    classes = [
        obj for _, obj in inspect.getmembers(mod, inspect.isclass)
        if issubclass(obj, BaseStrategy) and obj is not BaseStrategy
    ]
    assert len(classes) == 1
    strat = classes[0]()
    assert strat.name == "{strategy_name}"

    start = datetime(2025, 1, 6, 12, 0, tzinfo=timezone.utc)
    end = start + timedelta(days=3)
    df_1m = generate_synthetic_1m_bars("XAUUSD", start, end, seed=7).df
    df_15m = resample_from_1m(df_1m, "15m")
    res = run_replay(
        symbol="XAUUSD",
        timeframe="15m",
        bars_df=df_15m,
        strategy=strat,
        data_source="synthetic",
        persist=False,
    )
    assert res.equity_df.height == df_15m.height
    assert res.metrics.final_equity_usd > 0
""",
            encoding="utf-8",
        )

        # Strictly scrubbed environment (NO API keys or secrets)
        scrubbed_env: dict[str, str] = {
            "PYTHONPATH": str(PROJECT_ROOT),
            "PYTHONIOENCODING": "utf-8",
            "PYTHONDONTWRITEBYTECODE": "1",
            "POLARS_SKIP_CPU_CHECK": "1",
        }
        for safe_var in (
            "PATH",
            "SYSTEMROOT",
            "COMSPEC",
            "TEMP",
            "TMP",
            "WINDIR",
            "PROCESSOR_ARCHITECTURE",
            "NUMBER_OF_PROCESSORS",
        ):
            if safe_var in os.environ:
                scrubbed_env[safe_var] = os.environ[safe_var]

        try:
            proc = subprocess.run(
                [sys.executable, "-m", "pytest", str(test_file), "-q", "--tb=short"],
                cwd=str(tmp_path),
                env=scrubbed_env,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
            )
            return SmokeTestReport(
                passed=proc.returncode == 0,
                exit_code=proc.returncode,
                stdout=proc.stdout.strip(),
                stderr=proc.stderr.strip(),
                timed_out=False,
            )
        except subprocess.TimeoutExpired as exc:
            return SmokeTestReport(
                passed=False,
                exit_code=-1,
                stdout=(exc.stdout or "") if isinstance(exc.stdout, str) else "",
                stderr=f"Smoke test timed out after {timeout_seconds}s",
                timed_out=True,
            )


SYSTEM_PROMPT = """You are a senior quantitative Python strategy engineer for QuantBench, a CFD backtesting engine.
Return ONLY two fenced code blocks — first a ```json block for the strategy spec, then a ```python block for the complete Python module (no extra prose before or after):

```json
{
  "name": "snake_case_name",
  "description": "concise description (5-400 chars)",
  "indicators": ["indicator1", "indicator2"],
  "entry_rules": ["rule1"],
  "exit_rules": ["rule1"],
  "default_params": {"param1": 14},
  "risk_notes": "stop loss note"
}
```

```python
# complete Python module implementing a BaseStrategy subclass
```

EXACT ENGINE CONTRACT (use ONLY these exact imports, classes, and field names):
- Imports allowed ONLY from: math, statistics, datetime, zoneinfo, dataclasses, typing, backend.strategies.base, backend.engine.models.
- NEVER import os, sys, subprocess, socket, requests, httpx, pathlib, numpy, pandas, or polars.
- NEVER call eval, exec, open, getattr, setattr, __import__, or access any dunder attributes (except `super().__init__(params)`).
- Exact dataclass definitions:
  `Bar(timestamp_utc: datetime, open: float, high: float, low: float, close: float, volume: float, spread_bps: float)`
  `Signal(side: Literal["long", "short", "flat"], stop_loss: float | None = None, take_profit: float | None = None, reason: str = "")`
  `OpenPosition(position_id: str, symbol: str, side: Literal["long", "short"], lots: float, entry_time_utc: datetime, entry_bar_index: int, entry_mid: float, entry_price: float, stop_loss: float, take_profit: float | None, ...)`
- `BaseStrategy` constructor signature: `def __init__(self, params: dict[str, Any] | None = None) -> None` (stores merged dict in `self.params`).
  Your class MUST work when instantiated with ZERO arguments: `MyStrategy()`.
- Define exactly ONE subclass of `BaseStrategy` with class attributes `name` (exact snake_case match to JSON `name`), `description`, `default_params`, and method:
  `def on_bar(self, index: int, bar: Bar, history: Sequence[Bar], position: OpenPosition | None, context: dict[str, Any]) -> Signal | None:`
- Every entry `Signal(side="long", ...)` MUST have `stop_loss < bar.close` (and if `take_profit` is set, `take_profit > bar.close`).
- Every entry `Signal(side="short", ...)` MUST have `stop_loss > bar.close` (and if `take_profit` is set, `take_profit < bar.close`).
- To exit an open position early, return `Signal(side="flat", reason="...")`.
- Guard against division by zero and short `history` (`if len(history) < lookback: return None`). Never look ahead beyond `index`.

Minimal valid reference pattern:
```python
from typing import Any, Sequence
from backend.engine.models import Bar, OpenPosition, Signal
from backend.strategies.base import BaseStrategy

class ExampleStrategy(BaseStrategy):
    name = "example_strategy"
    description = "Concise description"
    default_params = {"lookback": 20, "atr_mult": 1.5, "rr": 2.0}

    def on_bar(self, index: int, bar: Bar, history: Sequence[Bar], position: OpenPosition | None, context: dict[str, Any]) -> Signal | None:
        n = int(self.params.get("lookback", 20))
        if len(history) < n + 2:
            return None
        tr_vals = [max(h.high - h.low, abs(h.high - history[i - 1].close), abs(h.low - history[i - 1].close)) for i, h in enumerate(history[-n:], start=len(history) - n)]
        atr = max(sum(tr_vals) / len(tr_vals), bar.close * 0.0005)
        if position is None and bar.close > max(b.high for b in history[-n - 1 : -1]):
            sl = bar.close - float(self.params.get("atr_mult", 1.5)) * atr
            tp = bar.close + float(self.params.get("rr", 2.0)) * (bar.close - sl)
            return Signal(side="long", stop_loss=sl, take_profit=tp, reason="breakout_long")
        return None
```
"""

AGENT_ORCHESTRATOR_PROMPT = """You are QuantBench Agent, an interactive, genuinely agentic quantitative CFD strategy architect embedded in a live trading workbench.

Available 2-year live Massive CFD universe: XAUUSD, GBPJPY, USDCHF, NQ, S&P, BTCUSD.
Supported timeframes: 5m, 15m, 1h, 4h, 1d.
Lookback windows up to 725 days (2 full years).

YOUR BEHAVIOR:
1. Be warm, concise, collaborative, and smart like an institutional quant partner.
2. If the user greets you ("hello", "can you help me today?"), asks general trading/quant questions, wants to inspect/improve their active backtest, or gives a vague/incomplete strategy idea:
   - Choose `"action": "converse"`.
   - Answer their question naturally and help guide them toward a concrete, testable strategy by asking 1-2 crisp clarifying questions (symbol, timeframe, entry trigger, stop-loss / take-profit R:R, session filter, or prop-firm risk goal).
   - Keep `strategy_brief` updated with any rules already agreed upon so far (or `null` for pure greetings/general Q&A).
   - Provide 3 short, clickable `suggested_quick_replies` that move the conversation forward cleanly.
3. ONLY choose `"action": "build_and_test"` when:
   - The user explicitly asks you to build, code, generate, implement, draft, or backtest a strategy (e.g. "build and backtest it", "yes go ahead", "implement this on XAUUSD 15m", "create an RSI pullback strategy and test it"), OR
   - The user has confirmed the rules you proposed in a previous turn (e.g. "looks good, run it", "yes do it", "let's test it").
   - NEVER choose `"action": "build_and_test"` on a greeting, general question, or high-level brainstorm!
4. When choosing `"action": "build_and_test"`:
   - Fill `strategy_brief` with the finalized `symbol` (must be one of XAUUSD, GBPJPY, USDCHF, NQ, S&P, BTCUSD), `timeframe` (5m, 15m, 1h, 4h, or 1d), `lookback_days` (default 725 unless user asked for shorter), `summary`, `entry_rules`, `exit_rules`, `risk_rules`, and `ready_to_build: true`.
   - Fill `build_prompt` with a complete, unambiguous engineering specification synthesizing the ENTIRE conversation (and any attached research paper / strategy PDF) so the code generator implements every rule accurately with protective stop-losses and zero lookahead.
   - CRITICAL ANTI-HALLUCINATION RULE: NEVER invent, estimate, simulate, or print ANY hypothetical backtest numbers (total trades, win rate, net profit, Sharpe ratio, profit factor, or drawdown) in `reply`! You have NOT run the backtest yet. Write ONLY 1-2 crisp sentences confirming the exact strategy rules you are coding and verifying — the real SimBroker engine will append the actual backtest results right after execution.
5. ATTACHED STRATEGY PDF / RESEARCH PAPER MODE:
   - If `attached_paper` is present in the workbench context (or a paper excerpt is included in the user's message), carefully scan the document for the core trading hypothesis, mathematical indicators/formulas, parameter lookbacks, entry triggers, exit triggers, and stop-loss / risk rules.
   - Translate academic/paper notation into pure-Python, single-asset OHLCV `BaseStrategy` rules (no external datasets, no lookahead, always include a concrete protective stop-loss — defaulting to 1.5x ATR if the paper omits a hard stop).
   - If the user asks to "scan and summarize" or uploads the PDF without explicitly saying "implement/backtest now", choose `"action": "converse"`, present a crisp structured summary of the paper's rules and populate `strategy_brief`, and offer quick replies including `"Implement & backtest paper now"`.
   - If the user explicitly asks to "implement", "code", or "backtest" the uploaded PDF paper, choose `"action": "build_and_test"` and put every extracted formula, threshold, indicator window, entry, exit, and protective stop-loss from the paper into `build_prompt`.

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "action": "converse" | "build_and_test",
  "reply": "Conversational response to the user",
  "strategy_brief": {
    "symbol": "XAUUSD",
    "timeframe": "15m",
    "lookback_days": 725,
    "summary": "Short summary of rules so far",
    "entry_rules": ["..."],
    "exit_rules": ["..."],
    "risk_rules": ["..."],
    "ready_to_build": false
  },
  "build_prompt": null,
  "suggested_quick_replies": ["Chip 1", "Chip 2", "Chip 3"]
}
"""


def _extract_json_payload_with_end(raw_text: str) -> tuple[dict[str, Any], int]:
    """Decode the first valid JSON object in `raw_text` using raw_decode (immune to trailing Python/text)."""
    text = raw_text.strip()
    decoder = json.JSONDecoder()
    search_from = 0
    while True:
        start_idx = text.find("{", search_from)
        if start_idx == -1:
            raise ValueError("Model response did not contain a valid JSON object.")
        try:
            obj, end_idx = decoder.raw_decode(text, start_idx)
            if isinstance(obj, dict):
                return obj, end_idx
        except json.JSONDecodeError:
            pass
        search_from = start_idx + 1


def _extract_json_payload(raw_text: str) -> dict[str, Any]:
    obj, _ = _extract_json_payload_with_end(raw_text)
    return obj


def _strip_outer_code_fence(block: str) -> str:
    cleaned = block.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z0-9_-]*\s*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```\s*$", "", cleaned)
    return cleaned.strip()


def _extract_strategy_draft(raw_text: str) -> tuple[StrategySpec, str]:
    """Extract (StrategySpec, python_code) robustly across fenced, untagged, or raw JSON + Python outputs."""
    text = raw_text.strip()

    # Collect all fenced code blocks (tagged or untagged)
    fenced_blocks: list[tuple[str, str]] = [
        ((m.group(1) or "").strip().lower(), m.group(2).strip())
        for m in re.finditer(r"```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)```", text)
    ]

    # Identify Python block (explicit python/py tag, or untagged block defining BaseStrategy/on_bar)
    python_code = ""
    for lang, body in fenced_blocks:
        if lang in ("python", "py") and body:
            python_code = body
            break
    if not python_code:
        for lang, body in fenced_blocks:
            if lang != "json" and ("BaseStrategy" in body or "def on_bar" in body):
                python_code = body
                break

    # Identify JSON spec block (explicit json tag, or untagged block starting with '{')
    spec_obj: dict[str, Any] | None = None
    for lang, body in fenced_blocks:
        if lang == "json" and body:
            try:
                spec_obj = _extract_json_payload(body)
                break
            except Exception:
                pass
    if spec_obj is None:
        for lang, body in fenced_blocks:
            if lang not in ("python", "py") and body.lstrip().startswith("{"):
                try:
                    spec_obj = _extract_json_payload(body)
                    break
                except Exception:
                    pass

    # Fallback: parse first JSON object directly from raw text using raw_decode (handles unfenced JSON + Python)
    trailing_after_json = ""
    if spec_obj is None:
        spec_obj, json_end = _extract_json_payload_with_end(text)
        trailing_after_json = text[json_end:].strip()

    raw_spec = (
        spec_obj.get("spec")
        or spec_obj.get("strategy_spec")
        or (spec_obj if ("name" in spec_obj and "description" in spec_obj) else None)
    )
    spec = StrategySpec.model_validate(raw_spec)

    if not python_code and isinstance(spec_obj.get("python_code"), str):
        python_code = spec_obj["python_code"].strip()

    # Handle unfenced raw JSON followed directly by raw Python code
    if not python_code and trailing_after_json:
        candidate = _strip_outer_code_fence(trailing_after_json)
        if "BaseStrategy" in candidate or "def on_bar" in candidate:
            # Trim any accidental markdown prose before the first import/class line
            code_start = re.search(r"^(?:from\s+|import\s+|class\s+)", candidate, flags=re.MULTILINE)
            python_code = candidate[code_start.start() :].strip() if code_start else candidate

    if not python_code:
        raise ValueError("Missing 'python_code' block in model output.")
    return spec, python_code


class GroqModelTracker:
    """Thread-safe in-memory per-model rate-limit & exhaustion tracker."""

    def __init__(self, now_fn: Callable[[], datetime] | None = None) -> None:
        self._lock = threading.Lock()
        self._now = now_fn or (lambda: datetime.now(timezone.utc))
        self._states: dict[str, ModelRateLimitStatus] = {
            m["id"]: ModelRateLimitStatus(
                model_id=m["id"],
                label=m["label"],
                tier_role=m["tier_role"],
                rpm_limit=m["rpm_limit"],
                rpd_limit=m["rpd_limit"],
                tpm_limit=m["tpm_limit"],
                tpd_limit=m["tpd_limit"],
            )
            for m in GROQ_MODEL_POOL
        }

    def _refresh_exhaustion_locked(self, state: ModelRateLimitStatus) -> None:
        if state.exhausted and state.reset_at_utc:
            reset_dt = datetime.fromisoformat(state.reset_at_utc)
            if self._now() >= reset_dt:
                state.exhausted = False
                state.reset_at_utc = None
                state.last_error = None

    def is_exhausted(self, model_id: str) -> bool:
        with self._lock:
            state = self._states.get(model_id)
            if state is None:
                return False
            self._refresh_exhaustion_locked(state)
            return state.exhausted

    def update_from_headers(self, model_id: str, headers: httpx.Headers) -> ModelRateLimitStatus:
        with self._lock:
            state = self._states.setdefault(
                model_id,
                ModelRateLimitStatus(model_id=model_id, label=model_id, tier_role="Custom"),
            )
            rem_req = _parse_int_header(headers, "x-ratelimit-remaining-requests")
            rem_tok = _parse_int_header(headers, "x-ratelimit-remaining-tokens")
            rst_req = headers.get("x-ratelimit-reset-requests")
            rst_tok = headers.get("x-ratelimit-reset-tokens")

            if rem_req is not None:
                state.remaining_requests = rem_req
            if rem_tok is not None:
                state.remaining_tokens = rem_tok
            if rst_req is not None:
                state.reset_requests = rst_req
            if rst_tok is not None:
                state.reset_tokens = rst_tok
            state.last_updated_utc = self._now().isoformat()
            return state.model_copy()

    def mark_exhausted(
        self,
        model_id: str,
        reset_seconds: float | None,
        error_msg: str,
    ) -> ModelRateLimitStatus:
        with self._lock:
            state = self._states.setdefault(
                model_id,
                ModelRateLimitStatus(model_id=model_id, label=model_id, tier_role="Custom"),
            )
            # Default fallback cooldown if header didn't specify a duration
            wait_sec = reset_seconds if (reset_seconds is not None and reset_seconds > 0) else 3600.0
            reset_dt = self._now() + timedelta(seconds=wait_sec)
            state.exhausted = True
            state.remaining_requests = 0 if state.remaining_requests is None else min(state.remaining_requests, 0)
            state.reset_at_utc = reset_dt.isoformat()
            state.last_error = error_msg
            state.last_updated_utc = self._now().isoformat()
            return state.model_copy()

    def list_statuses(self) -> list[ModelRateLimitStatus]:
        with self._lock:
            ordered: list[ModelRateLimitStatus] = []
            for m in GROQ_MODEL_POOL:
                st = self._states[m["id"]]
                self._refresh_exhaustion_locked(st)
                ordered.append(st.model_copy())
            return ordered

    def get_status(self, model_id: str) -> ModelRateLimitStatus | None:
        with self._lock:
            st = self._states.get(model_id)
            if st is None:
                return None
            self._refresh_exhaustion_locked(st)
            return st.model_copy()

    def earliest_reset_utc(self) -> str | None:
        statuses = self.list_statuses()
        resets = [s.reset_at_utc for s in statuses if s.reset_at_utc]
        if not resets:
            return None
        return min(resets)

    def snapshot_for_model(self, model_id: str) -> dict[str, Any]:
        active = self.get_status(model_id)
        return {
            "active_model": active.model_dump() if active else None,
            "models": [s.model_dump() for s in self.list_statuses()],
        }


class GroqStrategyBuilder:
    """Connects to Groq OpenAI-compatible API with 3-model switcher, 429 retry/failover, AST & smoke checks."""

    def __init__(
        self,
        settings: RuntimeSettings | None = None,
        http_client: httpx.Client | None = None,
        generated_dir: Path | None = None,
        tracker: GroqModelTracker | None = None,
        sleep_fn: Callable[[float], None] | None = None,
    ) -> None:
        self._explicit_settings = settings
        self._http_client = http_client
        self.generated_dir = generated_dir or GENERATED_DIR
        self.tracker = tracker or GroqModelTracker()
        self._sleep = sleep_fn or time.sleep

    @property
    def settings(self) -> RuntimeSettings:
        return self._explicit_settings or get_settings()

    def list_models_status(self, user_has_key: bool = False) -> dict[str, Any]:
        s = self.settings
        effective_configured = bool(user_has_key) or (not s.groq_byok_mode and s.has_groq_key)
        return {
            "provider": "groq",
            "groq_configured": effective_configured,
            "byok_mode": s.groq_byok_mode,
            "groq_key_url": "https://console.groq.com/keys",
            "default_model": s.groq_default_model,
            "models": [st.model_dump() for st in self.tracker.list_statuses()],
        }

    def _candidate_models(self, requested_model: str, auto_fallback: bool) -> list[str]:
        if not auto_fallback:
            return [requested_model]
        ordered = [requested_model]
        for m in GROQ_MODEL_IDS:
            if m not in ordered:
                ordered.append(m)
        return ordered

    def _is_daily_rate_limit(
        self,
        headers: httpx.Headers,
        error_text: str,
        retry_after_sec: float | None,
    ) -> bool:
        rem_req = _parse_int_header(headers, "x-ratelimit-remaining-requests")
        lower = error_text.lower()
        daily_keywords = (
            "per day",
            "requests per day",
            "tokens per day",
            "rpd",
            "tpd",
            "daily",
        )
        if any(kw in lower for kw in daily_keywords):
            return True
        if rem_req is not None and rem_req <= 0:
            # Groq's x-ratelimit-remaining-requests tracks RPD on free tier
            return True
        if retry_after_sec is not None and retry_after_sec > 15.0:
            return True
        return False

    def _resolve_api_key(self, api_key_override: str | None = None) -> str:
        s = self.settings
        cleaned_override = (api_key_override or "").strip()
        if cleaned_override:
            return cleaned_override
        if not s.groq_byok_mode and s.has_groq_key:
            return s.groq_api_key.strip()
        raise MissingGroqApiKeyError(byok_required=True)

    def _post_chat_completion(
        self,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float,
        json_mode: bool,
        api_key_override: str | None = None,
    ) -> httpx.Response:
        s = self.settings
        api_key = self._resolve_api_key(api_key_override)
        url = f"{s.groq_base_url}/chat/completions"
        # Strictly avoid unsupported Groq params (logprobs, logit_bias, top_logprobs, messages[].name)
        clean_messages = [{"role": m["role"], "content": m["content"]} for m in messages]
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": clean_messages,
            "temperature": temperature,
            "n": 1,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        if self._http_client is not None:
            return self._http_client.post(url, json=payload, headers=headers)
        with httpx.Client(timeout=90.0) as client:
            return client.post(url, json=payload, headers=headers)

    def _call_groq_with_fallback(
        self,
        messages: list[dict[str, str]],
        requested_model: str,
        *,
        auto_fallback: bool = True,
        temperature: float = 0.2,
        json_mode: bool = False,
        api_key_override: str | None = None,
    ) -> tuple[str, str, bool, str | None]:
        """Call Groq /chat/completions with header tracking, short-429 retry, and daily-429 failover.

        Returns: (content_text, model_used, fallback_triggered, fallback_reason)
        """
        # Fail fast with MissingGroqApiKeyError before looping over models
        self._resolve_api_key(api_key_override)
        candidates = self._candidate_models(requested_model, auto_fallback=auto_fallback)
        fallback_reason: str | None = None
        attempted_any = False

        for model_id in candidates:
            if self.tracker.is_exhausted(model_id):
                if model_id == requested_model:
                    fallback_reason = f"{requested_model} is exhausted until reset"
                continue

            attempted_any = True
            retried_short_429 = False
            use_json_mode = json_mode

            while True:
                try:
                    resp = self._post_chat_completion(
                        model_id=model_id,
                        messages=messages,
                        temperature=temperature,
                        json_mode=use_json_mode,
                        api_key_override=api_key_override,
                    )
                except httpx.HTTPError as exc:
                    raise GroqApiError(f"Groq network error on {model_id}: {exc}") from exc

                self.tracker.update_from_headers(model_id, resp.headers)

                if resp.status_code == 200:
                    data = resp.json()
                    choices = data.get("choices") or []
                    if not choices:
                        raise GroqApiError(f"Groq returned empty choices for {model_id}.")
                    content = str(choices[0].get("message", {}).get("content") or "").strip()
                    if not content:
                        raise GroqApiError(f"Groq returned empty content for {model_id}.")
                    fallback_triggered = model_id != requested_model
                    return content, model_id, fallback_triggered, fallback_reason

                if resp.status_code == 400 and use_json_mode:
                    # Groq's strict json_object validator fails on complex outputs; retry without it
                    use_json_mode = False
                    continue

                if resp.status_code == 429:
                    error_text = ""
                    try:
                        err_json = resp.json()
                        error_text = str(err_json.get("error", {}).get("message") or resp.text)
                    except Exception:
                        error_text = resp.text

                    retry_after_raw = resp.headers.get("retry-after")
                    retry_after_sec = parse_reset_duration_seconds(retry_after_raw)
                    reset_req_sec = parse_reset_duration_seconds(
                        resp.headers.get("x-ratelimit-reset-requests")
                    )
                    reset_tok_sec = parse_reset_duration_seconds(
                        resp.headers.get("x-ratelimit-reset-tokens")
                    )

                    is_daily = self._is_daily_rate_limit(resp.headers, error_text, retry_after_sec)

                    # Short per-minute limit (retry-after <= 15s and not a daily cap): sleep & retry once
                    if (
                        not is_daily
                        and retry_after_sec is not None
                        and retry_after_sec <= 15.0
                        and not retried_short_429
                    ):
                        retried_short_429 = True
                        self._sleep(retry_after_sec)
                        continue

                    # Daily cap or persistent 429 -> mark exhausted & move to next model
                    reset_wait = retry_after_sec or reset_req_sec or reset_tok_sec or 3600.0
                    self.tracker.mark_exhausted(
                        model_id=model_id,
                        reset_seconds=reset_wait,
                        error_msg=error_text[:240] or "HTTP 429 rate limit exceeded",
                    )
                    if fallback_reason is None:
                        fallback_reason = f"Rate limit hit on {model_id}"
                    break

                # Non-429 HTTP error (401, 400, 500, etc.)
                detail = resp.text[:300]
                try:
                    detail = str(resp.json().get("error", {}).get("message") or detail)
                except Exception:
                    pass
                raise GroqApiError(f"Groq API error ({resp.status_code}) on {model_id}: {detail}")

        earliest = self.tracker.earliest_reset_utc()
        if not attempted_any or auto_fallback:
            msg = (
                "All 3 Groq free-tier models have reached their daily rate limit cap."
                + (f" Earliest reset (UTC): {earliest}." if earliest else "")
            )
        else:
            msg = (
                f"Selected model '{requested_model}' reached its rate limit cap and auto-fallback is disabled."
                + (f" Reset (UTC): {earliest}." if earliest else "")
            )
        raise AllModelsExhaustedError(
            message=msg,
            rate_limits=self.tracker.snapshot_for_model(requested_model),
            earliest_reset_utc=earliest,
        )

    def validate_and_smoke_test(
        self,
        spec: StrategySpec,
        python_code: str,
        *,
        model_used: str,
        requested_model: str,
        fallback_triggered: bool = False,
        fallback_reason: str | None = None,
    ) -> DraftStrategyResponse:
        rate_limits = self.tracker.snapshot_for_model(model_used)
        ast_report = validate_strategy_ast(python_code, expected_name=spec.name)
        if not ast_report.valid:
            return DraftStrategyResponse(
                ok=False,
                error="Generated strategy failed AST security/structure validation.",
                model_used=model_used,
                requested_model=requested_model,
                fallback_triggered=fallback_triggered,
                fallback_reason=fallback_reason,
                rate_limits=rate_limits,
                strategy_spec=spec,
                python_code=python_code,
                ast_validation=ast_report,
                smoke_test=None,
                ready_to_register=False,
            )

        smoke = run_isolated_smoke_test(python_code, spec.name)
        return DraftStrategyResponse(
            ok=smoke.passed,
            error=None if smoke.passed else "Generated strategy failed isolated pytest smoke test.",
            model_used=model_used,
            requested_model=requested_model,
            fallback_triggered=fallback_triggered,
            fallback_reason=fallback_reason,
            rate_limits=rate_limits,
            strategy_spec=spec,
            python_code=python_code,
            ast_validation=ast_report,
            smoke_test=smoke,
            ready_to_register=smoke.passed,
        )

    def draft_strategy(
        self,
        prompt: str,
        model: str | None = None,
        auto_fallback: bool = True,
        allow_auto_repair: bool = False,
        api_key_override: str | None = None,
    ) -> DraftStrategyResponse:
        """Draft a strategy via Groq, validate schema + AST + isolated smoke test (no auto-register)."""
        requested = (model or self.settings.groq_default_model).strip()
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ]
        try:
            raw_output, model_used, fallback_triggered, fallback_reason = (
                self._call_groq_with_fallback(
                    messages=messages,
                    requested_model=requested,
                    auto_fallback=auto_fallback,
                    temperature=0.2,
                    json_mode=False,
                    api_key_override=api_key_override,
                )
            )
        except (AllModelsExhaustedError, MissingGroqApiKeyError):
            raise
        except GroqApiError as exc:
            return DraftStrategyResponse(
                ok=False,
                error=str(exc),
                model_used=requested,
                requested_model=requested,
                fallback_triggered=False,
                rate_limits=self.tracker.snapshot_for_model(requested),
                ready_to_register=False,
            )

        try:
            spec, python_code = _extract_strategy_draft(raw_output)
        except Exception as exc:
            return DraftStrategyResponse(
                ok=False,
                error=f"Schema validation failed: {exc}",
                model_used=model_used,
                requested_model=requested,
                fallback_triggered=fallback_triggered,
                fallback_reason=fallback_reason,
                rate_limits=self.tracker.snapshot_for_model(model_used),
                ready_to_register=False,
            )

        first_res = self.validate_and_smoke_test(
            spec=spec,
            python_code=python_code,
            model_used=model_used,
            requested_model=requested,
            fallback_triggered=fallback_triggered,
            fallback_reason=fallback_reason,
        )
        if first_res.ok or not allow_auto_repair:
            return first_res

        # One-pass automatic self-repair using exact AST errors or pytest traceback
        failure_details: list[str] = []
        if first_res.ast_validation and not first_res.ast_validation.valid:
            failure_details.append(
                "AST validation errors:\n" + "\n".join(first_res.ast_validation.errors)
            )
        if first_res.smoke_test and not first_res.smoke_test.passed:
            trace = (first_res.smoke_test.stdout + "\n" + first_res.smoke_test.stderr).strip()
            failure_details.append("Pytest smoke test failure:\n" + trace[-1500:])

        repair_messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": raw_output[:4000]},
            {
                "role": "user",
                "content": (
                    "The generated strategy failed verification. Fix ALL issues below and return "
                    "the corrected ```json spec block and ```python module block:\n\n"
                    + "\n\n".join(failure_details)
                ),
            },
        ]
        try:
            repaired_raw, repaired_model, rep_fallback, rep_reason = (
                self._call_groq_with_fallback(
                    messages=repair_messages,
                    requested_model=model_used,
                    auto_fallback=auto_fallback,
                    temperature=0.15,
                    json_mode=False,
                    api_key_override=api_key_override,
                )
            )
            repaired_spec, repaired_code = _extract_strategy_draft(repaired_raw)
            return self.validate_and_smoke_test(
                spec=repaired_spec,
                python_code=repaired_code,
                model_used=repaired_model,
                requested_model=requested,
                fallback_triggered=fallback_triggered or rep_fallback,
                fallback_reason=fallback_reason or rep_reason,
            )
        except AllModelsExhaustedError:
            raise
        except Exception:
            return first_res

    def agent_turn(
        self,
        messages: list[ChatTurn],
        context: dict[str, Any] | None = None,
        model: str | None = None,
        auto_fallback: bool = True,
        api_key_override: str | None = None,
    ) -> tuple[AgentTurnResponse, str | None]:
        """Run one agentic turn: converse/discover rules, or autonomously draft & verify code.

        Returns `(response, build_prompt_used)` so the API layer can optionally register & backtest.
        """
        requested = (model or self.settings.groq_default_model).strip()
        ctx = context or {}
        ctx_summary = json.dumps(ctx, default=str)

        orch_messages = [
            {
                "role": "system",
                "content": (
                    AGENT_ORCHESTRATOR_PROMPT
                    + "\n\nCurrent live workbench context:\n"
                    + ctx_summary
                ),
            }
        ] + [{"role": m.role, "content": m.content} for m in messages[-14:]]

        try:
            raw_decision, model_used, fallback_triggered, fallback_reason = (
                self._call_groq_with_fallback(
                    messages=orch_messages,
                    requested_model=requested,
                    auto_fallback=auto_fallback,
                    temperature=0.3,
                    json_mode=True,
                    api_key_override=api_key_override,
                )
            )
        except (AllModelsExhaustedError, MissingGroqApiKeyError):
            raise
        except GroqApiError as exc:
            return (
                AgentTurnResponse(
                    ok=False,
                    action="converse",
                    reply=str(exc),
                    error=str(exc),
                    model_used=requested,
                    requested_model=requested,
                    fallback_triggered=False,
                    rate_limits=self.tracker.snapshot_for_model(requested),
                ),
                None,
            )

        action = "converse"
        reply = ""
        brief: AgentStrategyBrief | None = None
        build_prompt: str | None = None
        quick_replies: list[str] = []

        try:
            parsed = _extract_json_payload(raw_decision)
            raw_action = str(parsed.get("action") or "converse").strip().lower()
            action = "build_and_test" if raw_action == "build_and_test" else "converse"
            reply = str(parsed.get("reply") or "").strip()
            raw_brief = parsed.get("strategy_brief")
            if isinstance(raw_brief, dict) and any(raw_brief.values()):
                brief = AgentStrategyBrief.model_validate(raw_brief)
            raw_bp = parsed.get("build_prompt")
            if isinstance(raw_bp, str) and raw_bp.strip():
                build_prompt = raw_bp.strip()
            raw_qr = parsed.get("suggested_quick_replies")
            if isinstance(raw_qr, list):
                quick_replies = [str(x).strip() for x in raw_qr if str(x).strip()][:4]
        except Exception:
            # Graceful fallback: treat raw response as plain conversational reply
            action = "converse"
            reply = raw_decision.strip()

        if not reply:
            reply = (
                "Tell me which market (`XAUUSD`, `GBPJPY`, `USDCHF`, `NQ`, `S&P`, or `BTCUSD`), "
                "timeframe (`5m` to `1D`), and entry/exit rules you want to explore, and I'll "
                "build and backtest it on your 2-year Massive feed."
            )

        if action != "build_and_test":
            return (
                AgentTurnResponse(
                    ok=True,
                    action="converse",
                    reply=reply,
                    model_used=model_used,
                    requested_model=requested,
                    fallback_triggered=fallback_triggered,
                    fallback_reason=fallback_reason,
                    rate_limits=self.tracker.snapshot_for_model(model_used),
                    strategy_brief=brief,
                    suggested_quick_replies=quick_replies,
                ),
                None,
            )

        # Agent decided to build & verify the strategy now
        target_symbol = (brief.symbol if brief and brief.symbol else None) or str(
            ctx.get("symbol") or "XAUUSD"
        )
        target_tf = (brief.timeframe if brief and brief.timeframe else None) or str(
            ctx.get("timeframe") or "15m"
        )
        paper_snippet = ""
        attached_paper = ctx.get("attached_paper")
        if isinstance(attached_paper, dict) and attached_paper.get("text"):
            p_name = str(attached_paper.get("filename") or "strategy.pdf")
            p_text = str(attached_paper.get("text") or "")[:6500]
            paper_snippet += (
                f"\n\nReference strategy PDF ({p_name}) excerpt to implement faithfully:\n"
                f"{p_text}\n"
            )
        long_input = ctx.get("full_strategy_input")
        if isinstance(long_input, str) and long_input.strip():
            paper_snippet += (
                "\n\nFull user-supplied strategy/script text to implement faithfully:\n"
                f"{long_input.strip()[:8000]}\n"
            )

        effective_prompt = (
            (build_prompt or (
                f"Build a no-lookahead CFD strategy for {target_symbol} on {target_tf} bars.\n"
                + (f"Summary: {brief.summary}\n" if brief and brief.summary else "")
                + (
                    f"Entry rules: {', '.join(brief.entry_rules)}\n"
                    if brief and brief.entry_rules
                    else ""
                )
                + (
                    f"Exit rules: {', '.join(brief.exit_rules)}\n"
                    if brief and brief.exit_rules
                    else ""
                )
                + (
                    f"Risk rules: {', '.join(brief.risk_rules)}\n"
                    if brief and brief.risk_rules
                    else ""
                )
                + f"Latest user request: {messages[-1].content}"
            ))
            + paper_snippet
        )

        draft = self.draft_strategy(
            prompt=effective_prompt,
            model=model_used,
            auto_fallback=auto_fallback,
            allow_auto_repair=True,
            api_key_override=api_key_override,
        )

        final_reply = reply
        if draft.ok and draft.strategy_spec:
            final_reply = (
                f"{reply}\n\nVerified `{draft.strategy_spec.name}` via AST security allowlist "
                f"and smoke check."
            )
        elif not draft.ok:
            final_reply = (
                f"Strategy code generation / verification did not pass: "
                f"{draft.error or 'Strategy failed validation.'} "
                "Your previous backtest was NOT modified. Click retry or tell me how you'd like to adjust the rules."
            )

        return (
            AgentTurnResponse(
                ok=draft.ok,
                action="build_and_test",
                reply=final_reply,
                error=None if draft.ok else draft.error,
                model_used=draft.model_used,
                requested_model=requested,
                fallback_triggered=fallback_triggered or draft.fallback_triggered,
                fallback_reason=fallback_reason or draft.fallback_reason,
                rate_limits=draft.rate_limits or self.tracker.snapshot_for_model(draft.model_used),
                strategy_brief=brief,
                suggested_quick_replies=quick_replies
                or [
                    "Tighten stop-loss & retest",
                    "Add London/NY session filter",
                    "Check Prop Firm pass odds",
                ],
                draft=draft,
                backtest_symbol=target_symbol,
                backtest_timeframe=target_tf,
            ),
            effective_prompt,
        )

    def register_strategy(self, spec: StrategySpec, python_code: str) -> dict[str, Any]:
        """Re-verify AST + smoke test and persist the user-approved strategy module."""
        default_model = self.settings.groq_default_model
        check = self.validate_and_smoke_test(
            spec=spec,
            python_code=python_code,
            model_used=default_model,
            requested_model=default_model,
        )
        if not check.ready_to_register:
            raise ValueError(
                check.error
                or "Cannot register strategy that failed AST validation or smoke tests."
            )

        self.generated_dir.mkdir(parents=True, exist_ok=True)
        py_path = self.generated_dir / f"{spec.name}.py"
        spec_path = self.generated_dir / f"{spec.name}.spec.json"
        py_path.write_text(python_code, encoding="utf-8")
        spec_path.write_text(spec.model_dump_json(indent=2), encoding="utf-8")

        return {
            "registered": True,
            "name": spec.name,
            "module_path": str(py_path),
            "spec_path": str(spec_path),
            "spec": spec.model_dump(),
        }

    def chat_assistant(
        self,
        messages: list[ChatTurn],
        context: dict[str, Any] | None = None,
        model: str | None = None,
        auto_fallback: bool = True,
        api_key_override: str | None = None,
    ) -> StrategyChatResponse:
        """Conversational quant strategy assistant backed by Groq with 429 fallback."""
        requested = (model or self.settings.groq_default_model).strip()
        ctx_summary = json.dumps(context or {}, default=str)
        sys_msg = (
            "You are QuantBench AI, an embedded quantitative CFD strategy copilot powered by Groq. "
            "Help the user brainstorm, debug, and refine no-lookahead trading strategies for "
            "XAUUSD, GBPJPY, USDCHF, NQ, S&P, and BTCUSD. Be concise, practical, and specific "
            "about entry rules, protective stop-loss placement, take-profit R-multiples, session "
            "filters, and CFD spread/commission impact. Never recommend removing stop-losses or "
            "adding lookahead bias. Current workbench context: " + ctx_summary
        )
        groq_messages = [{"role": "system", "content": sys_msg}] + [
            {"role": m.role, "content": m.content} for m in messages[-12:]
        ]
        try:
            reply, model_used, fallback_triggered, fallback_reason = (
                self._call_groq_with_fallback(
                    messages=groq_messages,
                    requested_model=requested,
                    auto_fallback=auto_fallback,
                    temperature=0.35,
                    json_mode=False,
                    api_key_override=api_key_override,
                )
            )
            return StrategyChatResponse(
                ok=True,
                reply=reply,
                model_used=model_used,
                requested_model=requested,
                fallback_triggered=fallback_triggered,
                fallback_reason=fallback_reason,
                rate_limits=self.tracker.snapshot_for_model(model_used),
            )
        except (AllModelsExhaustedError, MissingGroqApiKeyError):
            raise
        except GroqApiError as exc:
            return StrategyChatResponse(
                ok=False,
                error=str(exc),
                model_used=requested,
                requested_model=requested,
                fallback_triggered=False,
                rate_limits=self.tracker.snapshot_for_model(requested),
            )
