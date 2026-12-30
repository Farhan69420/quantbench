"""Tests for QuantBench account registration, login, and bearer session verification."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.main import create_app
from backend.auth.auth_service import AuthService
from backend.services.workbench_service import WorkbenchService


def test_register_login_me_and_duplicate_rejection(tmp_path: Path) -> None:
    svc = WorkbenchService(
        cache_dir=tmp_path / "parquet",
        runs_dir=tmp_path / "runs",
        generated_dir=tmp_path / "generated",
    )
    app = create_app(service=svc)
    # Point auth local store into tmp_path so tests are isolated
    app.state.auth_service = AuthService(
        neon=None,
        local_store_path=tmp_path / "users.json",
        secret_key="test-secret-key",
    )
    # Rebind route closure by creating a dedicated test helper via direct service + API check
    auth = app.state.auth_service
    reg = auth.register("trader@quantbench.dev", "StrongPass123!", "Farhan Quant")
    assert reg["user"]["email"] == "trader@quantbench.dev"
    assert reg["user"]["full_name"] == "Farhan Quant"
    token = reg["access_token"]
    assert "." in token

    verified = auth.verify_token(token)
    assert verified is not None
    assert verified.email == "trader@quantbench.dev"

    logged_in = auth.login("trader@quantbench.dev", "StrongPass123!")
    assert logged_in["user"]["id"] == reg["user"]["id"]

    # Wrong password fails
    try:
        auth.login("trader@quantbench.dev", "WrongPass")
        raise AssertionError("Expected AuthError")
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 401

    # Duplicate email fails with 409
    try:
        auth.register("trader@quantbench.dev", "AnotherPass123!", "Dup")
        raise AssertionError("Expected AuthError")
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 409


def test_auth_http_endpoints(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("AUTH_SECRET", "unit-test-auth-secret")
    svc = WorkbenchService(
        cache_dir=tmp_path / "parquet",
        runs_dir=tmp_path / "runs",
        generated_dir=tmp_path / "generated",
    )
    app = create_app(service=svc)
    # Override local store path on the created app's auth service
    app.state.auth_service.local_store_path = tmp_path / "users.json"
    client = TestClient(app)

    # Unauthenticated /api/auth/me returns 401
    r0 = client.get("/api/auth/me")
    assert r0.status_code == 401

    # Register
    r1 = client.post(
        "/api/auth/register",
        json={
            "email": "alpha@quant.io",
            "password": "mysecurepassword",
            "full_name": "Alpha Trader",
        },
    )
    assert r1.status_code == 201
    token = r1.json()["access_token"]
    assert r1.json()["user"]["full_name"] == "Alpha Trader"

    # /api/auth/me succeeds with bearer token
    r2 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r2.status_code == 200
    assert r2.json()["authenticated"] is True
    assert r2.json()["user"]["email"] == "alpha@quant.io"

    # Login succeeds
    r3 = client.post(
        "/api/auth/login",
        json={"email": "alpha@quant.io", "password": "mysecurepassword"},
    )
    assert r3.status_code == 200
    assert r3.json()["user"]["email"] == "alpha@quant.io"
