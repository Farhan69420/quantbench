"""FastAPI backend server backed by the shared WorkbenchService and GroqStrategyBuilder."""

from __future__ import annotations

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.ai.groq_builder import (
    AllModelsExhaustedError,
    ChatTurn,
    GroqStrategyBuilder,
    MissingGroqApiKeyError,
    StrategySpec,
)
from backend.ai.pdf_parser import extract_pdf_base64
from backend.auth.auth_service import (
    AuthError,
    AuthService,
    LoginRequest,
    RegisterRequest,
)
from backend.config import get_settings, load_symbols_config
from backend.engine.models import BrokerOverride
from backend.engine.prop_firm import PropFirmConfig
from backend.services.workbench_service import (
    BacktestRequest,
    IngestRequest,
    WalkForwardRequest,
    WorkbenchService,
)


class PropFirmEvaluateRequest(BaseModel):
    run_id: str
    config: PropFirmConfig = Field(default_factory=PropFirmConfig)


class DraftStrategyRequest(BaseModel):
    prompt: str = Field(..., min_length=5, max_length=16000)
    model: str | None = None
    auto_fallback: bool = True


class RegisterStrategyRequest(BaseModel):
    spec: StrategySpec
    python_code: str = Field(..., min_length=20)


class ExtractPdfRequest(BaseModel):
    filename: str = Field(default="strategy.pdf", max_length=255)
    content_base64: str = Field(..., min_length=16)
    max_chars: int = Field(default=12000, ge=1000, le=24000)


class StrategyChatRequest(BaseModel):
    messages: list[ChatTurn] = Field(..., min_length=1, max_length=20)
    context: dict[str, object] = Field(default_factory=dict)
    model: str | None = None
    auto_fallback: bool = True


class AgentTurnRequest(BaseModel):
    messages: list[ChatTurn] = Field(..., min_length=1, max_length=24)
    context: dict[str, object] = Field(default_factory=dict)
    model: str | None = None
    auto_fallback: bool = True
    auto_backtest: bool = True
    symbol: str = "XAUUSD"
    timeframe: str = "5m"
    lookback_days: int = Field(default=725, ge=2, le=1825)
    dry_run: bool = False
    broker_override: BrokerOverride = Field(default_factory=BrokerOverride)


def create_app(
    service: WorkbenchService | None = None,
    ai_builder: GroqStrategyBuilder | None = None,
) -> FastAPI:
    app = FastAPI(
        title="Quant Workbench API",
        version="0.2.0",
        description="Local-first CFD quant testing workbench API with Groq AI strategy builder",
    )
    settings = get_settings()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.parsed_cors_origins,
        allow_origin_regex=r"https://.*\.vercel\.app" if settings.allow_vercel_previews else None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    svc = service or WorkbenchService()
    builder = ai_builder or GroqStrategyBuilder()
    auth_svc = AuthService(neon=svc.neon)
    app.state.service = svc
    app.state.ai_builder = builder
    app.state.auth_service = auth_svc

    @app.post("/api/auth/register", status_code=201)
    def auth_register(req: RegisterRequest) -> dict[str, object]:
        try:
            return auth_svc.register(
                email=req.email,
                password=req.password,
                full_name=req.full_name,
            )
        except AuthError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    @app.post("/api/auth/login")
    def auth_login(req: LoginRequest) -> dict[str, object]:
        try:
            return auth_svc.login(email=req.email, password=req.password)
        except AuthError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    @app.get("/api/auth/me")
    def auth_me(
        authorization: str | None = Header(default=None, alias="Authorization"),
    ) -> dict[str, object]:
        token = ""
        if authorization and authorization.lower().startswith("bearer "):
            token = authorization[7:].strip()
        user = auth_svc.verify_token(token)
        if user is None:
            raise HTTPException(status_code=401, detail="Not authenticated.")
        return {"authenticated": True, "user": user.model_dump()}

    @app.post("/api/auth/logout")
    def auth_logout() -> dict[str, object]:
        return {"ok": True}

    @app.get("/api/health")
    def health(
        x_groq_api_key: str | None = Header(default=None, alias="X-Groq-Api-Key"),
    ) -> dict[str, object]:
        user_has_key = bool((x_groq_api_key or "").strip())
        payload = svc.health(user_has_groq_key=user_has_key)
        b_settings = builder.settings
        byok = b_settings.groq_byok_mode
        payload["byok_mode"] = byok
        payload["groq_configured"] = user_has_key if byok else (user_has_key or b_settings.has_groq_key)
        payload["groq_default_model"] = b_settings.groq_default_model
        payload["groq_base_url"] = b_settings.groq_base_url
        return payload

    @app.get("/api/config")
    def config() -> dict[str, object]:
        return svc.get_config()

    @app.get("/api/bars")
    def bars(
        symbol: str = Query(default="XAUUSD"),
        timeframe: str = Query(default="15m"),
        lookback_days: int = Query(default=30, ge=1, le=730),
        max_points: int = Query(default=1500, ge=100, le=5000),
    ) -> dict[str, object]:
        try:
            return svc.get_bars(
                symbol=symbol,
                timeframe=timeframe,
                lookback_days=lookback_days,
                max_points=max_points,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/ingest")
    def ingest(req: IngestRequest) -> dict[str, object]:
        try:
            return svc.ingest_data(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/backtest")
    def backtest(req: BacktestRequest) -> dict[str, object]:
        try:
            return svc.run_backtest(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/walk-forward")
    def walk_forward(req: WalkForwardRequest) -> dict[str, object]:
        try:
            return svc.run_walk_forward(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/runs")
    def list_runs(
        symbol: str | None = Query(default=None),
        run_type: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=200),
    ) -> dict[str, object]:
        return {"runs": svc.list_runs(symbol=symbol, run_type=run_type, limit=limit)}

    @app.get("/api/runs/{run_id}")
    def get_run(
        run_id: str,
        max_bars: int = Query(default=15000, ge=100, le=25000),
        max_equity_points: int = Query(default=4000, ge=100, le=10000),
        chart_timeframe: str | None = Query(default=None),
        full_history: bool = Query(default=False),
    ) -> dict[str, object]:
        try:
            return svc.get_run_detail(
                run_id=run_id,
                max_bars=max_bars,
                max_equity_points=max_equity_points,
                chart_timeframe=chart_timeframe,
                full_history=full_history,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.post("/api/prop-firm/evaluate")
    def evaluate_prop_firm(req: PropFirmEvaluateRequest) -> dict[str, object]:
        try:
            return svc.evaluate_prop_firm(run_id=req.run_id, cfg=req.config)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.get("/api/ai/models")
    def list_ai_models(
        x_groq_api_key: str | None = Header(default=None, alias="X-Groq-Api-Key"),
    ) -> dict[str, object]:
        return builder.list_models_status(user_has_key=bool((x_groq_api_key or "").strip()))

    @app.post("/api/ai/extract-pdf")
    def extract_strategy_pdf(req: ExtractPdfRequest) -> dict[str, object]:
        try:
            extracted = extract_pdf_base64(
                content_base64=req.content_base64,
                filename=req.filename,
                max_chars=req.max_chars,
            )
            return extracted.to_dict()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/ai/draft")
    def draft_strategy(
        req: DraftStrategyRequest,
        x_groq_api_key: str | None = Header(default=None, alias="X-Groq-Api-Key"),
    ):
        try:
            result = builder.draft_strategy(
                prompt=req.prompt,
                model=req.model,
                auto_fallback=req.auto_fallback,
                api_key_override=x_groq_api_key,
            )
            return result.model_dump()
        except MissingGroqApiKeyError as exc:
            return JSONResponse(status_code=401, content=exc.to_payload())
        except AllModelsExhaustedError as exc:
            return JSONResponse(status_code=429, content=exc.to_payload())

    @app.post("/api/ai/register")
    def register_strategy(req: RegisterStrategyRequest) -> dict[str, object]:
        try:
            reg = builder.register_strategy(spec=req.spec, python_code=req.python_code)
            svc.neon.save_strategy(reg["name"], reg["spec"], req.python_code)
            return reg
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/ai/chat")
    def chat_strategy(
        req: StrategyChatRequest,
        x_groq_api_key: str | None = Header(default=None, alias="X-Groq-Api-Key"),
    ):
        try:
            result = builder.chat_assistant(
                messages=req.messages,
                context=req.context,
                model=req.model,
                auto_fallback=req.auto_fallback,
                api_key_override=x_groq_api_key,
            )
            return result.model_dump()
        except MissingGroqApiKeyError as exc:
            return JSONResponse(status_code=401, content=exc.to_payload())
        except AllModelsExhaustedError as exc:
            return JSONResponse(status_code=429, content=exc.to_payload())

    @app.post("/api/ai/agent")
    def agent_turn(
        req: AgentTurnRequest,
        x_groq_api_key: str | None = Header(default=None, alias="X-Groq-Api-Key"),
    ):
        try:
            result, _ = builder.agent_turn(
                messages=req.messages,
                context=req.context,
                model=req.model,
                auto_fallback=req.auto_fallback,
                api_key_override=x_groq_api_key,
            )
        except MissingGroqApiKeyError as exc:
            return JSONResponse(status_code=401, content=exc.to_payload())
        except AllModelsExhaustedError as exc:
            return JSONResponse(status_code=429, content=exc.to_payload())

        if (
            req.auto_backtest
            and result.action == "build_and_test"
            and result.draft is not None
            and result.draft.ready_to_register
            and result.draft.strategy_spec is not None
            and result.draft.python_code
        ):
            valid_symbols = set(load_symbols_config().symbols.keys())
            target_symbol = (
                result.backtest_symbol
                if result.backtest_symbol in valid_symbols
                else req.symbol
            )
            valid_tfs = {"5m", "15m", "1h", "4h", "1d"}
            target_tf = (
                result.backtest_timeframe
                if result.backtest_timeframe in valid_tfs
                else req.timeframe
            )
            target_lookback = (
                result.strategy_brief.lookback_days
                if (
                    result.strategy_brief
                    and result.strategy_brief.lookback_days
                    and 2 <= result.strategy_brief.lookback_days <= 1825
                )
                else req.lookback_days
            )
            try:
                reg = builder.register_strategy(
                    spec=result.draft.strategy_spec,
                    python_code=result.draft.python_code,
                )
                svc.neon.save_strategy(reg["name"], reg["spec"], result.draft.python_code)
                bt = svc.run_backtest(
                    BacktestRequest(
                        symbol=target_symbol,
                        timeframe=target_tf,
                        strategy_name=reg["name"],
                        lookback_days=target_lookback,
                        dry_run=req.dry_run,
                        broker_override=req.broker_override,
                    )
                )
                m = bt["metrics"]
                result.registered_name = reg["name"]
                result.backtest_run_id = bt["run_id"]
                result.backtest_symbol = target_symbol
                result.backtest_timeframe = target_tf
                result.backtest_metrics = m
                result.reply = (
                    f"{result.reply}\n\n"
                    f"Backtested `{reg['name']}` on **{target_symbol} ({target_tf}, {target_lookback}d)**: "
                    f"Return **{m['total_return_pct']:+.2f}%** | Sharpe **{m['sharpe_ratio']:.2f}** | "
                    f"PF **{m['profit_factor']:.2f}** | Max DD **{m['max_drawdown_pct']:.2f}%** | "
                    f"**{m['trade_count']}** trades. Loaded onto your chart & Prop Firm Lab below!"
                )
            except Exception as exc:
                result.reply = (
                    f"{result.reply}\n\nNote: Strategy passed verification, but auto-backtest "
                    f"encountered an issue: {exc}. You can still register & run it manually below."
                )

        return result.model_dump()

    return app


app = create_app()
