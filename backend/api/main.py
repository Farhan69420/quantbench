"""FastAPI backend server backed by the shared WorkbenchService and GroqStrategyBuilder."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.ai.groq_builder import (
    AllModelsExhaustedError,
    ChatTurn,
    GroqStrategyBuilder,
    StrategySpec,
)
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
    prompt: str = Field(..., min_length=5, max_length=2000)
    model: str | None = None
    auto_fallback: bool = True


class RegisterStrategyRequest(BaseModel):
    spec: StrategySpec
    python_code: str = Field(..., min_length=20)


class StrategyChatRequest(BaseModel):
    messages: list[ChatTurn] = Field(..., min_length=1, max_length=20)
    context: dict[str, object] = Field(default_factory=dict)
    model: str | None = None
    auto_fallback: bool = True


def create_app(
    service: WorkbenchService | None = None,
    ai_builder: GroqStrategyBuilder | None = None,
) -> FastAPI:
    app = FastAPI(
        title="Quant Workbench API",
        version="0.2.0",
        description="Local-first CFD quant testing workbench API with Groq AI strategy builder",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    svc = service or WorkbenchService()
    builder = ai_builder or GroqStrategyBuilder()
    app.state.service = svc
    app.state.ai_builder = builder

    @app.get("/api/health")
    def health() -> dict[str, object]:
        return svc.health()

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
    def list_ai_models() -> dict[str, object]:
        return builder.list_models_status()

    @app.post("/api/ai/draft")
    def draft_strategy(req: DraftStrategyRequest):
        try:
            result = builder.draft_strategy(
                prompt=req.prompt,
                model=req.model,
                auto_fallback=req.auto_fallback,
            )
            return result.model_dump()
        except AllModelsExhaustedError as exc:
            return JSONResponse(status_code=429, content=exc.to_payload())

    @app.post("/api/ai/register")
    def register_strategy(req: RegisterStrategyRequest) -> dict[str, object]:
        try:
            return builder.register_strategy(spec=req.spec, python_code=req.python_code)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/ai/chat")
    def chat_strategy(req: StrategyChatRequest):
        try:
            result = builder.chat_assistant(
                messages=req.messages,
                context=req.context,
                model=req.model,
                auto_fallback=req.auto_fallback,
            )
            return result.model_dump()
        except AllModelsExhaustedError as exc:
            return JSONResponse(status_code=429, content=exc.to_payload())

    return app


app = create_app()
