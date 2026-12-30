# Deploying QuantBench (Vercel + Neon + FastAPI)

QuantBench is configured for **Bring Your Own Groq API Key (BYOK)** in cloud deployments:
- Visitors enter their own free Groq API key (`https://console.groq.com/keys`) in the Workbench UI.
- Keys stay in the visitor's browser `localStorage` and are forwarded per request via the `X-Groq-Api-Key` header (never stored or logged on the server).
- If a user starts chatting without pasting a key, the UI prompts them inline with a **`Get your own API key:`** link, focuses the key input, and auto-sends their prompt once saved.

---

## Step 1 — Create a Neon PostgreSQL Database

1. Go to [Neon Console](https://console.neon.tech) and create a new project (`quantbench`).
2. Copy the **Pooled Connection String** (`postgresql://...?sslmode=require`).
3. Keep this ready as `DATABASE_URL` for Step 2. QuantBench automatically creates the `quantbench_runs` and `quantbench_strategies` tables on startup.

---

## Step 2 — Deploy the FastAPI Backend (Render or Railway)

### Option A: Render (using `render.yaml` Blueprint)
1. Go to [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint**.
2. Connect your GitHub repo (`Farhan69420/quantbench`). Render detects [`render.yaml`](../render.yaml) and [`Dockerfile`](../Dockerfile) automatically.
3. Fill in the prompted environment variables:
   - `GROQ_BYOK_MODE`: `true` *(pre-filled)*
   - `DATABASE_URL`: your Neon Postgres connection string from Step 1
   - `MASSIVE_API_KEY`: *(optional)* your Massive API key for live 2-year market data (works with synthetic bars if omitted)
   - `CORS_ORIGINS`: your final Vercel URL (e.g., `https://quantbench.vercel.app`) — `ALLOW_VERCEL_PREVIEWS=true` already permits `*.vercel.app` preview URLs.
4. Deploy and copy your live backend URL (e.g., `https://quantbench-api.onrender.com`).
5. Verify health at `https://quantbench-api.onrender.com/api/health` — confirm `"status": "ok"`, `"byok_mode": true`, and `"neon_connected": true`.

### Option B: Railway
1. Create a new project in [Railway](https://railway.app) → **Deploy from GitHub repo** (`Farhan69420/quantbench`).
2. Railway automatically builds using the root [`Dockerfile`](../Dockerfile).
3. Add the same environment variables (`GROQ_BYOK_MODE=true`, `DATABASE_URL`, `MASSIVE_API_KEY`, `CORS_ORIGINS`, `ALLOW_VERCEL_PREVIEWS=true`) and generate a public domain.

---

## Step 3 — Deploy the Next.js Frontend on Vercel

1. Go to [Vercel](https://vercel.com/new) (or use the Vercel plugin in Antigravity) and import `Farhan69420/quantbench`.
2. Set **Root Directory** to `web`.
3. Add one Environment Variable:
   - `NEXT_PUBLIC_API_URL` = your FastAPI URL from Step 2 (e.g., `https://quantbench-api.onrender.com` — no trailing slash).
4. Click **Deploy**.
5. Once live, copy the production Vercel URL (e.g., `https://quantbench.vercel.app`) into `CORS_ORIGINS` on your FastAPI host if you are using a custom domain.
