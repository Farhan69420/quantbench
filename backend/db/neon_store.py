"""Optional Neon PostgreSQL persistence adapter for cloud deployments.

When DATABASE_URL is configured (e.g. Neon serverless Postgres), run metadata and
metrics are mirrored into PostgreSQL so history survives ephemeral container restarts
on Render, Railway, or Fly.io. When DATABASE_URL is unset, all methods degrade cleanly
to no-ops so local-first Parquet/JSON workflows work offline with zero DB setup.
"""

from __future__ import annotations

import json
import logging
from typing import Any

logger = logging.getLogger(__name__)


class NeonRunStore:
    """Thin psycopg3 persistence store for Neon Postgres."""

    def __init__(self, database_url: str = "") -> None:
        self.database_url = database_url.strip()
        self._enabled = False
        if self.database_url:
            self._init_schema()

    @property
    def connected(self) -> bool:
        return self._enabled

    def _connect(self):
        import psycopg

        return psycopg.connect(self.database_url, connect_timeout=8)

    def _init_schema(self) -> None:
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS quantbench_runs (
                            run_id TEXT PRIMARY KEY,
                            run_type TEXT NOT NULL,
                            created_at_utc TEXT NOT NULL,
                            symbol TEXT NOT NULL,
                            timeframe TEXT NOT NULL,
                            strategy_name TEXT NOT NULL,
                            data_source TEXT NOT NULL,
                            git_sha TEXT NOT NULL DEFAULT '',
                            data_hash TEXT NOT NULL DEFAULT '',
                            metadata_json JSONB NOT NULL,
                            metrics_json JSONB NOT NULL
                        );
                        """
                    )
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS quantbench_strategies (
                            name TEXT PRIMARY KEY,
                            spec_json JSONB NOT NULL,
                            python_code TEXT NOT NULL,
                            created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        """
                    )
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS quantbench_users (
                            id TEXT PRIMARY KEY,
                            email TEXT UNIQUE NOT NULL,
                            full_name TEXT NOT NULL,
                            password_hash TEXT NOT NULL,
                            created_at_utc TEXT NOT NULL
                        );
                        """
                    )
                conn.commit()
            self._enabled = True
        except Exception as exc:
            logger.warning("Neon Postgres unavailable; falling back to local filesystem: %s", exc)
            self._enabled = False

    def save_run(self, metadata: dict[str, Any], metrics: dict[str, Any]) -> None:
        if not self._enabled:
            return
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO quantbench_runs (
                            run_id, run_type, created_at_utc, symbol, timeframe,
                            strategy_name, data_source, git_sha, data_hash,
                            metadata_json, metrics_json
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb)
                        ON CONFLICT (run_id) DO UPDATE SET
                            metadata_json = EXCLUDED.metadata_json,
                            metrics_json = EXCLUDED.metrics_json;
                        """,
                        (
                            str(metadata.get("run_id", "")),
                            str(metadata.get("run_type", "backtest")),
                            str(metadata.get("created_at_utc", "")),
                            str(metadata.get("symbol", "")),
                            str(metadata.get("timeframe", "")),
                            str(metadata.get("strategy_name", "")),
                            str(metadata.get("data_source", "")),
                            str(metadata.get("git_sha", "")),
                            str(metadata.get("data_hash", "")),
                            json.dumps(metadata, default=str),
                            json.dumps(metrics, default=str),
                        ),
                    )
                conn.commit()
        except Exception as exc:
            logger.warning("Failed to mirror run to Neon Postgres: %s", exc)

    def list_runs(
        self,
        symbol: str | None = None,
        run_type: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        if not self._enabled:
            return []
        try:
            clauses: list[str] = []
            params: list[Any] = []
            if symbol:
                clauses.append("symbol = %s")
                params.append(symbol)
            if run_type:
                clauses.append("run_type = %s")
                params.append(run_type)
            where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
            params.append(limit)
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        SELECT run_id, run_type, created_at_utc, symbol, timeframe,
                               strategy_name, data_source, git_sha, data_hash, metrics_json
                        FROM quantbench_runs
                        {where_sql}
                        ORDER BY created_at_utc DESC
                        LIMIT %s;
                        """,
                        params,
                    )
                    rows = cur.fetchall()
            out: list[dict[str, Any]] = []
            for row in rows:
                m = row[9] if isinstance(row[9], dict) else json.loads(row[9] or "{}")
                out.append(
                    {
                        "run_id": row[0],
                        "run_type": row[1],
                        "created_at_utc": row[2],
                        "symbol": row[3],
                        "timeframe": row[4],
                        "strategy_name": row[5],
                        "data_source": row[6],
                        "git_sha": row[7],
                        "data_hash": row[8],
                        "metrics": {
                            "total_return_pct": m.get("total_return_pct", 0.0),
                            "sharpe_ratio": m.get("sharpe_ratio", 0.0),
                            "profit_factor": m.get("profit_factor", 0.0),
                            "max_drawdown_pct": m.get("max_drawdown_pct", 0.0),
                            "trade_count": m.get("trade_count", 0),
                            "win_rate_pct": m.get("win_rate_pct", 0.0),
                        },
                    }
                )
            return out
        except Exception as exc:
            logger.warning("Failed to list runs from Neon Postgres: %s", exc)
            return []

    def save_strategy(
        self,
        name: str,
        spec_dict: dict[str, Any],
        python_code: str,
    ) -> None:
        """Persist a verified custom strategy into Neon Postgres so it survives cloud restarts."""
        if not self._enabled:
            return
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO quantbench_strategies (name, spec_json, python_code)
                        VALUES (%s, %s::jsonb, %s)
                        ON CONFLICT (name) DO UPDATE SET
                            spec_json = EXCLUDED.spec_json,
                            python_code = EXCLUDED.python_code,
                            created_at_utc = NOW();
                        """,
                        (name, json.dumps(spec_dict, default=str), python_code),
                    )
                conn.commit()
        except Exception as exc:
            logger.warning("Failed to persist strategy '%s' to Neon Postgres: %s", name, exc)

    def list_strategies(self) -> list[dict[str, Any]]:
        """Load persisted custom strategies from Neon Postgres."""
        if not self._enabled:
            return []
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT name, spec_json, python_code
                        FROM quantbench_strategies
                        ORDER BY created_at_utc DESC;
                        """
                    )
                    rows = cur.fetchall()
            out: list[dict[str, Any]] = []
            for row in rows:
                spec_val = row[1] if isinstance(row[1], dict) else json.loads(row[1] or "{}")
                out.append(
                    {
                        "name": str(row[0]),
                        "spec": spec_val,
                        "python_code": str(row[2]),
                    }
                )
            return out
        except Exception as exc:
            logger.warning("Failed to list strategies from Neon Postgres: %s", exc)
            return []

    def create_user(
        self,
        *,
        user_id: str,
        email: str,
        full_name: str,
        password_hash: str,
        created_at_utc: str,
    ) -> None:
        if not self._enabled:
            return
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO quantbench_users (id, email, full_name, password_hash, created_at_utc)
                        VALUES (%s, %s, %s, %s, %s)
                        ON CONFLICT (email) DO NOTHING;
                        """,
                        (user_id, email, full_name, password_hash, created_at_utc),
                    )
                conn.commit()
        except Exception as exc:
            logger.warning("Failed to persist user to Neon Postgres: %s", exc)

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        if not self._enabled:
            return None
        try:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, email, full_name, password_hash, created_at_utc
                        FROM quantbench_users
                        WHERE email = %s
                        LIMIT 1;
                        """,
                        (email,),
                    )
                    row = cur.fetchone()
            if row is None:
                return None
            return {
                "id": str(row[0]),
                "email": str(row[1]),
                "full_name": str(row[2]),
                "password_hash": str(row[3]),
                "created_at_utc": str(row[4]),
            }
        except Exception as exc:
            logger.warning("Failed to fetch user from Neon Postgres: %s", exc)
            return None
