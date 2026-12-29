"""Tests for Massive data client, synthetic fixtures, Parquet cache dedup, incremental fetch, and resampling."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

import polars as pl
import pytest

from backend.config import load_symbols_config
from backend.data.cache import ParquetBarCache, compute_data_hash, resample_from_1m
from backend.data.massive_client import (
    CANONICAL_COLUMNS,
    CANONICAL_SCHEMA,
    FetchResult,
    MassiveClient,
    build_imm_contract_schedule,
    generate_synthetic_1m_bars,
)


class _SpyMassiveClient(MassiveClient):
    """Spy client wrapping deterministic synthetic bars to verify incremental fetch calls."""

    def __init__(self) -> None:
        super().__init__()
        self.fetch_calls: list[tuple[str, datetime, datetime]] = []

    def fetch_1m_bars(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        dry_run: bool = False,
        seed: int = 42,
    ) -> FetchResult:
        self.fetch_calls.append((symbol, start_utc, end_utc))
        return generate_synthetic_1m_bars(symbol, start_utc, end_utc, seed=seed)


def test_canonical_schema_and_utc_timestamps() -> None:
    start = datetime(2025, 1, 6, 14, 0, tzinfo=timezone.utc)
    end = datetime(2025, 1, 6, 15, 0, tzinfo=timezone.utc)

    res = generate_synthetic_1m_bars("XAUUSD", start, end, seed=7)
    assert res.data_source == "synthetic"
    assert res.df.columns == CANONICAL_COLUMNS
    assert res.df.schema["timestamp_utc"] == pl.Datetime(time_unit="ms", time_zone="UTC")
    assert res.df.height == 60
    assert (res.df["high"] >= res.df["open"]).all()
    assert (res.df["high"] >= res.df["close"]).all()
    assert (res.df["low"] <= res.df["open"]).all()
    assert (res.df["low"] <= res.df["close"]).all()


def test_all_six_universe_symbols_and_volume_semantics() -> None:
    cfg = load_symbols_config().symbols
    symbols = list(cfg.keys())
    assert set(symbols) == {"XAUUSD", "GBPJPY", "USDCHF", "NQ", "S&P", "BTCUSD"}

    # Monday 14:30-15:00 UTC is inside NY RTH (09:30-10:00 EST)
    start = datetime(2025, 1, 6, 14, 30, tzinfo=timezone.utc)
    end = datetime(2025, 1, 6, 15, 0, tzinfo=timezone.utc)
    for sym in symbols:
        res = generate_synthetic_1m_bars(sym, start, end)
        assert res.df.height > 0, f"Expected bars for {sym}"
        if cfg[sym].volume_semantics == "index_no_volume":
            assert (res.df["volume"] == 0.0).all()
        else:
            assert (res.df["volume"] > 0.0).all()


def test_parquet_cache_deduplication(tmp_path: Path) -> None:
    cache = ParquetBarCache(base_dir=tmp_path)
    t0 = datetime(2025, 2, 3, 10, 0, tzinfo=timezone.utc)
    df1 = pl.DataFrame(
        {
            "timestamp_utc": [t0, t0 + timedelta(minutes=1), t0 + timedelta(minutes=2)],
            "open": [100.0, 101.0, 102.0],
            "high": [101.0, 102.0, 103.0],
            "low": [99.5, 100.5, 101.5],
            "close": [100.5, 101.5, 102.5],
            "volume": [10.0, 20.0, 30.0],
            "spread_bps": [1.5, 1.5, 1.5],
        },
        schema=CANONICAL_SCHEMA,
    )
    # Overlap on t0+1m and t0+2m with updated close, plus one new bar at t0+3m
    df2 = pl.DataFrame(
        {
            "timestamp_utc": [
                t0 + timedelta(minutes=1),
                t0 + timedelta(minutes=2),
                t0 + timedelta(minutes=3),
            ],
            "open": [101.0, 102.0, 103.0],
            "high": [102.0, 103.0, 104.0],
            "low": [100.5, 101.5, 102.5],
            "close": [101.75, 102.75, 103.5],
            "volume": [25.0, 35.0, 40.0],
            "spread_bps": [1.5, 1.5, 1.5],
        },
        schema=CANONICAL_SCHEMA,
    )

    added1 = cache.write_bars("XAUUSD", "1m", df1, data_source="synthetic")
    added2 = cache.write_bars("XAUUSD", "1m", df2, data_source="synthetic")
    assert added1 == 3
    assert added2 == 1

    loaded = cache.load_bars("XAUUSD", "1m")
    assert loaded.height == 4
    assert loaded["timestamp_utc"].n_unique() == 4
    # Updated value kept on dedup
    assert loaded.filter(pl.col("timestamp_utc") == t0 + timedelta(minutes=1))["close"][0] == pytest.approx(101.75)


def test_incremental_fetch_skips_cached_ranges(tmp_path: Path) -> None:
    cache = ParquetBarCache(base_dir=tmp_path)
    spy = _SpyMassiveClient()

    day1_start = datetime(2025, 3, 3, 14, 0, tzinfo=timezone.utc)
    day1_end = datetime(2025, 3, 3, 16, 0, tzinfo=timezone.utc)

    # First ingest fetches full range
    s1 = cache.ingest_symbol("BTCUSD", day1_start, day1_end, dry_run=True, client=spy)
    assert not s1.skipped_cached
    assert len(spy.fetch_calls) == 1
    assert s1.total_bars_1m == 120
    assert s1.data_source == "synthetic"

    # Identical second ingest skips fetching completely
    s2 = cache.ingest_symbol("BTCUSD", day1_start, day1_end, dry_run=True, client=spy)
    assert s2.skipped_cached
    assert len(spy.fetch_calls) == 1
    assert s2.bars_added_1m == 0
    assert s2.data_hash == s1.data_hash

    # Extended window fetches only missing head & tail sub-ranges
    ext_start = datetime(2025, 3, 3, 13, 0, tzinfo=timezone.utc)
    ext_end = datetime(2025, 3, 3, 17, 0, tzinfo=timezone.utc)
    s3 = cache.ingest_symbol("BTCUSD", ext_start, ext_end, dry_run=True, client=spy)
    assert not s3.skipped_cached
    assert len(spy.fetch_calls) == 3  # 1 initial + 1 head + 1 tail
    assert spy.fetch_calls[1] == ("BTCUSD", ext_start, day1_start)
    assert spy.fetch_calls[2] == ("BTCUSD", day1_end, ext_end)
    assert s3.total_bars_1m == 240
    assert cache.load_bars("BTCUSD", "15m").height == 16
    assert cache.load_bars("BTCUSD", "1h").height == 4


def test_resample_never_invents_gap_bars() -> None:
    # 5 bars in 10:00..10:04, then a 2-hour market gap, then 5 bars in 12:00..12:04
    t_a = datetime(2025, 4, 1, 10, 0, tzinfo=timezone.utc)
    t_b = datetime(2025, 4, 1, 12, 0, tzinfo=timezone.utc)
    ts = [t_a + timedelta(minutes=i) for i in range(5)] + [
        t_b + timedelta(minutes=i) for i in range(5)
    ]
    df_1m = pl.DataFrame(
        {
            "timestamp_utc": ts,
            "open": [100.0 + i for i in range(10)],
            "high": [101.0 + i for i in range(10)],
            "low": [99.0 + i for i in range(10)],
            "close": [100.5 + i for i in range(10)],
            "volume": [10.0] * 10,
            "spread_bps": [1.0] * 10,
        },
        schema=CANONICAL_SCHEMA,
    )
    df_15m = resample_from_1m(df_1m, "15m")
    # Must contain ONLY 2 buckets (10:00 and 12:00) — never fabricated bars in between
    assert df_15m.height == 2
    assert df_15m["timestamp_utc"].to_list() == [t_a, t_b]
    assert df_15m["volume"].to_list() == [50.0, 50.0]
    assert compute_data_hash(df_15m) == compute_data_hash(df_15m)


def test_nq_imm_continuous_roll_schedule() -> None:
    start = datetime(2024, 1, 1, tzinfo=timezone.utc)
    end = datetime(2025, 12, 31, tzinfo=timezone.utc)
    schedule = build_imm_contract_schedule("NQ", start, end)
    assert len(schedule) >= 8
    assert all(seg["contract"].startswith("NQ") for seg in schedule)
    assert all(seg["roll_rule"] == "5_business_days_before_third_friday" for seg in schedule)
