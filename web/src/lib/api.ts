import type {
  AgentTurnResponse,
  AiModelsResponse,
  AuthSessionResponse,
  AuthUser,
  DraftStrategyResponse,
  ExhaustedQuotaError,
  ExtractedPdfPaper,
  HealthResponse,
  PropFirmConfig,
  PropFirmEvaluationResult,
  RunDetail,
  RunListItem,
  RunMetrics,
  StrategyChatResponse,
  StrategySpec,
  Timeframe,
  WorkbenchConfig,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://127.0.0.1:8000";

export const GROQ_BYOK_STORAGE_KEY = "quantbench_user_groq_api_key";
export const GROQ_CONSOLE_KEYS_URL = "https://console.groq.com/keys";
export const AUTH_TOKEN_STORAGE_KEY = "quantbench_auth_token";

export function getStoredAuthToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setStoredAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = token.trim();
    if (cleaned) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export function clearStoredAuthToken(): void {
  setStoredAuthToken("");
}

export function getStoredGroqApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(GROQ_BYOK_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setStoredGroqApiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = key.trim();
    if (cleaned) {
      window.localStorage.setItem(GROQ_BYOK_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(GROQ_BYOK_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function clearStoredGroqApiKey(): void {
  setStoredGroqApiKey("");
}

export class ApiMissingKeyError extends Error {
  public readonly status: number;
  public readonly keyUrl: string;

  constructor(detail: string, keyUrl: string = GROQ_CONSOLE_KEYS_URL) {
    super(detail);
    this.name = "ApiMissingKeyError";
    this.status = 401;
    this.keyUrl = keyUrl;
  }
}

export class ApiRateLimitError extends Error {
  public readonly status: number;
  public readonly payload: ExhaustedQuotaError;

  constructor(status: number, payload: ExhaustedQuotaError) {
    super(payload.detail);
    this.name = "ApiRateLimitError";
    this.status = status;
    this.payload = payload;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const userGroqKey = getStoredGroqApiKey();
  const authToken = getStoredAuthToken();
  const isGet = !init?.method || init.method.toUpperCase() === "GET";
  const maxAttempts = isGet ? 2 : 1;

  let res: Response | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(userGroqKey ? { "X-Groq-Api-Key": userGroqKey } : {}),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(init?.headers ?? {}),
        },
        cache: "no-store",
      });
      if (isGet && res.status >= 502 && res.status <= 504 && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      break;
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new Error(
        `Could not reach the QuantBench API (${API_BASE}). If the Render free-tier backend was waking up or restarting, wait 15–30 seconds and click retry.`
      );
    }
  }

  if (!res) {
    throw new Error(`No response received from QuantBench API (${API_BASE}).`);
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as Record<string, unknown>;
      if (res.status === 401 && body.code === "MISSING_GROQ_API_KEY") {
        throw new ApiMissingKeyError(
          String(
            body.detail ||
              "Please paste your own Groq API key to chat with the Strategy Agent."
          ),
          typeof body.key_url === "string" ? body.key_url : GROQ_CONSOLE_KEYS_URL
        );
      }
      if (res.status === 429 && body.code === "ALL_MODELS_EXHAUSTED") {
        throw new ApiRateLimitError(429, {
          exhaustedAll: true,
          detail: String(body.detail || "All Groq free-tier models reached their daily cap."),
          code: "ALL_MODELS_EXHAUSTED",
          earliest_reset_utc:
            typeof body.earliest_reset_utc === "string" ? body.earliest_reset_utc : null,
          rate_limits: body.rate_limits as ExhaustedQuotaError["rate_limits"],
        });
      }
      if (typeof body.detail === "string" && body.detail) {
        detail = body.detail;
      } else if (Array.isArray(body.detail) && body.detail.length > 0) {
        const formatted = body.detail
          .slice(0, 3)
          .map((item) => {
            if (typeof item === "string") return item;
            if (item && typeof item === "object") {
              const rec = item as { loc?: unknown[]; msg?: unknown };
              const loc = Array.isArray(rec.loc)
                ? rec.loc
                    .filter((part) => part !== "body")
                    .map(String)
                    .join(".")
                : "";
              const msg = typeof rec.msg === "string" ? rec.msg : JSON.stringify(item);
              return loc ? `${loc}: ${msg}` : msg;
            }
            return String(item);
          })
          .join("; ");
        if (formatted) {
          detail = `Validation error (${res.status}): ${formatted}`;
        }
      }
    } catch (err) {
      if (err instanceof ApiRateLimitError || err instanceof ApiMissingKeyError) throw err;
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/health");
}

export function fetchConfig(): Promise<WorkbenchConfig> {
  return apiFetch<WorkbenchConfig>("/api/config");
}

export function fetchAiModels(): Promise<AiModelsResponse> {
  return apiFetch<AiModelsResponse>("/api/ai/models");
}

export function fetchRuns(symbol?: string): Promise<{ runs: RunListItem[] }> {
  const qs = symbol ? `?symbol=${encodeURIComponent(symbol)}` : "";
  return apiFetch<{ runs: RunListItem[] }>(`/api/runs${qs}`);
}

export function fetchRunDetail(
  runId: string,
  chartTimeframe?: Timeframe,
  fullHistory: boolean = true
): Promise<RunDetail> {
  const params = new URLSearchParams();
  if (chartTimeframe) {
    params.set("chart_timeframe", chartTimeframe);
  }
  if (fullHistory) {
    params.set("full_history", "true");
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<RunDetail>(`/api/runs/${encodeURIComponent(runId)}${qs}`);
}

export function evaluatePropFirmApi(
  runId: string,
  config: PropFirmConfig
): Promise<PropFirmEvaluationResult> {
  return apiFetch<PropFirmEvaluationResult>("/api/prop-firm/evaluate", {
    method: "POST",
    body: JSON.stringify({ run_id: runId, config }),
  });
}

export interface BacktestPayload {
  symbol: string;
  timeframe: Timeframe;
  strategy_name: string;
  lookback_days: number;
  dry_run: boolean;
  broker_override: {
    leverage: number;
    spread_bps: number;
    slippage_bps: number;
    commission_per_lot_usd: number;
    commission_bps: number;
    swap_enabled: boolean;
    risk_per_trade_pct: number;
    daily_drawdown_lockout_pct: number;
    max_overall_drawdown_pct: number | null;
    trailing_drawdown: boolean;
    daily_drawdown_basis: "equity" | "balance";
    max_lot_size: number | null;
    max_daily_trades: number | null;
    session_filter_enabled: boolean;
  };
}

export function runBacktestApi(
  payload: BacktestPayload
): Promise<{ run_id: string; metrics: RunMetrics }> {
  return apiFetch<{ run_id: string; metrics: RunMetrics }>("/api/backtest", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface WalkForwardPayload {
  symbol: string;
  timeframe: Timeframe;
  strategy_name: string;
  lookback_days: number;
  train_days: number;
  test_days: number;
  step_days: number;
  embargo_days: number;
  dry_run: boolean;
  broker_override: BacktestPayload["broker_override"];
}

export function runWalkForwardApi(
  payload: WalkForwardPayload
): Promise<{ run_id: string }> {
  return apiFetch<{ run_id: string }>("/api/walk-forward", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function draftStrategyApi(
  prompt: string,
  model?: string,
  autoFallback: boolean = true
): Promise<DraftStrategyResponse> {
  return apiFetch<DraftStrategyResponse>("/api/ai/draft", {
    method: "POST",
    body: JSON.stringify({
      prompt,
      model: model || null,
      auto_fallback: autoFallback,
    }),
  });
}

export function registerStrategyApi(
  spec: StrategySpec,
  pythonCode: string
): Promise<{ registered: boolean; name: string }> {
  return apiFetch<{ registered: boolean; name: string }>("/api/ai/register", {
    method: "POST",
    body: JSON.stringify({ spec, python_code: pythonCode }),
  });
}

export function chatStrategyApi(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  context: Record<string, unknown>,
  model?: string,
  autoFallback: boolean = true
): Promise<StrategyChatResponse> {
  return apiFetch<StrategyChatResponse>("/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({
      messages,
      context,
      model: model || null,
      auto_fallback: autoFallback,
    }),
  });
}

export interface AgentTurnPayload {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  context: Record<string, unknown>;
  model?: string;
  auto_fallback?: boolean;
  auto_backtest?: boolean;
  symbol: string;
  timeframe: Timeframe;
  lookback_days: number;
  dry_run: boolean;
  broker_override: BacktestPayload["broker_override"];
}

export function agentTurnApi(payload: AgentTurnPayload): Promise<AgentTurnResponse> {
  return apiFetch<AgentTurnResponse>("/api/ai/agent", {
    method: "POST",
    body: JSON.stringify({
      messages: payload.messages,
      context: payload.context,
      model: payload.model || null,
      auto_fallback: payload.auto_fallback ?? true,
      auto_backtest: payload.auto_backtest ?? true,
      symbol: payload.symbol,
      timeframe: payload.timeframe,
      lookback_days: payload.lookback_days,
      dry_run: payload.dry_run,
      broker_override: payload.broker_override,
    }),
  });
}

export function registerAccountApi(
  email: string,
  password: string,
  fullName: string
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, full_name: fullName }),
  });
}

export function loginAccountApi(
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function fetchCurrentUserApi(): Promise<{ authenticated: boolean; user: AuthUser }> {
  return apiFetch<{ authenticated: boolean; user: AuthUser }>("/api/auth/me");
}

export function logoutAccountApi(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const b64 = result.includes(",") ? result.split(",")[1] || "" : result;
      resolve(b64);
    };
    reader.onerror = () => reject(new Error("Could not read PDF file from disk."));
    reader.readAsDataURL(file);
  });
}

/**
 * Extract readable text & detected strategy sections from an uploaded PDF paper.
 * Uses the same-origin Next.js serverless route (`/api/extract-pdf`) first for instant
 * extraction with zero cold-start delay, falling back to FastAPI `/api/ai/extract-pdf`.
 */
export async function extractPdfPaperApi(file: File): Promise<ExtractedPdfPaper> {
  try {
    const form = new FormData();
    form.append("file", file);
    const localRes = await fetch("/api/extract-pdf", {
      method: "POST",
      body: form,
      cache: "no-store",
    });
    if (localRes.ok) {
      return (await localRes.json()) as ExtractedPdfPaper;
    }
    const errBody = (await localRes.json().catch(() => ({}))) as { detail?: string };
    if (localRes.status === 400 && errBody.detail) {
      throw new Error(errBody.detail);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes("PDF") ||
        err.message.includes("selectable text") ||
        err.message.includes("15 MB") ||
        err.message.includes("empty"))
    ) {
      throw err;
    }
  }

  // Fallback to FastAPI backend extractor
  const b64 = await fileToBase64(file);
  return apiFetch<ExtractedPdfPaper>("/api/ai/extract-pdf", {
    method: "POST",
    body: JSON.stringify({
      filename: file.name || "strategy.pdf",
      content_base64: b64,
    }),
  });
}
