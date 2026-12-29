"""Phase 3 tests: FastAPI endpoints, Typer CLI commands, and MCP tool schemas."""

from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi.testclient import TestClient
from typer.testing import CliRunner

from backend.api.main import create_app
from backend.cli.main import app as cli_app
from backend.mcp.server import create_mcp_server
from backend.services.workbench_service import WorkbenchService


def test_fastapi_endpoints_end_to_end(tmp_path: Path) -> None:
    svc = WorkbenchService(cache_dir=tmp_path / "parquet", runs_dir=tmp_path / "runs")
    app = create_app(service=svc)
    client = TestClient(app)

    # Health & config
    h = client.get("/api/health")
    assert h.status_code == 200
    h_json = h.json()
    assert h_json["status"] == "ok"
    assert h_json["engine"] == "ready"
    assert h_json["ai_provider"] == "groq"
    assert "groq_configured" in h_json

    models_resp = client.get("/api/ai/models")
    assert models_resp.status_code == 200
    models_json = models_resp.json()
    assert [m["model_id"] for m in models_json["models"]] == [
        "openai/gpt-oss-120b",
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-20b",
    ]

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    cfg_json = cfg.json()
    assert "XAUUSD" in cfg_json["symbols"]["symbols"]
    assert len(cfg_json["strategies"]) >= 2

    # Ingest synthetic bars
    ing = client.post(
        "/api/ingest",
        json={"symbol": "BTCUSD", "lookback_days": 4, "dry_run": True},
    )
    assert ing.status_code == 200
    assert ing.json()["data_source"] == "synthetic"
    assert ing.json()["total_bars_1m"] > 0

    # Backtest
    bt = client.post(
        "/api/backtest",
        json={
            "symbol": "BTCUSD",
            "timeframe": "15m",
            "strategy_name": "ema_crossover",
            "lookback_days": 4,
            "dry_run": True,
            "broker_override": {"spread_bps": 2.0, "commission_per_lot_usd": 1.5},
        },
    )
    assert bt.status_code == 200
    run_id = bt.json()["run_id"]
    assert bt.json()["metadata"]["data_source"] == "synthetic"

    # List & inspect run
    runs_resp = client.get("/api/runs")
    assert runs_resp.status_code == 200
    run_ids = [r["run_id"] for r in runs_resp.json()["runs"]]
    assert run_id in run_ids

    detail = client.get(f"/api/runs/{run_id}")
    assert detail.status_code == 200
    d_json = detail.json()
    assert len(d_json["bars"]) > 0
    assert len(d_json["equity_curve"]) > 0
    assert "sharpe_annualization_note" in d_json["metrics"]

    # Walk-forward (compact window for fast offline test)
    wf = client.post(
        "/api/walk-forward",
        json={
            "symbol": "BTCUSD",
            "timeframe": "1h",
            "strategy_name": "ema_crossover",
            "lookback_days": 40,
            "train_days": 20,
            "test_days": 7,
            "step_days": 7,
            "embargo_days": 1,
            "dry_run": True,
        },
    )
    assert wf.status_code == 200
    assert wf.json()["metrics"]["oos_only"] is True
    assert wf.json()["metrics"]["fold_count"] >= 2

    # Unknown run 404
    assert client.get("/api/runs/does_not_exist").status_code == 404


def test_mcp_tool_schemas_and_execution(tmp_path: Path) -> None:
    svc = WorkbenchService(cache_dir=tmp_path / "parquet", runs_dir=tmp_path / "runs")
    mcp = create_mcp_server(service=svc)

    tools = asyncio.run(mcp.list_tools())
    tool_map = {t.name: t for t in tools}
    assert set(tool_map.keys()) == {
        "ingest_data",
        "run_backtest",
        "run_walk_forward",
        "list_runs",
    }

    # Verify typed JSON schemas are emitted
    ingest_schema = tool_map["ingest_data"].inputSchema
    assert "symbol" in ingest_schema["properties"]
    assert "dry_run" in ingest_schema["properties"]

    bt_schema = tool_map["run_backtest"].inputSchema
    assert "spread_bps" in bt_schema["properties"]
    assert "commission_per_lot_usd" in bt_schema["properties"]

    # Call tools through FastMCP directly
    asyncio.run(mcp.call_tool("ingest_data", {"symbol": "XAUUSD", "lookback_days": 3, "dry_run": True}))
    asyncio.run(
        mcp.call_tool(
            "run_backtest",
            {"symbol": "XAUUSD", "timeframe": "15m", "lookback_days": 3, "dry_run": True},
        )
    )
    listed = svc.list_runs()
    assert len(listed) == 1
    assert listed[0]["symbol"] == "XAUUSD"


def test_cli_list_runs_help() -> None:
    runner = CliRunner()
    res = runner.invoke(cli_app, ["--help"])
    assert res.exit_code == 0
    for cmd in ("ingest-data", "run-backtest", "run-walk-forward", "list-runs"):
        assert cmd in res.output
