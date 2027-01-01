"""Tests for Groq AI strategy builder: header tracking, short 429 retry, daily 429 failover, AST, smoke."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.ai.groq_builder import (
    AllModelsExhaustedError,
    ChatTurn,
    GROQ_MODEL_IDS,
    GroqStrategyBuilder,
    StrategySpec,
    parse_reset_duration_seconds,
    validate_strategy_ast,
)
from backend.api.main import create_app
from backend.config import RuntimeSettings
from backend.services.workbench_service import WorkbenchService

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


def _groq_ok_response(
    content: str,
    *,
    rem_req: str = "94",
    rem_tok: str = "185000",
    rst_req: str = "2h10m0s",
    rst_tok: str = "42s",
) -> httpx.Response:
    return httpx.Response(
        status_code=200,
        headers={
            "x-ratelimit-remaining-requests": rem_req,
            "x-ratelimit-remaining-tokens": rem_tok,
            "x-ratelimit-reset-requests": rst_req,
            "x-ratelimit-reset-tokens": rst_tok,
        },
        json={"choices": [{"message": {"role": "assistant", "content": content}}]},
    )


def _test_settings() -> RuntimeSettings:
    return RuntimeSettings(
        groq_api_key="gsk_test_mock_key_never_real",
        groq_base_url="https://api.groq.com/openai/v1",
        groq_default_model="openai/gpt-oss-120b",
    )


def test_parse_reset_duration_seconds() -> None:
    assert parse_reset_duration_seconds("45.5s") == pytest.approx(45.5)
    assert parse_reset_duration_seconds("2h15m30s") == pytest.approx(2 * 3600 + 15 * 60 + 30)
    assert parse_reset_duration_seconds("500ms") == pytest.approx(0.5)
    assert parse_reset_duration_seconds("12") == pytest.approx(12.0)


def test_successful_draft_parses_headers_avoids_unsupported_params_and_runs_smoke(
    tmp_path: Path,
) -> None:
    seen_payloads: list[dict[str, Any]] = []
    content = json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE})

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        seen_payloads.append(body)
        return _groq_ok_response(content, rem_req="94", rem_tok="190000")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=client,
        generated_dir=tmp_path / "generated",
        sleep_fn=lambda _: None,
    )
    res = builder.draft_strategy("Build a 10-bar high breakout strategy for XAUUSD")

    assert res.ok is True
    assert res.ready_to_register is True
    assert res.model_used == "openai/gpt-oss-120b"
    assert res.fallback_triggered is False
    assert res.strategy_spec is not None and res.strategy_spec.name == "momentum_breakout"
    assert res.ast_validation is not None and res.ast_validation.valid is True
    assert res.smoke_test is not None and res.smoke_test.passed is True

    # Verify Groq headers tracked accurately
    active_rl = res.rate_limits["active_model"]
    assert active_rl["remaining_requests"] == 94
    assert active_rl["remaining_tokens"] == 190000
    assert active_rl["exhausted"] is False

    # Verify unsupported Groq parameters were NOT sent
    assert len(seen_payloads) == 1
    sent = seen_payloads[0]
    assert sent["n"] == 1
    for forbidden in ("logprobs", "logit_bias", "top_logprobs"):
        assert forbidden not in sent
    for msg in sent["messages"]:
        assert "name" not in msg

    # Must NOT auto-register until explicitly approved
    assert not (tmp_path / "generated" / "momentum_breakout.py").exists()
    reg = builder.register_strategy(res.strategy_spec, res.python_code or "")
    assert reg["registered"] is True
    assert (tmp_path / "generated" / "momentum_breakout.py").exists()


def test_short_429_retries_once_on_same_model_without_fallback(tmp_path: Path) -> None:
    calls: list[str] = []
    slept: list[float] = []
    content = json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE})

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        model = body["model"]
        calls.append(model)
        if len(calls) == 1:
            return httpx.Response(
                status_code=429,
                headers={
                    "retry-after": "3",
                    "x-ratelimit-remaining-requests": "88",
                    "x-ratelimit-remaining-tokens": "500",
                    "x-ratelimit-reset-tokens": "3s",
                },
                json={"error": {"message": "Rate limit reached for tokens per minute (TPM)."}},
            )
        return _groq_ok_response(content, rem_req="87", rem_tok="180000")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=client,
        generated_dir=tmp_path / "generated",
        sleep_fn=lambda s: slept.append(s),
    )

    res = builder.draft_strategy("Build a 10-bar breakout strategy")
    assert res.ok is True
    assert calls == ["openai/gpt-oss-120b", "openai/gpt-oss-120b"]
    assert slept == [3.0]
    assert res.model_used == "openai/gpt-oss-120b"
    assert res.fallback_triggered is False
    assert res.rate_limits["active_model"]["remaining_requests"] == 87


def test_daily_429_falls_back_across_three_model_pool(tmp_path: Path) -> None:
    calls: list[str] = []
    slept: list[float] = []
    content = json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE})

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        model = body["model"]
        calls.append(model)
        if model == "openai/gpt-oss-120b":
            return httpx.Response(
                status_code=429,
                headers={
                    "retry-after": "7200",
                    "x-ratelimit-remaining-requests": "0",
                    "x-ratelimit-reset-requests": "2h0m0s",
                },
                json={"error": {"message": "Rate limit reached for requests per day (RPD)."}},
            )
        if model == "qwen/qwen3.8-27b":
            return httpx.Response(
                status_code=429,
                headers={
                    "retry-after": "3600",
                    "x-ratelimit-remaining-requests": "0",
                    "x-ratelimit-reset-requests": "1h0m0s",
                },
                json={"error": {"message": "Daily token cap (TPD) exceeded."}},
            )
        return _groq_ok_response(content, rem_req="99", rem_tok="195000")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=client,
        generated_dir=tmp_path / "generated",
        sleep_fn=lambda s: slept.append(s),
    )

    res = builder.draft_strategy("Build a 10-bar breakout strategy")
    assert res.ok is True
    assert calls == list(GROQ_MODEL_IDS)
    assert slept == []  # Daily 429 must NOT sleep; should immediately fail over
    assert res.model_used == "openai/gpt-oss-20b"
    assert res.fallback_triggered is True
    assert builder.tracker.is_exhausted("openai/gpt-oss-120b") is True
    assert builder.tracker.is_exhausted("qwen/qwen3.8-27b") is True
    assert builder.tracker.is_exhausted("openai/gpt-oss-20b") is False


def test_all_models_exhausted_returns_http_429_json_via_fastapi(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            status_code=429,
            headers={
                "retry-after": "1800",
                "x-ratelimit-remaining-requests": "0",
                "x-ratelimit-reset-requests": "30m0s",
            },
            json={"error": {"message": "Daily request limit (RPD) reached."}},
        )

    http_client = httpx.Client(transport=httpx.MockTransport(handler))
    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=http_client,
        generated_dir=tmp_path / "generated",
        sleep_fn=lambda _: None,
    )
    svc = WorkbenchService(cache_dir=tmp_path / "parquet", runs_dir=tmp_path / "runs")
    app = create_app(service=svc, ai_builder=builder)
    client = TestClient(app)

    resp = client.post(
        "/api/ai/draft",
        json={"prompt": "Build an EMA breakout strategy for gold", "auto_fallback": True},
    )
    assert resp.status_code == 429
    body = resp.json()
    assert body["code"] == "ALL_MODELS_EXHAUSTED"
    assert "daily" in body["detail"].lower()
    assert body["earliest_reset_utc"] is not None

    # GET /api/ai/models reflects all 3 exhausted
    models_resp = client.get("/api/ai/models")
    assert models_resp.status_code == 200
    assert all(m["exhausted"] is True for m in models_resp.json()["models"])

    # Direct exception check on chat assistant too
    with pytest.raises(AllModelsExhaustedError):
        builder.chat_assistant(messages=[ChatTurn(role="user", content="Help with risk sizing")])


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


def test_chat_assistant_tracks_headers_and_returns_reply() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return _groq_ok_response("Use a 1.5x ATR stop on XAUUSD 15m.", rem_req="91")

    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    res = builder.chat_assistant(
        messages=[ChatTurn(role="user", content="How should I size stops on gold?")],
        context={"symbol": "XAUUSD", "timeframe": "15m"},
    )
    assert res.ok is True
    assert res.reply is not None and "ATR" in res.reply
    assert res.model_used == "openai/gpt-oss-120b"
    assert res.rate_limits["active_model"]["remaining_requests"] == 91


def test_invalid_schema_rejected() -> None:
    bad_payload = json.dumps(
        {
            "spec": {"name": "Invalid Name!", "description": "bad", "entry_rules": [], "exit_rules": []},
            "python_code": VALID_STRATEGY_CODE,
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return _groq_ok_response(bad_payload)

    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    res = builder.draft_strategy("Make a strategy")
    assert res.ok is False
    assert res.error is not None and "Schema validation failed" in res.error
    with pytest.raises(ValueError):
        builder.register_strategy(StrategySpec.model_validate(VALID_SPEC_DICT), "import os\n")


def test_agent_conversational_greeting_does_not_generate_code() -> None:
    converse_json = json.dumps(
        {
            "action": "converse",
            "reply": "Hey! I'm ready to help you design and backtest a CFD strategy. Which market and style are you aiming for?",
            "strategy_brief": None,
            "build_prompt": None,
            "suggested_quick_replies": [
                "Gold 15m London Breakout",
                "NQ 5m EMA Pullback",
                "Audit active run",
            ],
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return _groq_ok_response(converse_json, rem_req="97")

    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    resp, bp = builder.agent_turn(
        messages=[ChatTurn(role="user", content="hello will you help me today")],
        context={"symbol": "XAUUSD", "timeframe": "5m"},
    )
    assert resp.ok is True
    assert resp.action == "converse"
    assert resp.draft is None
    assert bp is None
    assert "backtest" in resp.reply.lower()
    assert len(resp.suggested_quick_replies) == 3


def test_draft_strategy_auto_repairs_smoke_test_failure() -> None:
    broken_code = """
from typing import Any, Sequence
from backend.engine.models import Bar, OpenPosition, Signal
from backend.strategies.base import BaseStrategy

class MomentumPullbackTest(BaseStrategy):
    name = "momentum_pullback_test"
    description = "Broken first draft"
    default_params = {}

    def on_bar(self, index: int, bar: Bar, history: Sequence[Bar], position: OpenPosition | None, context: dict[str, Any]) -> Signal | None:
        return Signal(direction="BUY")  # wrong kwarg triggers runtime TypeError in smoke test
"""
    call_count = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        call_count["n"] += 1
        if call_count["n"] == 1:
            return _groq_ok_response(
                json.dumps({"spec": VALID_SPEC_DICT, "python_code": broken_code}),
                rem_req="96",
            )
        return _groq_ok_response(
            json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE}),
            rem_req="95",
        )

    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    res = builder.draft_strategy("Build momentum pullback", allow_auto_repair=True)
    assert call_count["n"] == 2
    assert res.ok is True
    assert res.ready_to_register is True
    assert res.smoke_test is not None and res.smoke_test.passed is True


def test_agent_endpoint_builds_registers_and_backtests(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient
    from backend.api.main import create_app
    from backend.services.workbench_service import WorkbenchService

    build_decision = json.dumps(
        {
            "action": "build_and_test",
            "reply": "Building and backtesting your momentum pullback strategy on XAUUSD 15m.",
            "strategy_brief": {
                "symbol": "XAUUSD",
                "timeframe": "15m",
                "lookback_days": 5,
                "summary": "Simple momentum pullback with 2R take-profit",
                "entry_rules": ["2 consecutive green candles"],
                "exit_rules": ["1% stop, 2% take-profit"],
                "risk_rules": ["1% risk per trade"],
                "ready_to_build": True,
            },
            "build_prompt": "Implement momentum_pullback_test on XAUUSD 15m.",
            "suggested_quick_replies": ["Tighten stop", "Add session filter"],
        }
    )
    call_count = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        call_count["n"] += 1
        if call_count["n"] == 1:
            return _groq_ok_response(build_decision, rem_req="94")
        return _groq_ok_response(
            json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE}),
            rem_req="93",
        )

    gen_dir = tmp_path / "generated"
    svc = WorkbenchService(
        cache_dir=tmp_path / "parquet",
        runs_dir=tmp_path / "runs",
        generated_dir=gen_dir,
    )
    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        generated_dir=gen_dir,
    )
    app = create_app(service=svc, ai_builder=builder)
    client = TestClient(app)

    r = client.post(
        "/api/ai/agent",
        json={
            "messages": [{"role": "user", "content": "Yes, build and backtest it on XAUUSD 15m"}],
            "context": {"symbol": "XAUUSD", "timeframe": "15m"},
            "auto_backtest": True,
            "symbol": "XAUUSD",
            "timeframe": "15m",
            "lookback_days": 5,
            "dry_run": True,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["action"] == "build_and_test"
    assert body["registered_name"] == VALID_SPEC_DICT["name"]
    assert body["backtest_run_id"] is not None
    assert body["backtest_metrics"] is not None
    assert "Backtested" in body["reply"]


def test_byok_mode_requires_user_header_and_forwards_key(tmp_path: Path) -> None:
    seen_auth_headers: list[str] = []
    converse_payload = json.dumps(
        {
            "action": "converse",
            "reply": "Got it — what timeframe and stop-loss rule do you prefer on XAUUSD?",
            "strategy_brief": {
                "symbol": "XAUUSD",
                "timeframe": "15m",
                "lookback_days": 30,
                "summary": "Gold breakout draft",
                "entry_rules": [],
                "exit_rules": [],
                "risk_rules": [],
                "ready_to_build": False,
            },
            "suggested_quick_replies": ["15m London open", "1.5x ATR stop"],
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        seen_auth_headers.append(request.headers.get("authorization", ""))
        return _groq_ok_response(converse_payload, rem_req="98")

    byok_settings = RuntimeSettings(
        groq_api_key="gsk_server_key_must_be_ignored_in_byok",
        groq_base_url="https://api.groq.com/openai/v1",
        groq_default_model="openai/gpt-oss-120b",
        groq_byok_mode=True,
    )
    builder = GroqStrategyBuilder(
        settings=byok_settings,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        generated_dir=tmp_path / "generated",
    )
    svc = WorkbenchService(
        cache_dir=tmp_path / "parquet",
        runs_dir=tmp_path / "runs",
        generated_dir=tmp_path / "generated",
    )
    app = create_app(service=svc, ai_builder=builder)
    client = TestClient(app)

    # 1. Without X-Groq-Api-Key, health reports byok_mode=True & groq_configured=False
    h_no_key = client.get("/api/health")
    assert h_no_key.status_code == 200
    assert h_no_key.json()["byok_mode"] is True
    assert h_no_key.json()["groq_configured"] is False
    assert h_no_key.json()["groq_key_url"] == "https://console.groq.com/keys"

    # 2. Chatting without key returns clean 401 MISSING_GROQ_API_KEY fallback payload
    r_missing = client.post(
        "/api/ai/agent",
        json={
            "messages": [{"role": "user", "content": "Help me design a gold breakout"}],
            "context": {"symbol": "XAUUSD", "timeframe": "15m"},
        },
    )
    assert r_missing.status_code == 401
    err = r_missing.json()
    assert err["code"] == "MISSING_GROQ_API_KEY"
    assert err["byok_required"] is True
    assert err["key_url"] == "https://console.groq.com/keys"
    assert seen_auth_headers == []

    # 3. With X-Groq-Api-Key header, request succeeds using the user's key and never leaks it
    user_key = "gsk_user_byok_test_key_999"
    r_ok = client.post(
        "/api/ai/agent",
        headers={"X-Groq-Api-Key": user_key},
        json={
            "messages": [{"role": "user", "content": "Help me design a gold breakout"}],
            "context": {"symbol": "XAUUSD", "timeframe": "15m"},
        },
    )
    assert r_ok.status_code == 200
    assert seen_auth_headers == [f"Bearer {user_key}"]
    assert user_key not in r_ok.text
    assert r_ok.json()["ok"] is True

    # 4. Health with user header reflects groq_configured=True
    h_with_key = client.get("/api/health", headers={"X-Groq-Api-Key": user_key})
    assert h_with_key.status_code == 200
    assert h_with_key.json()["groq_configured"] is True


def test_fenced_blocks_and_json_mode_400_retry(tmp_path: Path) -> None:
    """Verify two-block ```json + ```python parsing and automatic retry on Groq 400 json_validate_failed."""
    fenced_response = (
        "```json\n"
        + json.dumps(VALID_SPEC_DICT, indent=2)
        + "\n```\n\n```python\n"
        + VALID_STRATEGY_CODE.strip()
        + "\n```"
    )
    attempts: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        attempts.append(body)
        # Simulate Groq 400 json_validate_failed when json_object mode is sent
        if body.get("response_format", {}).get("type") == "json_object":
            return httpx.Response(
                status_code=400,
                json={"error": {"message": "Failed to generate JSON. Please adjust your prompt."}},
            )
        return _groq_ok_response(fenced_response, rem_req="95")

    builder = GroqStrategyBuilder(
        settings=_test_settings(),
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        generated_dir=tmp_path / "generated",
    )

    # 1. draft_strategy uses json_mode=False and parses fenced ```json + ```python cleanly
    res = builder.draft_strategy("Build a 10-bar breakout on NQ 15m")
    assert res.ok is True
    assert res.ready_to_register is True
    assert res.strategy_spec is not None and res.strategy_spec.name == "momentum_breakout"
    assert "response_format" not in attempts[0]

    # 2. _call_groq_with_fallback with json_mode=True recovers from HTTP 400 by retrying without json_mode
    attempts.clear()
    content, model_used, _, _ = builder._call_groq_with_fallback(
        messages=[{"role": "user", "content": "hi"}],
        requested_model="openai/gpt-oss-120b",
        json_mode=True,
    )
    assert len(attempts) == 2
    assert attempts[0].get("response_format") == {"type": "json_object"}
    assert "response_format" not in attempts[1]
    assert "momentum_breakout" in content
    assert model_used == "openai/gpt-oss-120b"


def test_extract_strategy_draft_handles_extra_data_and_untagged_fences() -> None:
    """Regression test for 'Extra data: line N column 1' when LLM emits raw JSON + Python or untagged fences."""
    from backend.ai.groq_builder import _extract_strategy_draft

    # Case 1: Raw JSON object followed directly by raw Python code containing dict literals `{...}`
    raw_json_then_python = (
        json.dumps(VALID_SPEC_DICT, indent=2)
        + "\n\n"
        + VALID_STRATEGY_CODE.strip()
    )
    spec1, code1 = _extract_strategy_draft(raw_json_then_python)
    assert spec1.name == "momentum_breakout"
    assert "class MomentumBreakoutStrategy(BaseStrategy):" in code1

    # Case 2: Untagged fenced blocks (no `json` / `python` language tags)
    untagged_blocks = (
        "```\n"
        + json.dumps(VALID_SPEC_DICT, indent=2)
        + "\n```\n\n```\n"
        + VALID_STRATEGY_CODE.strip()
        + "\n```"
    )
    spec2, code2 = _extract_strategy_draft(untagged_blocks)
    assert spec2.name == "momentum_breakout"
    assert "def on_bar" in code2

    # Case 3: Pure JSON payload followed by trailing explanatory prose containing `{}`
    trailing_prose = (
        json.dumps({"spec": VALID_SPEC_DICT, "python_code": VALID_STRATEGY_CODE})
        + "\n\nNote: default_params = {'lookback': 10} can be tuned."
    )
    spec3, code3 = _extract_strategy_draft(trailing_prose)
    assert spec3.name == "momentum_breakout"
    assert "BaseStrategy" in code3
