"""Configuration loading and path resolution for the quant workbench."""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import dotenv_values, load_dotenv
from pydantic import BaseModel, Field

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = PROJECT_ROOT / "config"
DATA_PARQUET_DIR = PROJECT_ROOT / "data" / "parquet"
RUNS_DIR = PROJECT_ROOT / "runs"
ENV_FILE = PROJECT_ROOT / ".env"

# Load local .env if present; never log or print secret values.
load_dotenv(ENV_FILE, override=False)


class ContinuousRollRule(BaseModel):
    cycle_months: list[str]
    roll_trigger: str
    price_adjustment: str
    description: str


class SymbolSourceConfig(BaseModel):
    display_name: str
    asset_class: str
    massive_ticker: str
    massive_fallback_futures: str | None = None
    massive_endpoint: str
    volume_semantics: str
    continuous_roll_rule: ContinuousRollRule | None = None
    notes: str = ""


class SymbolsFileConfig(BaseModel):
    lookback_days: int = 730
    base_timeframe: str = "1m"
    derived_timeframes: list[str] = Field(default_factory=lambda: ["5m", "15m", "1h"])
    symbols: dict[str, SymbolSourceConfig]


class BrokerSymbolConfig(BaseModel):
    contract_size: float
    tick_size: float
    lot_step: float
    min_lot: float
    leverage: float = 100.0
    quote_currency: str = "USD"
    spread_bps: float = 1.5
    slippage_bps: float = 0.25
    commission_per_lot_usd: float = 0.0
    commission_bps: float = 0.0
    swap_enabled: bool = False
    swap_long_usd_per_lot: float = 0.0
    swap_short_usd_per_lot: float = 0.0
    rollover_hour_utc: int = 22
    session_timezone: str = "America/New_York"
    session_open: str = "09:30"
    session_close: str = "16:00"
    orb_session_open: str = "09:30"
    is_24_7: bool = False
    synthetic_base_price: float = 100.0
    synthetic_annual_vol: float = 0.15


class BrokerFileConfig(BaseModel):
    account_currency: str = "USD"
    initial_balance_usd: float = 100000.0
    default_risk_per_trade_pct: float = 1.0
    max_risk_per_trade_pct: float = 2.0
    default_daily_drawdown_lockout_pct: float = 4.0
    conversion_rates_default: dict[str, float] = Field(
        default_factory=lambda: {"USDJPY": 150.0, "USDCHF": 0.88}
    )
    symbols: dict[str, BrokerSymbolConfig]


class RuntimeSettings(BaseModel):
    massive_api_key: str = ""
    massive_base_url: str = "https://api.massive.com"
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_default_model: str = "openai/gpt-oss-120b"
    groq_byok_mode: bool = False
    database_url: str = ""
    cors_origins: str = ""
    allow_vercel_previews: bool = True
    api_host: str = "127.0.0.1"
    api_port: int = 8000

    @property
    def has_massive_key(self) -> bool:
        return bool(self.massive_api_key.strip())

    @property
    def has_groq_key(self) -> bool:
        return bool(self.groq_api_key.strip())

    @property
    def has_database_url(self) -> bool:
        return bool(self.database_url.strip())

    @property
    def parsed_cors_origins(self) -> list[str]:
        base = [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001",
        ]
        extras = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        seen: set[str] = set()
        out: list[str] = []
        for origin in base + extras:
            if origin not in seen:
                seen.add(origin)
                out.append(origin)
        return out


def _env_or_dotenv(name: str, default: str = "") -> str:
    """Read env var first, then fall back to live .env file so pasted keys work without restarting."""
    env_val = os.environ.get(name, "").strip()
    if env_val:
        return env_val
    if ENV_FILE.exists():
        file_vals = dotenv_values(ENV_FILE)
        val = str(file_vals.get(name) or "").strip()
        if val:
            return val
    return default


def _env_bool(name: str, default: bool = False) -> bool:
    raw = _env_or_dotenv(name, "true" if default else "false").lower()
    return raw in ("1", "true", "yes", "on")


def get_settings() -> RuntimeSettings:
    return RuntimeSettings(
        massive_api_key=_env_or_dotenv("MASSIVE_API_KEY", ""),
        massive_base_url=_env_or_dotenv("MASSIVE_BASE_URL", "https://api.massive.com").rstrip("/"),
        groq_api_key=_env_or_dotenv("GROQ_API_KEY", ""),
        groq_base_url=_env_or_dotenv(
            "GROQ_BASE_URL", "https://api.groq.com/openai/v1"
        ).rstrip("/"),
        groq_default_model=_env_or_dotenv("GROQ_DEFAULT_MODEL", "openai/gpt-oss-120b")
        or "openai/gpt-oss-120b",
        groq_byok_mode=_env_bool("GROQ_BYOK_MODE", default=False),
        database_url=_env_or_dotenv("DATABASE_URL", ""),
        cors_origins=_env_or_dotenv("CORS_ORIGINS", ""),
        allow_vercel_previews=_env_bool("ALLOW_VERCEL_PREVIEWS", default=True),
        api_host=_env_or_dotenv("QUANT_API_HOST", "127.0.0.1"),
        api_port=int(_env_or_dotenv("PORT", _env_or_dotenv("QUANT_API_PORT", "8000"))),
    )


@lru_cache(maxsize=1)
def load_symbols_config(config_path: Path | None = None) -> SymbolsFileConfig:
    path = config_path or (CONFIG_DIR / "symbols.json")
    raw: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return SymbolsFileConfig.model_validate(raw)


@lru_cache(maxsize=1)
def load_broker_config(config_path: Path | None = None) -> BrokerFileConfig:
    path = config_path or (CONFIG_DIR / "broker.json")
    raw: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return BrokerFileConfig.model_validate(raw)


def symbol_storage_name(symbol: str) -> str:
    """Return a filesystem-safe directory name while preserving readability."""
    return symbol.strip()
