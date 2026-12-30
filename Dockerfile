# QuantBench FastAPI Backend (Deployable on Render, Railway, or Fly.io)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    POLARS_MAX_THREADS=2 \
    POLARS_SKIP_CPU_CHECK=1 \
    LIGHTWEIGHT_SMOKE_TEST=true \
    GROQ_BYOK_MODE=true \
    PORT=8000

WORKDIR /app

# Copy package metadata, symbol/broker configs, and backend source
COPY pyproject.toml ./
COPY config ./config
COPY backend ./backend

# Editable install keeps PROJECT_ROOT=/app so /app/config, /app/data, /app/runs resolve cleanly.
# Include [dev] so pytest is available for isolated AI strategy smoke checks.
RUN pip install --upgrade pip \
    && pip install --prefer-binary -e ".[dev]"

# Create runtime directories for Parquet cache, runs, and generated strategies
RUN mkdir -p /app/data/parquet /app/runs /app/backend/strategies/generated

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
