"""Partitioned Parquet cache with deduplication, incremental fetch, and local resampling."""

from __future__ import annotations

import hashlib
import json
import shutil
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Sequence

import duckdb
import polars as pl

from backend.config import DATA_PARQUET_DIR, symbol_storage_name
from backend.data.massive_client import (
    CANONICAL_COLUMNS,
    CANONICAL_SCHEMA,
    MassiveClient,
    empty_bars_df,
)

TIMEFRAME_TO_POLARS_EVERY: dict[str, str] = {
    "1m": "1m",
    "5m": "5m",
    "15m": "15m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
}


@dataclass(frozen=True)
class IngestSummary:
    symbol: str
    timeframe: str
    derived_timeframes: list[str]
    data_source: str
    requested_start_utc: str
    requested_end_utc: str
    fetched_ranges: list[tuple[str, str]]
    skipped_cached: bool
    bars_added_1m: int
    total_bars_1m: int
    data_hash: str
    warnings: list[str]


def validate_bars_df(df: pl.DataFrame) -> pl.DataFrame:
    """Ensure canonical column order, dtypes, timezone-aware UTC timestamps, sorted & deduplicated."""
    missing = [col for col in CANONICAL_COLUMNS if col not in df.columns]
    if missing:
        raise ValueError(f"Missing canonical bar columns: {missing}")

    ts_dtype = df.schema["timestamp_utc"]
    if not isinstance(ts_dtype, pl.Datetime) or ts_dtype.time_zone != "UTC":
        raise ValueError(f"timestamp_utc must be timezone-aware UTC Datetime, got {ts_dtype}")

    normalized = df.select(
        [
            pl.col("timestamp_utc").cast(pl.Datetime(time_unit="ms", time_zone="UTC")),
            pl.col("open").cast(pl.Float64),
            pl.col("high").cast(pl.Float64),
            pl.col("low").cast(pl.Float64),
            pl.col("close").cast(pl.Float64),
            pl.col("volume").cast(pl.Float64),
            pl.col("spread_bps").cast(pl.Float64),
        ]
    )
    return normalized.unique(subset=["timestamp_utc"], keep="last").sort("timestamp_utc")


def resample_bars(df_base: pl.DataFrame, target_timeframe: str) -> pl.DataFrame:
    """Derive higher OHLCV timeframes (5m, 15m, 1h) locally without inventing gap bars."""
    if target_timeframe not in TIMEFRAME_TO_POLARS_EVERY:
        raise ValueError(f"Unsupported timeframe: {target_timeframe}")
    if df_base.height == 0:
        return empty_bars_df()

    df_clean = validate_bars_df(df_base)
    every = TIMEFRAME_TO_POLARS_EVERY[target_timeframe]
    resampled = (
        df_clean.group_by_dynamic(
            index_column="timestamp_utc",
            every=every,
            closed="left",
            label="left",
        )
        .agg(
            [
                pl.col("open").first().alias("open"),
                pl.col("high").max().alias("high"),
                pl.col("low").min().alias("low"),
                pl.col("close").last().alias("close"),
                pl.col("volume").sum().alias("volume"),
                pl.col("spread_bps").mean().alias("spread_bps"),
            ]
        )
        .sort("timestamp_utc")
    )
    return validate_bars_df(resampled)


def resample_from_1m(df_1m: pl.DataFrame, target_timeframe: str) -> pl.DataFrame:
    """Derive 5m, 15m, or 1h OHLCV bars locally from 1m bars without inventing gap bars."""
    if target_timeframe == "1m":
        return validate_bars_df(df_1m)
    return resample_bars(df_1m, target_timeframe)


def compute_data_hash(df: pl.DataFrame) -> str:
    """Compute a deterministic SHA-256 fingerprint over a bar DataFrame."""
    if df.height == 0:
        return hashlib.sha256(b"empty").hexdigest()
    hasher = hashlib.sha256()
    # Use deterministic CSV serialization of rounded values + UTC timestamps
    buf = df.select(
        [
            pl.col("timestamp_utc").dt.epoch("ms").alias("ts"),
            pl.col("open").round(8),
            pl.col("high").round(8),
            pl.col("low").round(8),
            pl.col("close").round(8),
            pl.col("volume").round(6),
            pl.col("spread_bps").round(4),
        ]
    ).write_csv()
    hasher.update(buf.encode("utf-8"))
    return hasher.hexdigest()


class ParquetBarCache:
    """Manages partitioned Parquet bar storage under data/parquet/{symbol}/{timeframe}/."""

    def __init__(self, base_dir: Path | None = None) -> None:
        self.base_dir = Path(base_dir) if base_dir is not None else DATA_PARQUET_DIR
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def timeframe_dir(self, symbol: str, timeframe: str) -> Path:
        path = self.base_dir / symbol_storage_name(symbol) / timeframe
        path.mkdir(parents=True, exist_ok=True)
        return path

    def metadata_path(self, symbol: str) -> Path:
        path = self.base_dir / symbol_storage_name(symbol)
        path.mkdir(parents=True, exist_ok=True)
        return path / "_metadata.json"

    def _read_metadata(self, symbol: str) -> dict[str, Any]:
        meta_file = self.metadata_path(symbol)
        if not meta_file.exists():
            return {}
        return json.loads(meta_file.read_text(encoding="utf-8"))

    def _write_metadata(self, symbol: str, meta: dict[str, Any]) -> None:
        self.metadata_path(symbol).write_text(json.dumps(meta, indent=2), encoding="utf-8")

    def get_data_source(self, symbol: str) -> str:
        meta = self._read_metadata(symbol)
        return str(meta.get("data_source", "unknown"))

    def list_partition_files(self, symbol: str, timeframe: str) -> list[Path]:
        tf_dir = self.base_dir / symbol_storage_name(symbol) / timeframe
        if not tf_dir.exists():
            return []
        return sorted(tf_dir.glob("*.parquet"))

    def write_bars(
        self,
        symbol: str,
        timeframe: str,
        df: pl.DataFrame,
        data_source: str,
    ) -> int:
        """Merge and deduplicate bars into monthly Parquet partitions. Returns net bars added."""
        clean = validate_bars_df(df)
        if clean.height == 0:
            return 0

        tf_dir = self.timeframe_dir(symbol, timeframe)
        with_ym = clean.with_columns(
            pl.col("timestamp_utc").dt.strftime("%Y-%m").alias("_ym")
        )

        net_added = 0
        for (ym,), part_df in with_ym.group_by(["_ym"], maintain_order=True):
            part_clean = part_df.drop("_ym")
            part_file = tf_dir / f"{ym}.parquet"
            if part_file.exists():
                existing = validate_bars_df(pl.read_parquet(part_file))
                before_count = existing.height
                merged = (
                    pl.concat([existing, part_clean])
                    .unique(subset=["timestamp_utc"], keep="last")
                    .sort("timestamp_utc")
                )
                net_added += max(0, merged.height - before_count)
                merged.write_parquet(part_file, compression="zstd")
            else:
                part_clean.write_parquet(part_file, compression="zstd")
                net_added += part_clean.height

        meta = self._read_metadata(symbol)
        sources = set(meta.get("data_sources_seen", []))
        sources.add(data_source)
        # Never label mixed or synthetic data as purely real
        if len(sources) == 1:
            effective_source = next(iter(sources))
        elif all(src.startswith("massive_") for src in sources):
            effective_source = data_source
        else:
            effective_source = "mixed_with_synthetic"
        meta.update(
            {
                "symbol": symbol,
                "data_source": effective_source,
                "data_sources_seen": sorted(sources),
                "last_updated_utc": datetime.now(timezone.utc).isoformat(),
            }
        )
        self._write_metadata(symbol, meta)
        return net_added

    def get_cached_bounds(self, symbol: str, timeframe: str = "1m") -> tuple[datetime, datetime] | None:
        """Return (min_timestamp_utc, max_timestamp_utc) currently stored in Parquet, or None."""
        files = self.list_partition_files(symbol, timeframe)
        if not files:
            return None

        glob_pattern = str(self.base_dir / symbol_storage_name(symbol) / timeframe / "*.parquet")
        con = duckdb.connect()
        try:
            row = con.execute(
                "SELECT MIN(timestamp_utc), MAX(timestamp_utc) FROM read_parquet(?)",
                [glob_pattern],
            ).fetchone()
        finally:
            con.close()

        if row is None or row[0] is None or row[1] is None:
            return None

        min_ts, max_ts = row[0], row[1]
        if min_ts.tzinfo is None:
            min_ts = min_ts.replace(tzinfo=timezone.utc)
        else:
            min_ts = min_ts.astimezone(timezone.utc)
        if max_ts.tzinfo is None:
            max_ts = max_ts.replace(tzinfo=timezone.utc)
        else:
            max_ts = max_ts.astimezone(timezone.utc)
        return (min_ts, max_ts)

    def _record_requested_coverage(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
    ) -> None:
        """Track ingested request intervals so weekend/holiday boundaries don't force redundant fetches."""
        meta = self._read_metadata(symbol)
        intervals: list[tuple[datetime, datetime]] = []
        for item in meta.get("covered_ranges_utc", []):
            intervals.append(
                (
                    datetime.fromisoformat(item[0]).astimezone(timezone.utc),
                    datetime.fromisoformat(item[1]).astimezone(timezone.utc),
                )
            )
        intervals.append((start_utc, end_utc))
        intervals.sort(key=lambda pair: pair[0])

        merged: list[tuple[datetime, datetime]] = []
        for s, e in intervals:
            if not merged or s > merged[-1][1] + timedelta(minutes=1):
                merged.append((s, e))
            else:
                merged[-1] = (merged[-1][0], max(merged[-1][1], e))

        meta["covered_ranges_utc"] = [[s.isoformat(), e.isoformat()] for s, e in merged]
        self._write_metadata(symbol, meta)

    def compute_missing_ranges(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        timeframe: str = "1m",
    ) -> list[tuple[datetime, datetime]]:
        """Return sub-ranges of [start_utc, end_utc) not yet covered by local Parquet cache."""
        start_utc = start_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
        end_utc = end_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
        if end_utc <= start_utc:
            return []

        meta = self._read_metadata(symbol)
        covered: list[tuple[datetime, datetime]] = []
        for item in meta.get("covered_ranges_utc", []):
            covered.append(
                (
                    datetime.fromisoformat(item[0]).astimezone(timezone.utc),
                    datetime.fromisoformat(item[1]).astimezone(timezone.utc),
                )
            )

        if not covered:
            bounds = self.get_cached_bounds(symbol, timeframe)
            if bounds is None:
                return [(start_utc, end_utc)]
            covered = [(bounds[0], bounds[1] + timedelta(minutes=1))]

        covered.sort(key=lambda pair: pair[0])
        missing: list[tuple[datetime, datetime]] = []
        cursor = start_utc
        for cov_start, cov_end in covered:
            if cov_end <= cursor:
                continue
            if cov_start >= end_utc:
                break
            if cov_start > cursor:
                missing.append((cursor, min(cov_start, end_utc)))
            cursor = max(cursor, cov_end)
            if cursor >= end_utc:
                break
        if cursor < end_utc:
            missing.append((cursor, end_utc))
        return missing

    def load_bars(
        self,
        symbol: str,
        timeframe: str = "15m",
        start_utc: datetime | None = None,
        end_utc: datetime | None = None,
    ) -> pl.DataFrame:
        """Load cached bars for symbol/timeframe, optionally filtered to [start_utc, end_utc]."""
        files = self.list_partition_files(symbol, timeframe)
        if not files:
            return empty_bars_df()

        frames = [pl.read_parquet(f) for f in files]
        df = validate_bars_df(pl.concat(frames))
        if start_utc is not None:
            s = start_utc.astimezone(timezone.utc)
            df = df.filter(pl.col("timestamp_utc") >= pl.lit(s))
        if end_utc is not None:
            e = end_utc.astimezone(timezone.utc)
            df = df.filter(pl.col("timestamp_utc") <= pl.lit(e))
        return df

    def clear_symbol_cache(self, symbol: str) -> None:
        sym_dir = self.base_dir / symbol_storage_name(symbol)
        if sym_dir.exists():
            shutil.rmtree(sym_dir)

    def ingest_symbol(
        self,
        symbol: str,
        start_utc: datetime,
        end_utc: datetime,
        dry_run: bool = False,
        client: MassiveClient | None = None,
        base_timeframe: str = "1m",
        derive_timeframes: Sequence[str] | None = None,
        seed: int = 42,
        page_pause_seconds: float = 0.0,
        replace_synthetic_with_live: bool = True,
    ) -> IngestSummary:
        """Incrementally fetch missing base bars (1m or 5m), deduplicate into Parquet, and derive higher TFs."""
        if derive_timeframes is None:
            derive_timeframes = (
                ("15m", "1h", "4h", "1d")
                if base_timeframe == "5m"
                else ("5m", "15m", "1h", "4h", "1d")
            )

        start_utc = start_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
        end_utc = end_utc.astimezone(timezone.utc).replace(second=0, microsecond=0)
        active_client = client or MassiveClient()

        if (
            replace_synthetic_with_live
            and not dry_run
            and active_client.settings.has_massive_key
            and self.get_data_source(symbol) == "synthetic"
        ):
            self.clear_symbol_cache(symbol)

        missing_ranges = self.compute_missing_ranges(
            symbol, start_utc, end_utc, timeframe=base_timeframe
        )

        bars_added = 0
        fetched_ranges_iso: list[tuple[str, str]] = []
        warnings: list[str] = []
        last_source = self.get_data_source(symbol)

        if not missing_ranges:
            df_base_all = self.load_bars(symbol, base_timeframe, start_utc, end_utc)
            for tf in derive_timeframes:
                if not self.list_partition_files(symbol, tf) and df_base_all.height > 0:
                    derived_df = resample_bars(df_base_all, tf)
                    self.write_bars(symbol, tf, derived_df, data_source=last_source)
            return IngestSummary(
                symbol=symbol,
                timeframe=base_timeframe,
                derived_timeframes=list(derive_timeframes),
                data_source=last_source,
                requested_start_utc=start_utc.isoformat(),
                requested_end_utc=end_utc.isoformat(),
                fetched_ranges=[],
                skipped_cached=True,
                bars_added_1m=0,
                total_bars_1m=df_base_all.height,
                data_hash=compute_data_hash(df_base_all),
                warnings=[],
            )

        for rng_start, rng_end in missing_ranges:
            if base_timeframe == "1m":
                res = active_client.fetch_1m_bars(
                    symbol=symbol,
                    start_utc=rng_start,
                    end_utc=rng_end,
                    dry_run=dry_run,
                    seed=seed,
                )
            else:
                res = active_client.fetch_bars(
                    symbol=symbol,
                    start_utc=rng_start,
                    end_utc=rng_end,
                    timeframe=base_timeframe,
                    dry_run=dry_run,
                    seed=seed,
                    page_pause_seconds=page_pause_seconds,
                )
            last_source = res.data_source
            warnings.extend(res.warnings)
            fetched_ranges_iso.append((rng_start.isoformat(), rng_end.isoformat()))
            if res.df.height > 0:
                bars_added += self.write_bars(
                    symbol, base_timeframe, res.df, data_source=res.data_source
                )
            self._record_requested_coverage(symbol, rng_start, rng_end)

        df_base_range = self.load_bars(symbol, base_timeframe, start_utc, end_utc)
        for tf in derive_timeframes:
            if df_base_range.height > 0:
                derived_df = resample_bars(df_base_range, tf)
                self.write_bars(symbol, tf, derived_df, data_source=last_source)

        return IngestSummary(
            symbol=symbol,
            timeframe=base_timeframe,
            derived_timeframes=list(derive_timeframes),
            data_source=self.get_data_source(symbol),
            requested_start_utc=start_utc.isoformat(),
            requested_end_utc=end_utc.isoformat(),
            fetched_ranges=fetched_ranges_iso,
            skipped_cached=False,
            bars_added_1m=bars_added,
            total_bars_1m=df_base_range.height,
            data_hash=compute_data_hash(df_base_range),
            warnings=sorted(set(warnings)),
        )
