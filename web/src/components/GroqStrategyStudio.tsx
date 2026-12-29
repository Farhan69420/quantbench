"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUp,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Cpu,
  Globe,
  Lightbulb,
  Loader2,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Telescope,
  User,
  Wand2,
  X,
} from "lucide-react";
import {
  ApiRateLimitError,
  chatStrategyApi,
  draftStrategyApi,
  registerStrategyApi,
} from "@/lib/api";
import type {
  DraftStrategyResponse,
  GroqModelStatus,
  RunDetail,
} from "@/lib/types";

type StudioMode = "draft" | "chat";

interface StudioMessage {
  id: string;
  role: "user" | "assistant";
  mode: StudioMode;
  text: string;
  timestamp: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  fallbackReason?: string | null;
  draft?: DraftStrategyResponse;
  error?: string | null;
  registeredName?: string | null;
}

export interface StudioWorkbenchContext {
  symbol: string;
  timeframe: string;
  strategyName: string;
  spreadBps: number;
  commissionPerLot: number;
  riskPerTradePct: number;
  dailyLockoutPct: number;
  activeRun: RunDetail | null;
}

interface GroqStrategyStudioProps {
  groqConfigured: boolean;
  defaultModel: string;
  models: GroqModelStatus[];
  onModelsUpdated: (models: GroqModelStatus[]) => void;
  context: StudioWorkbenchContext;
  onRegistered: (strategyName: string, runImmediately?: boolean) => Promise<void> | void;
  expanded: boolean;
  onToggleExpanded: () => void;
}

const DEFAULT_FALLBACK_MODELS: GroqModelStatus[] = [
  {
    model_id: "openai/gpt-oss-120b",
    label: "GPT-OSS 120B",
    tier_role: "Primary • Strongest reasoning",
    rpm_limit: 10,
    rpd_limit: 100,
    tpm_limit: 8000,
    tpd_limit: 200000,
    remaining_requests: null,
    remaining_tokens: null,
    reset_requests: null,
    reset_tokens: null,
    exhausted: false,
    reset_at_utc: null,
    last_error: null,
    last_updated_utc: null,
  },
  {
    model_id: "qwen/qwen3.8-27b",
    label: "Qwen 3.8 27B",
    tier_role: "Coding & structured JSON",
    rpm_limit: 10,
    rpd_limit: 100,
    tpm_limit: 8000,
    tpd_limit: 200000,
    remaining_requests: null,
    remaining_tokens: null,
    reset_requests: null,
    reset_tokens: null,
    exhausted: false,
    reset_at_utc: null,
    last_error: null,
    last_updated_utc: null,
  },
  {
    model_id: "openai/gpt-oss-20b",
    label: "GPT-OSS 20B",
    tier_role: "Fast fallback",
    rpm_limit: 10,
    rpd_limit: 100,
    tpm_limit: 8000,
    tpd_limit: 200000,
    remaining_requests: null,
    remaining_tokens: null,
    reset_requests: null,
    reset_tokens: null,
    exhausted: false,
    reset_at_utc: null,
    last_error: null,
    last_updated_utc: null,
  },
];

function nowHHMM(): string {
  return new Date().toTimeString().slice(0, 5);
}

export default function GroqStrategyStudio({
  groqConfigured,
  defaultModel,
  models,
  onModelsUpdated,
  context,
  onRegistered,
  expanded,
  onToggleExpanded,
}: GroqStrategyStudioProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const modelPool = models.length > 0 ? models : DEFAULT_FALLBACK_MODELS;

  const [selectedModel, setSelectedModel] = useState<string>(
    defaultModel || "openai/gpt-oss-120b"
  );
  const [autoFallback, setAutoFallback] = useState<boolean>(true);
  const [showSettingsRow, setShowSettingsRow] = useState<boolean>(false);
  const [mode, setMode] = useState<StudioMode>("draft");
  const [input, setInput] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [expandedCodeIds, setExpandedCodeIds] = useState<Record<string, boolean>>({});
  const [dismissedChips, setDismissedChips] = useState<Record<string, boolean>>({});
  const [presetIdx, setPresetIdx] = useState<number>(0);

  const [lastModelUsed, setLastModelUsed] = useState<string>(
    defaultModel || "openai/gpt-oss-120b"
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [exhaustedBanner, setExhaustedBanner] = useState<{
    detail: string;
    earliestResetUtc: string | null;
  } | null>(null);

  const [messages, setMessages] = useState<StudioMessage[]>([]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, busy]);

  const activeQuotaModel = useMemo(() => {
    return (
      modelPool.find((m) => m.model_id === lastModelUsed) ??
      modelPool.find((m) => m.model_id === selectedModel) ??
      modelPool[0]
    );
  }, [modelPool, lastModelUsed, selectedModel]);

  const allExhausted = useMemo(
    () => modelPool.length > 0 && modelPool.every((m) => m.exhausted),
    [modelPool]
  );

  const quickPresets = useMemo(
    () => [
      {
        label: `${context.symbol} 20-Bar Breakout`,
        mode: "draft" as const,
        prompt: `Generate a 20-bar Donchian breakout strategy for ${context.symbol} (${context.timeframe}) with protective opposite-channel stop and 2.2R target.`,
      },
      {
        label: "RSI Pullback Trend",
        mode: "draft" as const,
        prompt: `Draft an RSI(14) pullback strategy with EMA(50) trend filter and 1.5x ATR stop-loss tuned for ${context.symbol}.`,
      },
      {
        label: "Volatility Squeeze ORB",
        mode: "draft" as const,
        prompt: `Build a volatility contraction breakout on ${context.symbol} (${context.timeframe}) with ATR stop-loss and 2.0R take-profit.`,
      },
      {
        label: "Diagnose Active Run",
        mode: "chat" as const,
        prompt: `Analyze my current ${context.symbol} (${context.timeframe}) ${context.strategyName} run metrics and recommend concrete risk or entry improvements.`,
      },
    ],
    [context.symbol, context.timeframe, context.strategyName]
  );

  const buildContextPayload = (): Record<string, unknown> => ({
    symbol: context.symbol,
    timeframe: context.timeframe,
    active_strategy: context.strategyName,
    spread_bps: context.spreadBps,
    commission_per_lot_usd: context.commissionPerLot,
    risk_per_trade_pct: context.riskPerTradePct,
    daily_lockout_pct: context.dailyLockoutPct,
    active_run_metrics: context.activeRun
      ? {
          run_type: context.activeRun.metadata.run_type,
          total_return_pct: context.activeRun.metrics.total_return_pct,
          sharpe_ratio: context.activeRun.metrics.sharpe_ratio,
          profit_factor: context.activeRun.metrics.profit_factor,
          max_drawdown_pct: context.activeRun.metrics.max_drawdown_pct,
          win_rate_pct: context.activeRun.metrics.win_rate_pct,
          trade_count: context.activeRun.metrics.trade_count,
        }
      : null,
  });

  const sendMessage = async (promptText: string, overrideMode?: StudioMode) => {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;
    const activeMode = overrideMode ?? mode;

    const userMsg: StudioMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      mode: activeMode,
      text: trimmed,
      timestamp: nowHHMM(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setBusy(true);
    setFallbackNotice(null);
    setExhaustedBanner(null);

    try {
      if (activeMode === "draft") {
        const contextualPrompt =
          `Target symbol: ${context.symbol} (${context.timeframe}), ` +
          `spread ${context.spreadBps} bps, risk ${context.riskPerTradePct}% per trade.\n` +
          `User request: ${trimmed}`;
        const res = await draftStrategyApi(contextualPrompt, selectedModel, autoFallback);

        setLastModelUsed(res.model_used);
        if (res.rate_limits?.models?.length) {
          onModelsUpdated(res.rate_limits.models);
        }
        if (res.fallback_triggered) {
          setFallbackNotice(`Rate limit hit — switched to ${res.model_used}`);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            mode: "draft",
            timestamp: nowHHMM(),
            modelUsed: res.model_used,
            fallbackTriggered: res.fallback_triggered,
            fallbackReason: res.fallback_reason,
            text: res.ok
              ? `Drafted and verified "${res.strategy_spec?.name ?? "strategy"}" via ${res.model_used}. Inspect the spec and Python code below, then register or run directly on your chart.`
              : res.error || "Strategy draft failed validation.",
            draft: res,
            error: res.ok ? null : res.error,
          },
        ]);
      } else {
        const apiMessages = nextHistory
          .filter((m) => !m.error)
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.text }));
        const res = await chatStrategyApi(
          apiMessages,
          buildContextPayload(),
          selectedModel,
          autoFallback
        );

        setLastModelUsed(res.model_used);
        if (res.rate_limits?.models?.length) {
          onModelsUpdated(res.rate_limits.models);
        }
        if (res.fallback_triggered) {
          setFallbackNotice(`Rate limit hit — switched to ${res.model_used}`);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            mode: "chat",
            timestamp: nowHHMM(),
            modelUsed: res.model_used,
            fallbackTriggered: res.fallback_triggered,
            fallbackReason: res.fallback_reason,
            text: res.ok
              ? res.reply || "No response received."
              : res.error || "Unable to reach Groq API.",
            error: res.ok ? null : res.error,
          },
        ]);
      }
    } catch (err) {
      if (err instanceof ApiRateLimitError) {
        if (err.payload.rate_limits?.models?.length) {
          onModelsUpdated(err.payload.rate_limits.models);
        }
        setExhaustedBanner({
          detail: err.payload.detail,
          earliestResetUtc: err.payload.earliest_reset_utc,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `cap-${Date.now()}`,
            role: "assistant",
            mode: activeMode,
            timestamp: nowHHMM(),
            text: err.payload.detail,
            error: err.payload.detail,
          },
        ]);
      } else {
        const msg = err instanceof Error ? err.message : "Groq API request failed.";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            mode: activeMode,
            timestamp: nowHHMM(),
            text: msg,
            error: msg,
          },
        ]);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleRegisterFromCard = async (
    msgId: string,
    draft: DraftStrategyResponse,
    runImmediately: boolean
  ) => {
    if (!draft.strategy_spec || !draft.python_code || !draft.ready_to_register) return;
    setRegisteringId(msgId);
    try {
      const reg = await registerStrategyApi(draft.strategy_spec, draft.python_code);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, registeredName: reg.name } : m))
      );
      await onRegistered(reg.name, runImmediately);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Strategy registration failed.";
      setMessages((prev) => [
        ...prev,
        {
          id: `reg-err-${Date.now()}`,
          role: "assistant",
          mode: "draft",
          timestamp: nowHHMM(),
          text: msg,
          error: msg,
        },
      ]);
    } finally {
      setRegisteringId(null);
    }
  };

  const remainingDailyText =
    activeQuotaModel?.remaining_requests !== null &&
    activeQuotaModel?.remaining_requests !== undefined
      ? `${activeQuotaModel.remaining_requests}/${activeQuotaModel.rpd_limit} left today`
      : `${activeQuotaModel?.rpd_limit ?? 100}/100 left today`;

  // Glowing visual context cards inside the prompt box (inspired by Reference 1)
  const attachedContextCards = [
    {
      id: "market",
      title: context.symbol,
      sub: context.timeframe,
      gradient: "from-fuchsia-400/90 via-violet-300/85 to-cyan-300/90",
    },
    {
      id: "broker",
      title: `${context.spreadBps} bps`,
      sub: `$${context.commissionPerLot}/lot`,
      gradient: "from-slate-100/95 via-indigo-200/90 to-sky-200/90",
    },
    {
      id: "strategy",
      title: context.activeRun
        ? `${context.activeRun.metrics.total_return_pct >= 0 ? "+" : ""}${context.activeRun.metrics.total_return_pct.toFixed(1)}%`
        : context.strategyName.slice(0, 7),
      sub: context.activeRun ? `SR ${context.activeRun.metrics.sharpe_ratio.toFixed(1)}` : "Active",
      gradient: "from-amber-200/95 via-orange-200/90 to-rose-200/90",
    },
  ].filter((c) => !dismissedChips[c.id]);

  return (
    <section
      id="ai-strategy-builder"
      aria-label="Groq AI Strategy Agent"
      className="liquid-glass relative min-w-0 overflow-hidden rounded-[28px] p-4 sm:p-5"
    >
      {/* Top Pill Bar (Reference 1: Model Pill | Agent Pill ... Right Settings & History Icons) */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Model Selector Glass Pill */}
          <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-3 py-1.5">
            <Cpu className="h-3.5 w-3.5 text-violet-300" />
            <select
              aria-label="Select Groq model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="cursor-pointer bg-transparent pr-1 font-mono text-xs font-medium text-zinc-100 outline-none"
            >
              {modelPool.map((m) => {
                const quotaTag = m.exhausted
                  ? "Exhausted"
                  : m.remaining_requests !== null
                  ? `${m.remaining_requests}/${m.rpd_limit}`
                  : m.label;
                return (
                  <option key={m.model_id} value={m.model_id} className="bg-[#0E0E14] text-zinc-100">
                    {m.model_id} ({quotaTag})
                  </option>
                );
              })}
            </select>
          </div>

          <span className="hidden h-4 w-px bg-white/12 sm:inline-block" />

          {/* Agent Mode Pill */}
          <button
            type="button"
            onClick={() => setMode((m) => (m === "draft" ? "chat" : "draft"))}
            className="liquid-pill inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-violet-300/40"
          >
            <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-violet-400/25 text-violet-200">
              {mode === "draft" ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
            </span>
            <span>{mode === "draft" ? "Strategy Agent" : "Quant Copilot"}</span>
          </button>

          {/* Compact Live Quota Pill */}
          <span
            data-testid="groq-quota-badge"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] ${
              allExhausted
                ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                : groqConfigured
                ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-200"
                : "border-amber-300/30 bg-amber-400/10 text-amber-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                allExhausted
                  ? "bg-rose-400"
                  : groqConfigured
                  ? "bg-emerald-300"
                  : "bg-amber-300"
              }`}
            />
            <span>
              {lastModelUsed.split("/")[1] || lastModelUsed} &bull; {remainingDailyText}
            </span>
          </span>
        </div>

        {/* Right Micro Controls (Settings / Auto-Fallback, Clear History, Minimize) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSettingsRow((v) => !v)}
            title="Toggle rate-limit failover settings"
            aria-label="Toggle rate-limit failover settings"
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
              showSettingsRow
                ? "border-violet-300/45 bg-violet-400/20 text-violet-200"
                : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setFallbackNotice(null);
              setDismissedChips({});
            }}
            title="Reset conversation & context chips"
            aria-label="Reset conversation"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-zinc-400 transition hover:border-white/25 hover:text-white"
          >
            <Clock className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleExpanded}
            className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[10px] text-zinc-400 transition hover:border-white/25 hover:text-white"
          >
            {expanded ? "Compact" : "Expand"}
          </button>
        </div>
      </div>

      {/* Optional Auto-Fallback & Pool Status Strip */}
      <AnimatePresence>
        {showSettingsRow && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
            className="mb-3 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-[11px] text-zinc-200">
                <input
                  type="checkbox"
                  checked={autoFallback}
                  onChange={(e) => setAutoFallback(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
                <span>Auto-fallback on limit</span>
                <span className="text-zinc-500">
                  (gpt-oss-120b &rarr; qwen3.8-27b &rarr; gpt-oss-20b)
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                {modelPool.map((m) => (
                  <span
                    key={m.model_id}
                    className={`rounded-full border px-2 py-0.5 ${
                      m.exhausted
                        ? "border-rose-400/35 bg-rose-500/15 text-rose-200"
                        : "border-white/10 bg-white/[0.03] text-zinc-300"
                    }`}
                  >
                    {m.label}:{" "}
                    {m.exhausted
                      ? "Cap hit"
                      : m.remaining_requests !== null
                      ? `${m.remaining_requests}/${m.rpd_limit}`
                      : "100 RPD"}
                  </span>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Status Notices */}
      {!groqConfigured && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-100">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>
            Paste <code className="font-mono">GROQ_API_KEY</code> into{" "}
            <code className="font-mono">.env</code> to enable live Groq completions (backtesting and
            charts continue offline).
          </span>
        </div>
      )}

      {fallbackNotice && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-violet-300/35 bg-violet-400/15 px-3.5 py-2 font-mono text-xs text-violet-100">
          <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-violet-300" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      {(exhaustedBanner || allExhausted) && (
        <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div>
            <div className="font-semibold text-rose-200">
              All 3 Groq Free-Tier Models Reached Daily Cap
            </div>
            <p className="mt-0.5 text-rose-100/80">
              {exhaustedBanner?.detail ||
                "All free-tier models in the pool reached their daily limit."}
              {exhaustedBanner?.earliestResetUtc
                ? ` Earliest reset (UTC): ${exhaustedBanner.earliestResetUtc}`
                : ""}
            </p>
          </div>
        </div>
      )}

      {/* Conversation Thread (Appears seamlessly inside the Liquid Glass Studio once chatting) */}
      {expanded && (messages.length > 0 || busy) && (
        <div
          ref={scrollContainerRef}
          className="mb-3.5 max-h-[340px] space-y-3 overflow-y-auto pr-1"
        >
          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const codeOpen = Boolean(expandedCodeIds[msg.id]);

              return (
                <motion.div
                  key={msg.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24 }}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      isUser
                        ? "max-w-[85%] rounded-br-md border border-violet-300/30 bg-violet-400/15 text-violet-50 backdrop-blur-md"
                        : msg.error
                        ? "w-full rounded-bl-md border border-rose-400/30 bg-rose-500/10 text-rose-100"
                        : "w-full rounded-bl-md border border-white/10 bg-white/[0.04] text-zinc-200 backdrop-blur-md"
                    }`}
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-zinc-500">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {isUser ? (
                          <span className="text-violet-200">You &bull; {msg.mode}</span>
                        ) : (
                          <>
                            <Sparkles className="h-3 w-3 text-violet-300" />
                            <span className="text-zinc-200">QuantBench Agent</span>
                            {msg.modelUsed && (
                              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] text-zinc-300">
                                {msg.modelUsed}
                              </span>
                            )}
                            {msg.fallbackTriggered && (
                              <span className="rounded-full bg-violet-400/20 px-2 py-0.5 text-[9px] text-violet-200">
                                Auto-Fallback
                              </span>
                            )}
                          </>
                        )}
                      </span>
                      <span>{msg.timestamp}</span>
                    </div>

                    <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                    {/* Chat -> Draft Strategy Bridge */}
                    {!isUser && msg.mode === "chat" && !msg.error && (
                      <div className="mt-2.5 border-t border-white/8 pt-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setMode("draft");
                            void sendMessage(
                              `Convert this concept into an executable Python strategy:\n${msg.text.slice(0, 600)}`,
                              "draft"
                            );
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/12 px-3 py-1 font-mono text-[10px] font-medium text-emerald-200 transition hover:bg-emerald-400/20"
                        >
                          <Wand2 className="h-3 w-3" />
                          <span>Turn into Executable Strategy</span>
                        </button>
                      </div>
                    )}

                    {/* Strategy Blueprint Card (only render AST/Pytest pills when code validation actually ran) */}
                    {msg.draft && (msg.draft.ast_validation || msg.draft.strategy_spec || msg.draft.python_code) && (
                      <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                        {msg.draft.ast_validation && (
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                                msg.draft.ast_validation.valid
                                  ? "border-emerald-300/35 bg-emerald-400/12 text-emerald-200"
                                  : "border-rose-400/35 bg-rose-500/12 text-rose-200"
                              }`}
                            >
                              {msg.draft.ast_validation.valid ? (
                                <ShieldCheck className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              )}
                              <span>
                                AST Allowlist:{" "}
                                {msg.draft.ast_validation.valid ? "PASSED" : "BLOCKED"}
                              </span>
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                                msg.draft.smoke_test?.passed
                                  ? "border-emerald-300/35 bg-emerald-400/12 text-emerald-200"
                                  : "border-white/10 bg-white/[0.03] text-zinc-400"
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>
                                Pytest Smoke:{" "}
                                {msg.draft.smoke_test
                                  ? msg.draft.smoke_test.passed
                                    ? "PASSED"
                                    : "FAILED"
                                  : "SKIPPED"}
                              </span>
                            </span>
                          </div>
                        )}

                        {msg.draft.ast_validation &&
                          msg.draft.ast_validation.errors.length > 0 && (
                            <ul className="list-disc space-y-0.5 pl-4 font-mono text-[11px] text-rose-300">
                              {msg.draft.ast_validation.errors.map((err, i) => (
                                <li key={i}>{err}</li>
                              ))}
                            </ul>
                          )}

                        {msg.draft.strategy_spec && (
                          <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-mono text-xs font-semibold text-white">
                                {msg.draft.strategy_spec.name}
                              </div>
                              <span className="font-mono text-[10px] text-violet-300">
                                {msg.draft.strategy_spec.indicators.join(" • ")}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-zinc-400">
                              {msg.draft.strategy_spec.description}
                            </p>
                            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                              <div>
                                <div className="font-mono text-[10px] text-emerald-300 uppercase">
                                  Entries
                                </div>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-300">
                                  {msg.draft.strategy_spec.entry_rules.map((r, idx) => (
                                    <li key={idx}>{r}</li>
                                  ))}
                                </ul>
                              </div>
                              <div>
                                <div className="font-mono text-[10px] text-violet-300 uppercase">
                                  Exits &amp; Risk
                                </div>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-300">
                                  {msg.draft.strategy_spec.exit_rules.map((r, idx) => (
                                    <li key={idx}>{r}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </div>
                        )}

                        {msg.draft.python_code && (
                          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#08080C]">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCodeIds((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                              className="flex w-full items-center justify-between px-3.5 py-2 font-mono text-[11px] text-zinc-300 transition hover:bg-white/[0.03]"
                            >
                              <span className="flex items-center gap-1.5">
                                <Code2 className="h-3.5 w-3.5 text-violet-300" />
                                <span>Inspect Generated Python Module</span>
                              </span>
                              {codeOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                              )}
                            </button>
                            {codeOpen && (
                              <pre className="max-h-64 overflow-auto border-t border-white/8 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                                {msg.draft.python_code}
                              </pre>
                            )}
                          </div>
                        )}

                        {msg.registeredName ? (
                          <div className="flex items-center gap-2 rounded-full border border-emerald-300/35 bg-emerald-400/12 px-3.5 py-1.5 font-mono text-xs text-emerald-200">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Registered &ldquo;{msg.registeredName}&rdquo;</span>
                          </div>
                        ) : (
                          msg.draft.ready_to_register && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <p className="text-[10px] text-zinc-500">
                                {msg.draft.sandbox_notice}
                              </p>
                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  disabled={registeringId === msg.id}
                                  onClick={() =>
                                    void handleRegisterFromCard(msg.id, msg.draft!, false)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                                  <span>Approve &amp; Add</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={registeringId === msg.id}
                                  onClick={() =>
                                    void handleRegisterFromCard(msg.id, msg.draft!, true)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
                                >
                                  {registeringId === msg.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5 fill-zinc-950" />
                                  )}
                                  <span>Add &amp; Run Backtest</span>
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {busy && (
            <div className="flex items-center gap-2 rounded-2xl border border-violet-300/25 bg-violet-400/10 px-4 py-2.5 font-mono text-xs text-violet-100">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              <span>
                {mode === "draft"
                  ? `Generating via ${selectedModel}${autoFallback ? " (auto-fallback on)" : ""}, validating AST & running pytest…`
                  : `Thinking via ${selectedModel}…`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Iridescent Prismatic Prompt Card (Reference 1 Signature Element) */}
      <form onSubmit={handleSubmit} className="iridescent-frame">
        <div className="iridescent-inner p-3.5 sm:p-4">
          {/* Top Row inside Prompt Box: Attached Context Visual Swatches + Magic Sparkle */}
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {attachedContextCards.map((card) => (
                <div
                  key={card.id}
                  className="group relative flex h-12 w-20 flex-col justify-between overflow-hidden rounded-xl border border-white/25 p-1.5 shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div
                    className={`absolute inset-0 bg-gradient-to-br ${card.gradient} opacity-90`}
                  />
                  <div className="relative z-10 flex items-start justify-between">
                    <span className="truncate font-mono text-[10px] font-bold text-zinc-950">
                      {card.title}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedChips((prev) => ({ ...prev, [card.id]: true }))
                      }
                      aria-label={`Detach ${card.title} context`}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-zinc-950/75 text-white opacity-80 transition hover:bg-zinc-950 hover:opacity-100"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <span className="relative z-10 truncate font-mono text-[9px] font-semibold text-zinc-900/85">
                    {card.sub}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = quickPresets[presetIdx % quickPresets.length];
                if (next) {
                  setMode(next.mode);
                  setInput(next.prompt);
                  setPresetIdx((i) => i + 1);
                }
              }}
              title="Insert smart quant prompt preset"
              aria-label="Insert smart quant prompt preset"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-violet-300 transition hover:bg-violet-400/15 hover:text-violet-200"
            >
              <Sparkles className="h-4 w-4" />
            </button>
          </div>

          {/* Spacious Prompt Input */}
          <textarea
            rows={expanded ? 2 : 1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder={
              mode === "draft"
                ? `Generate a ${context.symbol} (${context.timeframe}) strategy from your active SimBroker context…`
                : `Ask QuantBench Agent to diagnose your ${context.symbol} Sharpe, drawdown, or stops…`
            }
            className="w-full resize-none bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none sm:text-[15px]"
          />

          {/* Bottom Toolbar inside Prompt Card (Reference 1: + | icons ... white ↑ button) */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-zinc-400">
              <button
                type="button"
                onClick={() => {
                  const next = quickPresets[presetIdx % quickPresets.length];
                  if (next) {
                    setMode(next.mode);
                    setInput(next.prompt);
                    setPresetIdx((i) => i + 1);
                  }
                }}
                title="Cycle preset strategy prompts"
                aria-label="Insert preset prompt"
                className="flex h-8 w-8 items-center justify-center rounded-xl transition hover:bg-white/[0.07] hover:text-white"
              >
                <Plus className="h-4 w-4" />
              </button>

              <span className="h-4 w-px bg-white/10" />

              <button
                type="button"
                onClick={() => setMode("draft")}
                title="Strategy Draft Mode (AST + Pytest Verified)"
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs transition ${
                  mode === "draft"
                    ? "bg-white/[0.09] text-violet-200"
                    : "hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span className="hidden sm:inline font-mono text-[11px]">Draft</span>
              </button>

              <button
                type="button"
                onClick={() => setMode("chat")}
                title="Research & Diagnostic Copilot Mode"
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs transition ${
                  mode === "chat"
                    ? "bg-white/[0.09] text-cyan-200"
                    : "hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Telescope className="h-3.5 w-3.5" />
                <span className="hidden sm:inline font-mono text-[11px]">Analyze</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoFallback((v) => !v)}
                title={
                  autoFallback
                    ? "Auto-fallback on 429 limit: ON"
                    : "Auto-fallback on 429 limit: OFF"
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-mono text-[11px] transition ${
                  autoFallback
                    ? "bg-emerald-400/12 text-emerald-200"
                    : "text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-300"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {autoFallback ? "Failover On" : "Failover Off"}
                </span>
              </button>
            </div>

            {/* Right: Quick Action Chips + Pure White Rounded ↑ Send Button */}
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 lg:flex">
                {quickPresets.slice(0, 2).map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMode(qp.mode);
                      void sendMessage(qp.prompt, qp.mode);
                    }}
                    className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-zinc-400 transition hover:border-violet-300/40 hover:bg-violet-400/12 hover:text-white disabled:opacity-40"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send prompt to Groq Strategy Agent"
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.22)] transition hover:scale-[1.03] hover:bg-zinc-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
              >
                {busy ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <ArrowUp className="h-4.5 w-4.5 stroke-[2.25]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
