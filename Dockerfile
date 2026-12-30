# QuantBench FastAPI Backend (Deployable on Render, Railway, or Fly.io)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    GROQ_BYOK_MODE=true \
    PORT=8000

WORKDIR /app

# Install Python package and dependencies first for layer caching
COPY pyproject.toml ./
COPY backend ./backend

RUN pip install --upgrade pip && pip install .

# Create runtime directories for Parquet cache, runs, and generated strategies
RUN mkdir -p /app/data/parquet /app/runs /app/backend/strategies/generated

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
