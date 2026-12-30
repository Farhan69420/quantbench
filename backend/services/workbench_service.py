"""Unified service layer orchestrating data ingestion, backtests, walk-forward, and run inspection."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import polars as pl
from pydantic import BaseModel, Field

from backend.config import (
    DATA_PARQUET_DIR,
    RUNS_DIR,
    get_settings,
    load_broker_config,
    load_symbols_config,
)
from backend.data.cache import ParquetBarCache, resample_bars
from backend.data.massive_client import MassiveClient
from backend.db.neon_store import NeonRunStore
from backend.engine.models import BrokerOverride
from backend.engine.prop_firm import PropFirmConfig, evaluate_prop_firm_challenge
from backend.engine.runner import run_replay
from backend.engine.walk_forward import run_walk_forward as engine_run_walk_forward
from backend.strategies.registry import create_strategy, list_strategies


class IngestRequest(BaseModel):
    symbol: str
    lookback_days: int = Field(default=725, ge=1, le=1825)
    base_timeframe: str = Field(default="5m")
    start_utc: str | None = None
    end_utc: str | None = None
    dry_run: bool = False
    seed: int = 42


class BacktestRequest(BaseModel):
    symbol: str = "XAUUSD"
    timeframe: str = "15m"
    strategy_name: str = "ema_crossover"
    strategy_params: dict[str, Any] = Field(default_factory=dict)
    lookback_days: int = Field(default=725, ge=2, le=1825)
    start_utc: str | None = None
    end_utc: str | None = None
    dry_run: bool = True
    seed: int = 42
    run_type: str = "backtest"
    broker_override: BrokerOverride = Field(default_factory=BrokerOverride)


class WalkForwardRequest(BaseModel):
    symbol: str = "XAUUSD"
    timeframe: str = "1h"
    strategy_name: str = "ema_crossover"
    strategy_params: dict[str, Any] = Field(default_factory=dict)
    lookback_days: int = Field(default=730, ge=30, le=1825)
    train_days: int = Field(default=365, ge=10, le=1000)
    test_days: int = Field(default=91, ge=5, le=365)
    step_days: int = Field(default=91, ge=5, le=365)
    embargo_days: int = Field(default=1, ge=0, le=30)
    dry_run: bool = True
    seed: int = 42
    broker_override: BrokerOverride = Field(default_factory=BrokerOverride)


def _parse_window(
    lookback_days: int,
    start_utc: str | None = None,
    end_utc: str | None = None,
) -> tuple[datetime, datetime]:
    if end_utc:
        end_dt = datetime.fromisoformat(end_utc.replace("Z", "+00:00")).astimezone(timezone.utc)
    else:
        end_dt = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    if start_utc:
        start_dt = datetime.fromisoformat(start_utc.replace("Z", "+00:00")).astimezone(timezone.utc)
    else:
        start_dt = end_dt - timedelta(days=lookback_days)
    return start_dt, end_dt


def downsample_bars_for_chart(
    df: pl.DataFrame, max_points: int = 1500
) -> tuple[list[dict[str, Any]], bool]:
    """Downsample long OHLCV series into contiguous buckets preserving true OHLC extrema."""
    if df.height == 0:
        return [], False
    if df.height <= max_points:
        return _bars_df_to_chart_dicts(df), False

    step = max(2, (df.height + max_points - 1) // max_points)
    indexed = df.with_row_index("_idx").with_columns((pl.col("_idx") // step).alias("_bucket"))
    agg = (
        indexed.group_by("_bucket", maintain_order=True)
        .agg(
            [
                pl.col("timestamp_utc").first().alias("timestamp_utc"),
                pl.col("open").first().alias("open"),
                pl.col("high").max().alias("high"),
                pl.col("low").min().alias("low"),
                pl.col("close").last().alias("close"),
                pl.col("volume").sum().alias("volume"),
                pl.col("spread_bps").mean().alias("spread_bps"),
            ]
        )
        .drop("_bucket")
    )
    return _bars_df_to_chart_dicts(agg), True


def _bars_df_to_chart_dicts(df: pl.DataFrame) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in df.iter_rows(named=True):
        ts: datetime = row["timestamp_utc"]
        out.append(
            {
                "time": int(ts.timestamp()),
                "timestamp_utc": ts.isoformat(),
                "open": round(float(row["open"]), 6),
                "high": round(float(row["high"]), 6),
                "low": round(float(row["low"]), 6),
                "close": round(float(row["close"]), 6),
                "volume": round(float(row["volume"]), 4),
                "spread_bps": round(float(row["spread_bps"]), 4),
            }
        )
    return out


def downsample_equity_for_chart(
    df: pl.DataFrame, max_points: int = 1500
) -> tuple[list[dict[str, Any]], bool]:
    if df.height == 0:
        return [], False
    if df.height <= max_points:
        return _equity_df_to_chart_dicts(df), False

    step = max(2, (df.height + max_points - 1) // max_points)
    indexed = df.with_row_index("_idx").with_columns((pl.col("_idx") // step).alias("_bucket"))
    agg = (
        indexed.group_by("_bucket", maintain_order=True)
        .agg(
            [
                pl.col("timestamp_utc").last().alias("timestamp_utc"),
                pl.col("equity").last().alias("equity"),
                pl.col("balance").last().alias("balance"),
                pl.col("drawdown_pct").max().alias("drawdown_pct"),
            ]
        )
        .drop("_bucket")
    )
    return _equity_df_to_chart_dicts(agg), True


def _equity_df_to_chart_dicts(df: pl.DataFrame) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in df.iter_rows(named=True):
        ts: datetime = row["timestamp_utc"]
        out.append(
            {
                "time": int(ts.timestamp()),
                "timestamp_utc": ts.isoformat(),
                "equity": round(float(row["equity"]), 2),
                "balance": round(float(row["balance"]), 2),
                "drawdown_pct": round(float(row["drawdown_pct"]), 4),
            }
        )
    return out


class WorkbenchService:
    """Shared application service for FastAPI, CLI, and MCP."""

    def __init__(
        self,
        cache_dir: Path | None = None,
        runs_dir: Path | None = None,
        client: MassiveClient | None = None,
        generated_dir: Path | None = None,
    ) -> None:
        self.cache = ParquetBarCache(base_dir=cache_dir or DATA_PARQUET_DIR)
        self.runs_dir = Path(runs_dir) if runs_dir is not None else RUNS_DIR
        self.runs_dir.mkdir(parents=True, exist_ok=True)
        self.client = client or MassiveClient()
        self.generated_dir = generated_dir
        self.neon = NeonRunStore(get_settings().database_url)
        self.hydrate_strategies_from_neon()

    def hydrate_strategies_from_neon(self) -> None:
        """Restore persisted custom strategies from Neon Postgres onto local generated/ directory."""
        if not self.neon.connected:
            return
        from backend.strategies.registry import GENERATED_DIR

        target_dir = self.generated_dir or GENERATED_DIR
        target_dir.mkdir(parents=True, exist_ok=True)
        for item in self.neon.list_strategies():
            name = item.get("name")
            code = item.get("python_code")
            spec = item.get("spec")
            if not name or not code:
                continue
            py_path = target_dir / f"{name}.py"
            spec_path = target_dir / f"{name}.spec.json"
            if not py_path.exists():
                py_path.write_text(str(code), encoding="utf-8")
            if not spec_path.exists() and isinstance(spec, dict):
                spec_path.write_text(json.dumps(spec, indent=2), encoding="utf-8")

    def health(self, user_has_groq_key: bool = False) -> dict[str, Any]:
        settings = get_settings()
        effective_groq = bool(user_has_groq_key) or (
            not settings.groq_byok_mode and settings.has_groq_key
        )
        return {
            "status": "ok",
            "engine": "ready",
            "ai_provider": "groq",
            "groq_configured": effective_groq,
            "byok_mode": settings.groq_byok_mode,
            "groq_key_url": "https://console.groq.com/keys",
            "groq_base_url": settings.groq_base_url,
            "groq_default_model": settings.groq_default_model,
            "massive_key_configured": settings.has_massive_key,
            "neon_connected": self.neon.connected,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        }

    def get_config(self) -> dict[str, Any]:
        self.hydrate_strategies_from_neon()
        symbols_cfg = load_symbols_config()
        broker_cfg = load_broker_config()
        return {
            "symbols": symbols_cfg.model_dump(),
            "broker": broker_cfg.model_dump(),
            "strategies": list_strategies(generated_dir=self.generated_dir),
        }

    def ingest_data(self, req: IngestRequest) -> dict[str, Any]:
        symbols_cfg = load_symbols_config()
        if req.symbol not in symbols_cfg.symbols:
            raise ValueError(f"Unknown symbol '{req.symbol}'. Valid: {list(symbols_cfg.symbols.keys())}")
        start_dt, end_dt = _parse_window(req.lookback_days, req.start_utc, req.end_utc)
        derive = ("15m", "1h", "4h", "1d") if req.base_timeframe == "5m" else ("5m", "15m", "1h", "4h", "1d")
        summary = self.cache.ingest_symbol(
            symbol=req.symbol,
            start_utc=start_dt,
            end_utc=end_dt,
            dry_run=req.dry_run,
            client=self.client,
            base_timeframe=req.base_timeframe,
            derive_timeframes=derive,
            seed=req.seed,
        )
        return {
            "symbol": summary.symbol,
            "timeframe": summary.timeframe,
            "derived_timeframes": summary.derived_timeframes,
            "data_source": summary.data_source,
            "requested_start_utc": summary.requested_start_utc,
            "requested_end_utc": summary.requested_end_utc,
            "fetched_ranges": summary.fetched_ranges,
            "skipped_cached": summary.skipped_cached,
            "bars_added_1m": summary.bars_added_1m,
            "total_bars_1m": summary.total_bars_1m,
            "data_hash": summary.data_hash,
            "warnings": summary.warnings,
        }

    def _ensure_bars(
        self,
        symbol: str,
        timeframe: str,
        start_dt: datetime,
        end_dt: datetime,
        dry_run: bool,
        seed: int,
    ) -> tuple[pl.DataFrame, str]:
        tf_order = ("1m", "5m", "15m", "1h", "4h", "1d")
        cached_source = self.cache.get_data_source(symbol)

        df = self.cache.load_bars(symbol, timeframe, start_dt, end_dt)
        # If higher TF (e.g. 15m/1h/4h/1d) isn't materialized yet but 5m is cached, derive locally in ms!
        if df.height == 0 and timeframe in ("15m", "1h", "4h", "1d"):
            base_df = self.cache.load_bars(symbol, "5m")
            if base_df.height > 0:
                derived_df = resample_bars(base_df, timeframe)
                self.cache.write_bars(symbol, timeframe, derived_df, data_source=cached_source)
                df = self.cache.load_bars(symbol, timeframe, start_dt, end_dt)

        if not dry_run and cached_source.startswith("massive_") and df.height > 0:
            return df, cached_source

        # Fetch directly at the requested timeframe when possible (15m/1h/4h/1d need 1-2 Massive calls
        # for 2 years instead of 6+ rate-limited 5m pages, preventing cloud proxy timeouts).
        base_tf = timeframe if timeframe in tf_order else "5m"
        idx = tf_order.index(base_tf)
        derive = tuple(tf for tf in tf_order[idx + 1 :] if tf != "1m")

        missing = self.cache.compute_missing_ranges(symbol, start_dt, end_dt, timeframe=base_tf)
        if df.height == 0 or missing or (not dry_run and cached_source == "synthetic"):
            self.cache.ingest_symbol(
                symbol=symbol,
                start_utc=start_dt,
                end_utc=end_dt,
                dry_run=dry_run,
                client=self.client,
                base_timeframe=base_tf,
                derive_timeframes=derive,
                seed=seed,
            )
            df = self.cache.load_bars(symbol, timeframe, start_dt, end_dt)
        return df, self.cache.get_data_source(symbol)

    def get_bars(
        self,
        symbol: str,
        timeframe: str = "15m",
        lookback_days: int = 30,
        start_utc: str | None = None,
        end_utc: str | None = None,
        max_points: int = 1500,
        auto_ingest_dry_run: bool = True,
    ) -> dict[str, Any]:
        start_dt, end_dt = _parse_window(lookback_days, start_utc, end_utc)
        df = self.cache.load_bars(symbol, timeframe, start_dt, end_dt)
        if df.height == 0 and auto_ingest_dry_run:
            df, data_source = self._ensure_bars(symbol, timeframe, start_dt, end_dt, True, 42)
        else:
            data_source = self.cache.get_data_source(symbol)
        bars_out, downsampled = downsample_bars_for_chart(df, max_points=max_points)
        return {
            "symbol": symbol,
            "timeframe": timeframe,
            "data_source": data_source,
            "total_bars": df.height,
            "downsampled": downsampled,
            "bars": bars_out,
        }

    def run_backtest(self, req: BacktestRequest) -> dict[str, Any]:
        start_dt, end_dt = _parse_window(req.lookback_days, req.start_utc, req.end_utc)
        df, data_source = self._ensure_bars(
            req.symbol, req.timeframe, start_dt, end_dt, req.dry_run, req.seed
        )
        strategy = create_strategy(
            req.strategy_name, req.strategy_params, generated_dir=self.generated_dir
        )
        run_type = "paper" if req.run_type == "paper" else "backtest"
        res = run_replay(
            symbol=req.symbol,
            timeframe=req.timeframe,
            bars_df=df,
            strategy=strategy,
            run_type=run_type,
            data_source=data_source,
            broker_override=req.broker_override,
            seed=req.seed,
            persist=True,
            runs_dir=self.runs_dir,
        )
        meta_dump = res.metadata.model_dump()
        metrics_dump = res.metrics.model_dump()
        self.neon.save_run(meta_dump, metrics_dump)
        return {
            "run_id": res.run_id,
            "metadata": meta_dump,
            "metrics": metrics_dump,
        }

    def run_walk_forward(self, req: WalkForwardRequest) -> dict[str, Any]:
        start_dt, end_dt = _parse_window(req.lookback_days)
        df, data_source = self._ensure_bars(
            req.symbol, req.timeframe, start_dt, end_dt, req.dry_run, req.seed
        )
        res = engine_run_walk_forward(
            symbol=req.symbol,
            timeframe=req.timeframe,
            bars_df=df,
            strategy_factory=lambda p: create_strategy(
                req.strategy_name, p, generated_dir=self.generated_dir
            ),
            base_params=req.strategy_params or None,
            data_source=data_source,
            broker_override=req.broker_override,
            train_days=req.train_days,
            test_days=req.test_days,
            step_days=req.step_days,
            embargo_days=req.embargo_days,
            seed=req.seed,
            persist=True,
            runs_dir=self.runs_dir,
        )
        meta_dump = res.metadata.model_dump()
        metrics_dump = {
            **res.oos_metrics.model_dump(),
            "oos_only": True,
            "fold_count": len(res.folds),
            "folds": [f.model_dump() for f in res.folds],
        }
        self.neon.save_run(meta_dump, metrics_dump)
        return {
            "run_id": res.run_id,
            "metadata": meta_dump,
            "metrics": metrics_dump,
        }

    def list_runs(
        self,
        symbol: str | None = None,
        run_type: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        entries_by_id: dict[str, dict[str, Any]] = {}
        if self.runs_dir.exists():
            for meta_file in self.runs_dir.glob("*/metadata.json"):
                try:
                    meta = json.loads(meta_file.read_text(encoding="utf-8"))
                    metrics_file = meta_file.parent / "metrics.json"
                    metrics = (
                        json.loads(metrics_file.read_text(encoding="utf-8"))
                        if metrics_file.exists()
                        else {}
                    )
                except Exception:
                    continue
                if symbol and meta.get("symbol") != symbol:
                    continue
                if run_type and meta.get("run_type") != run_type:
                    continue
                rid = str(meta.get("run_id") or "")
                if not rid:
                    continue
                entries_by_id[rid] = {
                    "run_id": rid,
                    "run_type": meta.get("run_type"),
                    "created_at_utc": meta.get("created_at_utc"),
                    "symbol": meta.get("symbol"),
                    "timeframe": meta.get("timeframe"),
                    "strategy_name": meta.get("strategy_name"),
                    "data_source": meta.get("data_source"),
                    "git_sha": meta.get("git_sha"),
                    "data_hash": meta.get("data_hash"),
                    "metrics": {
                        "total_return_pct": metrics.get("total_return_pct", 0.0),
                        "sharpe_ratio": metrics.get("sharpe_ratio", 0.0),
                        "profit_factor": metrics.get("profit_factor", 0.0),
                        "max_drawdown_pct": metrics.get("max_drawdown_pct", 0.0),
                        "trade_count": metrics.get("trade_count", 0),
                        "win_rate_pct": metrics.get("win_rate_pct", 0.0),
                    },
                }

        # Merge Neon Postgres history so runs survive container restarts on cloud hosts
        for neon_entry in self.neon.list_runs(symbol=symbol, run_type=run_type, limit=limit):
            rid = str(neon_entry.get("run_id") or "")
            if rid and rid not in entries_by_id:
                entries_by_id[rid] = neon_entry

        entries = list(entries_by_id.values())
        entries.sort(key=lambda x: str(x.get("created_at_utc", "")), reverse=True)
        return entries[:limit]

    def get_run_detail(
        self,
        run_id: str,
        max_bars: int = 15000,
        max_equity_points: int = 4000,
        chart_timeframe: str | None = None,
        full_history: bool = False,
    ) -> dict[str, Any]:
        run_dir = self.runs_dir / run_id
        meta_file = run_dir / "metadata.json"
        if not meta_file.exists():
            raise FileNotFoundError(f"Run '{run_id}' not found")

        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        metrics = json.loads((run_dir / "metrics.json").read_text(encoding="utf-8"))

        eq_df = pl.read_parquet(run_dir / "equity.parquet")
        tr_df = pl.read_parquet(run_dir / "trades.parquet")

        equity_pts, eq_downsampled = downsample_equity_for_chart(eq_df, max_points=max_equity_points)
        trades_out: list[dict[str, Any]] = []
        for row in tr_df.iter_rows(named=True):
            entry_dt: datetime = row["entry_time_utc"]
            exit_dt: datetime = row["exit_time_utc"]
            trades_out.append(
                {
                    **row,
                    "entry_time_utc": entry_dt.isoformat(),
                    "exit_time_utc": exit_dt.isoformat(),
                    "entry_unix": int(entry_dt.timestamp()),
                    "exit_unix": int(exit_dt.timestamp()),
                }
            )

        # Load market bars at requested chart_timeframe (5m/15m/1h/4h/1d) or the run's native timeframe
        active_tf = chart_timeframe or meta["timeframe"]
        start_dt = None if full_history else datetime.fromisoformat(meta["start_utc"])
        end_dt = None if full_history else datetime.fromisoformat(meta["end_utc"])
        bars_df = self.cache.load_bars(meta["symbol"], active_tf, start_dt, end_dt)
        if bars_df.height == 0 and active_tf in ("15m", "1h", "4h", "1d"):
            base_df = self.cache.load_bars(meta["symbol"], "5m", start_dt, end_dt)
            if base_df.height == 0:
                base_df = self.cache.load_bars(meta["symbol"], meta["timeframe"], start_dt, end_dt)
            if base_df.height > 0:
                bars_df = resample_bars(base_df, active_tf)
        bars_out, bars_downsampled = downsample_bars_for_chart(bars_df, max_points=max_bars)

        return {
            "run_id": run_id,
            "metadata": meta,
            "metrics": metrics,
            "chart_timeframe": active_tf,
            "bars": bars_out,
            "bars_downsampled": bars_downsampled,
            "original_bar_count": bars_df.height,
            "equity_curve": equity_pts,
            "equity_downsampled": eq_downsampled,
            "trades": trades_out,
        }

    def evaluate_prop_firm(self, run_id: str, cfg: PropFirmConfig) -> dict[str, Any]:
        run_dir = self.runs_dir / run_id
        meta_file = run_dir / "metadata.json"
        if not meta_file.exists():
            raise FileNotFoundError(f"Run '{run_id}' not found")
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        eq_df = pl.read_parquet(run_dir / "equity.parquet")
        tr_df = pl.read_parquet(run_dir / "trades.parquet")
        base_risk = float(meta.get("broker_config", {}).get("risk_per_trade_pct") or 1.0)
        res = evaluate_prop_firm_challenge(
            run_id=run_id,
            trades_df=tr_df,
            equity_df=eq_df,
            base_risk_per_trade_pct=base_risk,
            cfg=cfg,
        )
        return res.model_dump()
