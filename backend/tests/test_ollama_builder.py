"""Phase 4 tests: Ollama builder schema validation, AST allowlist security, smoke check, and offline error."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from backend.ai.ollama_builder import (
    ChatTurn,
    OllamaStrategyBuilder,
    StrategySpec,
    validate_strategy_ast,
)
from backend.config import RuntimeSettings

VALID_STRATEGY_CODE = '''
from typing import Any, Sequence
from backend.engine.models import Bar, OpenPosition, Signal
from backend.strategies.base import BaseStrategy


class MomentumBreakoutStrategy(BaseStrategy):
    name = "momentum_breakout"
    description = "Simple N-bar breakout strategy with fixed risk stop."
    default_params = {"lookback": 10, "rr": 2.0}

    def __init__(self, params: dict[str, Any] | None = None) -> None:
        super().__init__(params)

    def on_bar(
        self,
        index: int,
        bar: Bar,
        history: Sequence[Bar],
        position: OpenPosition | None,
        context: dict[str, Any],
    ) -> Signal | None:
        lb = int(self.params["lookback"])
        if index < lb or position is not None:
            return None
        prev_window = history[index - lb : index]
        hi = max(b.high for b in prev_window)
        lo = min(b.low for b in prev_window)
        rng = hi - lo
        if rng <= 0:
            return None
        if bar.close > hi:
            return Signal(
                side="long",
                stop_loss=lo,
                take_profit=bar.close + float(self.params["rr"]) * rng,
                reason="breakout_high",
            )
        return None
'''

VALID_SPEC_DICT = {
    "name": "momentum_breakout",
    "description": "Simple N-bar breakout strategy with fixed risk stop.",
    "indicators": ["Donchian High/Low"],
    "entry_rules": ["Close above 10-bar high"],
    "exit_rules": ["Stop at 10-bar low or 2R target"],
    "default_params": {"lookback": 10, "rr": 2.0},
    "risk_notes": "Protective stop-loss placed at 10-bar low.",
}


def _mock_ollama_client(payload: dict[str, object], status_code: int = 200) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=status_code, json=payload)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_valid_ollama_draft_passes_schema_ast_and_isolated_smoke(tmp_path: Path) -> None:
    content = json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE})
    client = _mock_ollama_client({"message": {"content": content}})

    builder = OllamaStrategyBuilder(
        settings=RuntimeSettings(ollama_host="http://localhost:11434", ollama_model="qwen2.5-coder:7b"),
        http_client=client,
        generated_dir=tmp_path / "generated",
    )
    res = builder.draft_strategy("Build a 10-bar high breakout strategy for gold")
    assert res.ok is True
    assert res.ready_to_register is True
    assert res.spec is not None and res.spec.name == "momentum_breakout"
    assert res.ast_validation is not None and res.ast_validation.valid is True
    assert res.smoke_test is not None and res.smoke_test.passed is True

    # Must NOT auto-register until explicitly approved
    assert not (tmp_path / "generated" / "momentum_breakout.py").exists()

    reg = builder.register_strategy(res.spec, res.python_code or "")
    assert reg["registered"] is True
    assert (tmp_path / "generated" / "momentum_breakout.py").exists()


@pytest.mark.parametrize(
    "label,malicious_code",
    [
        (
            "subprocess_import",
            "import subprocess\nfrom backend.strategies.base import BaseStrategy\n"
            "class Bad(BaseStrategy):\n    name='bad_strat'\n    def on_bar(self,i,b,h,p,c):\n        subprocess.run(['echo','hi'])\n        return None\n",
        ),
        (
            "file_open_write",
            "from backend.strategies.base import BaseStrategy\n"
            "class Bad(BaseStrategy):\n    name='bad_strat'\n    def on_bar(self,i,b,h,p,c):\n        open('pwned.txt','w').write('x')\n        return None\n",
        ),
        (
            "eval_call",
            "from backend.strategies.base import BaseStrategy\n"
            "class Bad(BaseStrategy):\n    name='bad_strat'\n    def on_bar(self,i,b,h,p,c):\n        eval('1+1')\n        return None\n",
        ),
        (
            "network_httpx_import",
            "import httpx\nfrom backend.strategies.base import BaseStrategy\n"
            "class Bad(BaseStrategy):\n    name='bad_strat'\n    def on_bar(self,i,b,h,p,c):\n        return None\n",
        ),
        (
            "dunder_mro_escape",
            "from backend.strategies.base import BaseStrategy\n"
            "class Bad(BaseStrategy):\n    name='bad_strat'\n    def on_bar(self,i,b,h,p,c):\n        _ = ().__class__.__bases__[0].__subclasses__()\n        return None\n",
        ),
    ],
)
def test_malicious_code_rejected_by_ast_allowlist(label: str, malicious_code: str) -> None:
    report = validate_strategy_ast(malicious_code, expected_name="bad_strat")
    assert report.valid is False, f"Expected AST validator to reject {label}"
    assert len(report.errors) >= 1


def test_malicious_ollama_output_blocked_before_smoke_test(tmp_path: Path) -> None:
    bad_spec = {**VALID_SPEC_DICT, "name": "evil_strat"}
    bad_code = (
        "import os\n"
        "from backend.strategies.base import BaseStrategy\n"
        "class Evil(BaseStrategy):\n"
        "    name = 'evil_strat'\n"
        "    def on_bar(self, index, bar, history, position, context):\n"
        "        os.system('whoami')\n"
        "        return None\n"
    )
    content = json.dumps({"spec": bad_spec, "python_code": bad_code})
    client = _mock_ollama_client({"message": {"content": content}})
    builder = OllamaStrategyBuilder(http_client=client, generated_dir=tmp_path / "generated")
    res = builder.draft_strategy("Do something unsafe")
    assert res.ok is False
    assert res.ready_to_register is False
    assert res.ast_validation is not None and res.ast_validation.valid is False
    assert res.smoke_test is None  # Never executed!

    with pytest.raises(ValueError):
        builder.register_strategy(StrategySpec.model_validate(bad_spec), bad_code)


def test_invalid_schema_rejected() -> None:
    # Bad strategy name (uppercase/spaces) and missing entry_rules
    bad_payload = json.dumps(
        {
            "spec": {"name": "Invalid Name!", "description": "bad", "entry_rules": [], "exit_rules": []},
            "python_code": VALID_STRATEGY_CODE,
        }
    )
    client = _mock_ollama_client({"message": {"content": bad_payload}})
    builder = OllamaStrategyBuilder(http_client=client)
    res = builder.draft_strategy("Make a strategy")
    assert res.ok is False
    assert res.error is not None and "Schema validation failed" in res.error


def test_ollama_offline_returns_clear_error() -> None:
    def offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    client = httpx.Client(transport=httpx.MockTransport(offline_handler))
    builder = OllamaStrategyBuilder(
        settings=RuntimeSettings(ollama_host="http://localhost:11434", ollama_model="qwen2.5-coder:7b"),
        http_client=client,
    )
    res = builder.draft_strategy("Build an RSI mean reversion strategy")
    assert res.ok is False
    assert res.ready_to_register is False
    assert res.error is not None and "offline or unreachable" in res.error


def test_ollama_chat_assistant_success() -> None:
    client = _mock_ollama_client({"message": {"content": "Tighten stop to 1.2x ATR on XAUUSD 15m."}})
    builder = OllamaStrategyBuilder(http_client=client)
    res = builder.chat_assistant(
        messages=[ChatTurn(role="user", content="How can I cut drawdown on gold?")],
        context={"symbol": "XAUUSD", "timeframe": "15m", "max_drawdown_pct": 7.5},
        model="llama2:7b-chat",
    )
    assert res.ok is True
    assert res.reply is not None and "ATR" in res.reply
    assert res.model == "llama2:7b-chat"
