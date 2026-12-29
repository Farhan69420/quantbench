"""Local Ollama strategy builder with strict AST allowlist and isolated pytest smoke test."""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import httpx
from pydantic import BaseModel, Field, field_validator

from backend.config import PROJECT_ROOT, RuntimeSettings, get_settings
from backend.strategies.registry import BUILTIN_STRATEGIES, GENERATED_DIR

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


class DraftStrategyResponse(BaseModel):
    ok: bool
    error: str | None = None
    model: str
    ollama_host: str
    spec: StrategySpec | None = None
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
    content: str = Field(..., min_length=1, max_length=4000)


class StrategyChatResponse(BaseModel):
    ok: bool
    reply: str | None = None
    error: str | None = None
    model: str
    ollama_host: str


class OllamaOfflineError(RuntimeError):
    """Raised when the local Ollama server is unreachable or returns an error."""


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
        # 1. Import allowlist
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod = alias.name
                imported.append(mod)
                if mod not in ALLOWED_IMPORT_MODULES:
                    errors.append(f"Disallowed import: '{mod}'. Allowed: {sorted(ALLOWED_IMPORT_MODULES)}")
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

        # 2. Block dangerous calls & 3-arg type()
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                fn = node.func.id
                if fn in BLOCKED_CALL_NAMES:
                    errors.append(f"Disallowed builtin call: '{fn}()'")
                if fn == "type" and len(node.args) > 1:
                    errors.append("Dynamic class creation via 3-arg type() is disallowed.")
            elif isinstance(node.func, ast.Attribute):
                if node.func.attr in ("system", "popen", "spawn", "Popen", "run", "call", "check_output"):
                    errors.append(f"Disallowed process execution call: '.{node.func.attr}()'")

        # 3. Block dunder attribute access (prevents __class__.__mro__.__subclasses__ escapes)
        elif isinstance(node, ast.Attribute):
            if (node.attr.startswith("__") or node.attr.endswith("__")) and not _is_super_init_call(node):
                errors.append(f"Disallowed dunder attribute access: '.{node.attr}'")

        # 4. Block direct references to dangerous module/dunder names
        elif isinstance(node, ast.Name):
            if node.id in BLOCKED_NAME_REFS:
                errors.append(f"Disallowed identifier reference: '{node.id}'")

        # 5. Track BaseStrategy subclasses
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
        method_names = {
            item.name for item in cls_node.body if isinstance(item, ast.FunctionDef)
        }
        if "on_bar" not in method_names:
            errors.append(f"Strategy class '{cls_name}' must implement 'on_bar'.")

        # Check optional expected_name class attribute
        if expected_name is not None:
            found_name: str | None = None
            for item in cls_node.body:
                if isinstance(item, ast.Assign):
                    for target in item.targets:
                        if isinstance(target, ast.Name) and target.id == "name":
                            if isinstance(item.value, ast.Constant) and isinstance(item.value.value, str):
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


def run_isolated_smoke_test(
    python_code: str,
    strategy_name: str,
    timeout_seconds: int = 15,
) -> SmokeTestReport:
    """Run a pytest smoke check in a separate process with timeout and scrubbed env (no secrets)."""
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

        # Build strictly scrubbed environment (NO API keys, tokens, or user secrets)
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


SYSTEM_PROMPT = """You are a quantitative strategy engineer writing Python strategies for a local CFD backtesting engine.
Return ONLY valid JSON matching this exact top-level schema (no markdown fences, no commentary):
{
  "spec": {
    "name": "snake_case_name",
    "description": "concise description",
    "indicators": ["indicator1", "indicator2"],
    "entry_rules": ["rule1"],
    "exit_rules": ["rule1"],
    "default_params": {"param1": 14},
    "risk_notes": "stop loss note"
  },
  "python_code": "complete Python module implementing a BaseStrategy subclass"
}

Hard rules for python_code:
1. Allowed imports ONLY: math, statistics, datetime, zoneinfo, dataclasses, typing, backend.strategies.base, backend.engine.models.
2. NEVER import os, sys, subprocess, socket, requests, httpx, pathlib, or any external library.
3. NEVER call eval, exec, open, getattr, setattr, __import__, or access any dunder attributes.
4. Define exactly ONE subclass of BaseStrategy with class attributes `name` (matching spec.name), `description`, `default_params`, and method:
   `def on_bar(self, index: int, bar: Bar, history: Sequence[Bar], position: OpenPosition | None, context: dict[str, Any]) -> Signal | None:`
5. Every entry Signal MUST include a valid protective `stop_loss` (for long: stop_loss < bar.close; for short: stop_loss > bar.close).
6. Never look ahead; only inspect `bar` and `history` (which ends at `index`).
"""


def _extract_json_payload(raw_text: str) -> dict[str, Any]:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start_idx = text.find("{")
    end_idx = text.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise ValueError("Model response did not contain a JSON object.")
    return json.loads(text[start_idx : end_idx + 1])


class OllamaStrategyBuilder:
    """Connects to local Ollama to draft, AST-validate, smoke-test, and register strategies."""

    def __init__(
        self,
        settings: RuntimeSettings | None = None,
        http_client: httpx.Client | None = None,
        generated_dir: Path | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self._http_client = http_client
        self.generated_dir = generated_dir or GENERATED_DIR

    def _call_ollama(self, prompt: str, model: str) -> str:
        url = f"{self.settings.ollama_host}/api/chat"
        payload = {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.2},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            if self._http_client is not None:
                resp = self._http_client.post(url, json=payload)
            else:
                with httpx.Client(timeout=120.0) as client:
                    resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            content = data.get("message", {}).get("content") or data.get("response")
            if not content:
                raise OllamaOfflineError("Ollama returned an empty response payload.")
            return str(content)
        except httpx.HTTPError as exc:
            raise OllamaOfflineError(
                f"Ollama is offline or unreachable at {self.settings.ollama_host} "
                f"(model={model}): {exc}"
            ) from exc

    def validate_and_smoke_test(
        self,
        spec: StrategySpec,
        python_code: str,
        model: str | None = None,
    ) -> DraftStrategyResponse:
        ast_report = validate_strategy_ast(python_code, expected_name=spec.name)
        if not ast_report.valid:
            return DraftStrategyResponse(
                ok=False,
                error="Generated strategy failed AST security/structure validation.",
                model=model or self.settings.ollama_model,
                ollama_host=self.settings.ollama_host,
                spec=spec,
                python_code=python_code,
                ast_validation=ast_report,
                smoke_test=None,
                ready_to_register=False,
            )

        smoke = run_isolated_smoke_test(python_code, spec.name)
        return DraftStrategyResponse(
            ok=smoke.passed,
            error=None if smoke.passed else "Generated strategy failed isolated pytest smoke test.",
            model=model or self.settings.ollama_model,
            ollama_host=self.settings.ollama_host,
            spec=spec,
            python_code=python_code,
            ast_validation=ast_report,
            smoke_test=smoke,
            ready_to_register=smoke.passed,
        )

    def draft_strategy(self, prompt: str, model: str | None = None) -> DraftStrategyResponse:
        """Draft a strategy via Ollama, validate schema + AST + isolated smoke test (does NOT auto-register)."""
        active_model = (model or self.settings.ollama_model).strip()
        try:
            raw_output = self._call_ollama(prompt, active_model)
        except OllamaOfflineError as exc:
            return DraftStrategyResponse(
                ok=False,
                error=str(exc),
                model=active_model,
                ollama_host=self.settings.ollama_host,
                ready_to_register=False,
            )

        try:
            parsed = _extract_json_payload(raw_output)
            spec = StrategySpec.model_validate(parsed.get("spec"))
            python_code = str(parsed.get("python_code") or "").strip()
            if not python_code:
                raise ValueError("Missing 'python_code' field in Ollama JSON output.")
        except Exception as exc:
            return DraftStrategyResponse(
                ok=False,
                error=f"Schema validation failed: {exc}",
                model=active_model,
                ollama_host=self.settings.ollama_host,
                ready_to_register=False,
            )

        return self.validate_and_smoke_test(spec=spec, python_code=python_code, model=active_model)

    def register_strategy(self, spec: StrategySpec, python_code: str) -> dict[str, Any]:
        """Re-verify AST + smoke test and persist the user-approved strategy module."""
        check = self.validate_and_smoke_test(spec=spec, python_code=python_code)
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
    ) -> StrategyChatResponse:
        """Conversational quant strategy assistant backed by local Ollama."""
        active_model = (model or self.settings.ollama_model).strip()
        ctx_summary = json.dumps(context or {}, default=str)
        sys_msg = (
            "You are QuantBench AI, an embedded local quantitative CFD strategy copilot. "
            "Help the user brainstorm, debug, and refine no-lookahead trading strategies for "
            "XAUUSD, GBPJPY, USDCHF, NQ, S&P, and BTCUSD. Be concise, practical, and specific "
            "about entry rules, protective stop-loss placement, take-profit R-multiples, session "
            "filters, and CFD spread/commission impact. Never recommend removing stop-losses or "
            "adding lookahead bias. Current workbench context: " + ctx_summary
        )
        ollama_messages = [{"role": "system", "content": sys_msg}] + [
            {"role": m.role, "content": m.content} for m in messages[-12:]
        ]
        url = f"{self.settings.ollama_host}/api/chat"
        payload = {
            "model": active_model,
            "stream": False,
            "options": {"temperature": 0.35},
            "messages": ollama_messages,
        }
        try:
            if self._http_client is not None:
                resp = self._http_client.post(url, json=payload)
            else:
                with httpx.Client(timeout=120.0) as client:
                    resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            reply = str(data.get("message", {}).get("content") or data.get("response") or "").strip()
            if not reply:
                return StrategyChatResponse(
                    ok=False,
                    error="Ollama returned an empty chat reply.",
                    model=active_model,
                    ollama_host=self.settings.ollama_host,
                )
            return StrategyChatResponse(
                ok=True,
                reply=reply,
                model=active_model,
                ollama_host=self.settings.ollama_host,
            )
        except httpx.HTTPError as exc:
            return StrategyChatResponse(
                ok=False,
                error=(
                    f"Ollama is offline or model '{active_model}' is unavailable at "
                    f"{self.settings.ollama_host}: {exc}"
                ),
                model=active_model,
                ollama_host=self.settings.ollama_host,
            )
