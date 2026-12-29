"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Wand2,
} from "lucide-react";
import {
  ApiRateLimitError,
  agentTurnApi,
  registerStrategyApi,
  type BacktestPayload,
} from "@/lib/api";
import type {
  AgentStrategyBrief,
  DraftStrategyResponse,
  GroqModelStatus,
  RunDetail,
  RunMetrics,
  Timeframe,
} from "@/lib/types";

interface StudioMessage {
  id: string;
  role: "user" | "assistant";
  action?: "converse" | "build_and_test";
  text: string;
  timestamp: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  fallbackReason?: string | null;
  strategyBrief?: AgentStrategyBrief | null;
  quickReplies?: string[];
  draft?: DraftStrategyResponse | null;
  error?: string | null;
  registeredName?: string | null;
  backtestRunId?: string | null;
  backtestSymbol?: string | null;
  backtestTimeframe?: string | null;
  backtestMetrics?: RunMetrics | null;
}

export interface StudioWorkbenchContext {
  symbol: string;
  timeframe: Timeframe;
  lookbackDays: number;
  dryRun: boolean;
  leverage: number;
  strategyName: string;
  spreadBps: number;
  commissionPerLot: number;
  riskPerTradePct: number;
  dailyLockoutPct: number;
  brokerOverride: BacktestPayload["broker_override"];
  activeRun: RunDetail | null;
}

interface GroqStrategyStudioProps {
  groqConfigured: boolean;
  defaultModel: string;
  models: GroqModelStatus[];
  onModelsUpdated: (models: GroqModelStatus[]) => void;
  context: StudioWorkbenchContext;
  onRegistered: (strategyName: string, runImmediately?: boolean) => Promise<void> | void;
  onAgentBacktestComplete: (payload: {
    runId: string;
    strategyName: string;
    symbol: string;
    timeframe: Timeframe;
  }) => Promise<void> | void;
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
  onAgentBacktestComplete,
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
  const [autoBacktest, setAutoBacktest] = useState<boolean>(true);
  const [showSettingsRow, setShowSettingsRow] = useState<boolean>(false);
  const [input, setInput] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [busyStage, setBusyStage] = useState<string>("Analyzing rules…");
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [expandedCodeIds, setExpandedCodeIds] = useState<Record<string, boolean>>({});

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

  const starterPrompts = useMemo(
    () => [
      {
        label: `Design a ${context.symbol} strategy`,
        prompt: `Help me design a disciplined ${context.symbol} strategy on ${context.timeframe} bars. Ask me about my preferred style, session filter, and risk-reward before coding it.`,
      },
      {
        label: `Build & backtest ${context.symbol} breakout`,
        prompt: `Build and backtest a 20-bar Donchian breakout strategy on ${context.symbol} (${context.timeframe}) with 1.5x ATR stop-loss and 2.2R take-profit across 2 years of live data.`,
      },
      {
        label: "Audit active backtest",
        prompt: `Analyze my active ${context.symbol} (${context.timeframe}) ${context.strategyName} run metrics and recommend concrete rule or risk improvements.`,
      },
      {
        label: "Optimize for Prop Firm",
        prompt: `How should we tune risk per trade, daily drawdown lockout, and strategy rules on ${context.symbol} to improve FTMO 2-Step pass odds?`,
      },
    ],
    [context.symbol, context.timeframe, context.strategyName]
  );

  const buildContextPayload = (): Record<string, unknown> => ({
    symbol: context.symbol,
    timeframe: context.timeframe,
    lookback_days: context.lookbackDays,
    leverage: context.leverage,
    active_strategy: context.strategyName,
    spread_bps: context.spreadBps,
    commission_per_lot_usd: context.commissionPerLot,
    risk_per_trade_pct: context.riskPerTradePct,
    daily_lockout_pct: context.dailyLockoutPct,
    active_run_metrics: context.activeRun
      ? {
          run_type: context.activeRun.metadata.run_type,
          symbol: context.activeRun.metadata.symbol,
          timeframe: context.activeRun.metadata.timeframe,
          total_return_pct: context.activeRun.metrics.total_return_pct,
          sharpe_ratio: context.activeRun.metrics.sharpe_ratio,
          profit_factor: context.activeRun.metrics.profit_factor,
          max_drawdown_pct: context.activeRun.metrics.max_drawdown_pct,
          win_rate_pct: context.activeRun.metrics.win_rate_pct,
          trade_count: context.activeRun.metrics.trade_count,
        }
      : null,
  });

  const sendMessage = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;

    const userMsg: StudioMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      timestamp: nowHHMM(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setBusy(true);
    setBusyStage(
      autoBacktest
        ? "Reasoning · coding, AST/pytest verifying & backtesting if ready…"
        : "Reasoning through your strategy…"
    );
    setFallbackNotice(null);
    setExhaustedBanner(null);

    try {
      const apiMessages = nextHistory
        .filter((m) => !m.error)
        .slice(-14)
        .map((m) => ({ role: m.role, content: m.text }));

      const res = await agentTurnApi({
        messages: apiMessages,
        context: buildContextPayload(),
        model: selectedModel,
        auto_fallback: autoFallback,
        auto_backtest: autoBacktest,
        symbol: context.symbol,
        timeframe: context.timeframe,
        lookback_days: context.lookbackDays,
        dry_run: context.dryRun,
        broker_override: context.brokerOverride,
      });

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
          action: res.action,
          timestamp: nowHHMM(),
          modelUsed: res.model_used,
          fallbackTriggered: res.fallback_triggered,
          fallbackReason: res.fallback_reason,
          text: res.reply || res.error || "No response received.",
          strategyBrief: res.strategy_brief,
          quickReplies: res.suggested_quick_replies,
          draft: res.draft,
          error: res.ok ? null : res.error,
          registeredName: res.registered_name,
          backtestRunId: res.backtest_run_id,
          backtestSymbol: res.backtest_symbol,
          backtestTimeframe: res.backtest_timeframe,
          backtestMetrics: res.backtest_metrics,
        },
      ]);

      if (res.backtest_run_id && res.registered_name) {
        await onAgentBacktestComplete({
          runId: res.backtest_run_id,
          strategyName: res.registered_name,
          symbol: res.backtest_symbol || context.symbol,
          timeframe: (res.backtest_timeframe as Timeframe) || context.timeframe,
        });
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
            timestamp: nowHHMM(),
            text: err.payload.detail,
            error: err.payload.detail,
          },
        ]);
      } else {
        const msg = err instanceof Error ? err.message : "Groq Agent request failed.";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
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
      ? `${activeQuotaModel.remaining_requests}/${activeQuotaModel.rpd_limit}`
      : `${activeQuotaModel?.rpd_limit ?? 100}/100`;

  return (
    <section id="ai-strategy-builder" aria-label="QuantBench AI Strategy Agent" className="w-full">
      {/* Precision 1px Traveling Hairline Command Container (DESIGN.md) */}
      <div className="qb-agent-frame">
        <div className="qb-agent-inner overflow-hidden">
          {/* Compact Top Chrome Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-[#5e6ad2]" />
                <span className="text-[13px] font-medium text-[#f3f4f6]">Strategy Agent</span>
              </div>

              <span className="hidden h-3.5 w-px bg-[#22252b] sm:inline-block" />

              <select
                aria-label="Select Groq model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="qb-input cursor-pointer px-2 py-1 font-mono text-[11px]"
              >
                {modelPool.map((m) => {
                  const quotaTag = m.exhausted
                    ? "Cap hit"
                    : m.remaining_requests !== null
                    ? `${m.remaining_requests}/${m.rpd_limit}`
                    : m.label;
                  return (
                    <option key={m.model_id} value={m.model_id} className="bg-[#0f1012]">
                      {m.model_id} ({quotaTag})
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={() => setAutoBacktest((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-1 font-mono text-[11px] transition-colors ${
                  autoBacktest
                    ? "border-[#0ecb81]/30 bg-[#0ecb81]/10 text-[#0ecb81]"
                    : "border-[#22252b] bg-[#0f1012] text-[#68707d] hover:text-[#d0d6e0]"
                }`}
              >
                <span>Auto-Backtest: {autoBacktest ? "ON" : "OFF"}</span>
              </button>

              <span className="hidden font-mono text-[11px] text-[#68707d] lg:inline">
                {context.symbol} · {context.timeframe.toUpperCase()} ·{" "}
                {context.lookbackDays >= 700 ? "2Y" : `${context.lookbackDays}d`} · 1:
                {context.leverage}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                data-testid="groq-quota-badge"
                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#a1a7b3]"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    allExhausted
                      ? "bg-[#f6465d]"
                      : groqConfigured
                      ? "bg-[#0ecb81]"
                      : "bg-[#f0b90b]"
                  }`}
                />
                <span>
                  {lastModelUsed.split("/")[1] || lastModelUsed} · {remainingDailyText} left today
                </span>
              </span>

              <button
                type="button"
                onClick={() => setShowSettingsRow((v) => !v)}
                title="Failover pool settings"
                aria-label="Toggle rate-limit failover settings"
                className={`flex h-7 w-7 items-center justify-center rounded-[5px] border transition-colors ${
                  showSettingsRow
                    ? "border-[#5e6ad2] bg-[#1b1e23] text-[#f3f4f6]"
                    : "border-[#22252b] bg-[#0f1012] text-[#8a92a0] hover:border-[#313640] hover:text-[#f3f4f6]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>

              {messages.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setFallbackNotice(null);
                    }}
                    title="Reset conversation"
                    aria-label="Reset conversation"
                    className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-[#22252b] bg-[#0f1012] text-[#8a92a0] transition-colors hover:border-[#313640] hover:text-[#f3f4f6]"
                  >
                    <Clock className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleExpanded}
                    className="rounded-[5px] border border-[#22252b] bg-[#0f1012] px-2 py-1 font-mono text-[10px] text-[#8a92a0] transition-colors hover:border-[#313640] hover:text-[#f3f4f6]"
                  >
                    {expanded ? "Collapse" : `Thread (${messages.length})`}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="p-4">
            {/* Optional Failover Pool Strip */}
            <AnimatePresence>
              {showSettingsRow && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                  className="mb-3 overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#22252b] bg-[#141619] px-3 py-2 text-[11px]">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-[#d0d6e0]">
                      <input
                        type="checkbox"
                        checked={autoFallback}
                        onChange={(e) => setAutoFallback(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#5e6ad2]"
                      />
                      <span>Auto-fallback on 429 limit</span>
                      <span className="text-[#68707d]">
                        (gpt-oss-120b → qwen3.8-27b → gpt-oss-20b)
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      {modelPool.map((m) => (
                        <span
                          key={m.model_id}
                          className={`rounded-[4px] border px-2 py-0.5 ${
                            m.exhausted
                              ? "border-[#f6465d]/35 bg-[#f6465d]/10 text-[#f6465d]"
                              : "border-[#22252b] bg-[#0f1012] text-[#a1a7b3]"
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
              <div className="mb-3 flex items-center gap-2 rounded-[6px] border border-[#f0b90b]/30 bg-[#f0b90b]/10 px-3 py-2 text-[12px] text-[#f0b90b]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Add <code className="font-mono">GROQ_API_KEY</code> to{" "}
                  <code className="font-mono">.env</code> to enable live strategy drafting.
                </span>
              </div>
            )}

            {fallbackNotice && (
              <div className="mb-3 flex items-center gap-2 rounded-[6px] border border-[#5e6ad2]/35 bg-[#5e6ad2]/10 px-3 py-2 font-mono text-[11px] text-[#a5b0ff]">
                <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
                <span>{fallbackNotice}</span>
              </div>
            )}

            {(exhaustedBanner || allExhausted) && (
              <div className="mb-3 flex items-start gap-2 rounded-[6px] border border-[#f6465d]/35 bg-[#f6465d]/10 px-3 py-2 text-[12px] text-[#f6465d]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-medium">All 3 Groq Free-Tier Models Reached Daily Cap</div>
                  <p className="mt-0.5 text-[11px] opacity-85">
                    {exhaustedBanner?.detail ||
                      "All free-tier models reached their daily request limit."}
                    {exhaustedBanner?.earliestResetUtc
                      ? ` Earliest reset (UTC): ${exhaustedBanner.earliestResetUtc}`
                      : ""}
                  </p>
                </div>
              </div>
            )}

            {/* Agentic Conversation Thread */}
            {expanded && (messages.length > 0 || busy) && (
              <div
                ref={scrollContainerRef}
                className="mb-3.5 max-h-[360px] space-y-2.5 overflow-y-auto border-b border-[#22252b] pb-3.5 pr-1"
              >
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  const codeOpen = Boolean(expandedCodeIds[msg.id]);

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`rounded-[6px] border px-3.5 py-2.5 text-[13px] leading-[1.55] ${
                          isUser
                            ? "max-w-[82%] border-[#313640] bg-[#1b1e23] text-[#f3f4f6]"
                            : msg.error
                            ? "w-full border-[#f6465d]/35 bg-[#f6465d]/10 text-[#f3f4f6]"
                            : "w-full border-[#22252b] bg-[#141619] text-[#d0d6e0]"
                        }`}
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#68707d]">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className={isUser ? "text-[#a1a7b3]" : "text-[#f3f4f6]"}>
                              {isUser ? "You" : "QuantBench Agent"}
                            </span>
                            {msg.modelUsed && <span>{msg.modelUsed}</span>}
                            {msg.action === "build_and_test" && (
                              <span className="rounded-[3px] border border-[#0ecb81]/25 bg-[#0ecb81]/10 px-1.5 py-0.5 text-[9px] text-[#0ecb81]">
                                BUILD &amp; BACKTEST
                              </span>
                            )}
                          </span>
                          <span>{msg.timestamp}</span>
                        </div>

                        <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                        {/* Live Agreed Strategy Rules Panel */}
                        {!isUser &&
                          msg.strategyBrief &&
                          (msg.strategyBrief.summary ||
                            msg.strategyBrief.entry_rules.length > 0 ||
                            msg.strategyBrief.exit_rules.length > 0) && (
                            <div className="mt-3 rounded-[6px] border border-[#22252b] bg-[#0f1012] p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252b] pb-2">
                                <span className="font-mono text-[10px] font-medium text-[#a1a7b3] uppercase">
                                  Strategy Specification Draft
                                </span>
                                <span className="font-mono text-[11px] text-[#f3f4f6]">
                                  {msg.strategyBrief.symbol || context.symbol} ·{" "}
                                  {(msg.strategyBrief.timeframe || context.timeframe).toUpperCase()}{" "}
                                  · {msg.strategyBrief.lookback_days || context.lookbackDays}d
                                </span>
                              </div>
                              {msg.strategyBrief.summary && (
                                <p className="mt-2 text-[12px] text-[#a1a7b3]">
                                  {msg.strategyBrief.summary}
                                </p>
                              )}
                              <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                                {msg.strategyBrief.entry_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10px] text-[#0ecb81] uppercase">
                                      Entries
                                    </div>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] text-[#d0d6e0]">
                                      {msg.strategyBrief.entry_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {msg.strategyBrief.exit_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10px] text-[#5e6ad2] uppercase">
                                      Exits
                                    </div>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] text-[#d0d6e0]">
                                      {msg.strategyBrief.exit_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {msg.strategyBrief.risk_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10px] text-[#f0b90b] uppercase">
                                      Risk
                                    </div>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] text-[#d0d6e0]">
                                      {msg.strategyBrief.risk_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>

                              {msg.action === "converse" && !msg.backtestRunId && (
                                <div className="mt-3 border-t border-[#22252b] pt-2.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void sendMessage(
                                        "These rules look good — code, smoke-test, register, and backtest this strategy now on the 2-year Massive feed."
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#f3f4f6] px-3 py-1.5 text-[12px] font-medium text-[#08090a] transition-colors hover:bg-white"
                                  >
                                    <Wand2 className="h-3.5 w-3.5" />
                                    <span>Approve Rules &amp; Backtest</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                        {/* Auto-Backtest Results Strip */}
                        {msg.backtestMetrics && msg.registeredName && (
                          <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border border-[#22252b] bg-[#22252b] font-mono text-[11px] sm:grid-cols-4">
                            <div className="bg-[#0f1012] p-2.5">
                              <div className="text-[10px] text-[#68707d]">RETURN</div>
                              <div
                                className={`mt-0.5 font-medium tabular-nums ${
                                  msg.backtestMetrics.total_return_pct >= 0
                                    ? "text-[#0ecb81]"
                                    : "text-[#f6465d]"
                                }`}
                              >
                                {msg.backtestMetrics.total_return_pct >= 0 ? "+" : ""}
                                {msg.backtestMetrics.total_return_pct.toFixed(2)}%
                              </div>
                            </div>
                            <div className="bg-[#0f1012] p-2.5">
                              <div className="text-[10px] text-[#68707d]">SHARPE</div>
                              <div className="mt-0.5 font-medium text-[#f3f4f6] tabular-nums">
                                {msg.backtestMetrics.sharpe_ratio.toFixed(2)}
                              </div>
                            </div>
                            <div className="bg-[#0f1012] p-2.5">
                              <div className="text-[10px] text-[#68707d]">MAX DD</div>
                              <div className="mt-0.5 font-medium text-[#f6465d] tabular-nums">
                                -{Math.abs(msg.backtestMetrics.max_drawdown_pct).toFixed(2)}%
                              </div>
                            </div>
                            <div className="bg-[#0f1012] p-2.5">
                              <div className="text-[10px] text-[#68707d]">TRADES</div>
                              <div className="mt-0.5 font-medium text-[#f3f4f6] tabular-nums">
                                {msg.backtestMetrics.trade_count} ({msg.backtestMetrics.win_rate_pct.toFixed(1)}% WR)
                              </div>
                            </div>
                          </div>
                        )}

                        {/* AST / Smoke Verification & Python Inspector */}
                        {msg.draft &&
                          (msg.draft.ast_validation ||
                            msg.draft.strategy_spec ||
                            msg.draft.python_code) && (
                            <div className="mt-3 space-y-2 border-t border-[#22252b] pt-2.5">
                              {msg.draft.ast_validation && (
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 ${
                                      msg.draft.ast_validation.valid
                                        ? "border-[#0ecb81]/25 bg-[#0ecb81]/10 text-[#0ecb81]"
                                        : "border-[#f6465d]/30 bg-[#f6465d]/10 text-[#f6465d]"
                                    }`}
                                  >
                                    {msg.draft.ast_validation.valid ? (
                                      <ShieldCheck className="h-3 w-3" />
                                    ) : (
                                      <ShieldAlert className="h-3 w-3" />
                                    )}
                                    <span>
                                      AST: {msg.draft.ast_validation.valid ? "PASSED" : "BLOCKED"}
                                    </span>
                                  </span>

                                  <span
                                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 ${
                                      msg.draft.smoke_test?.passed
                                        ? "border-[#0ecb81]/25 bg-[#0ecb81]/10 text-[#0ecb81]"
                                        : "border-[#22252b] bg-[#0f1012] text-[#68707d]"
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>
                                      Pytest:{" "}
                                      {msg.draft.smoke_test
                                        ? msg.draft.smoke_test.passed
                                          ? "PASSED"
                                          : "FAILED"
                                        : "SKIPPED"}
                                    </span>
                                  </span>

                                  {msg.registeredName && (
                                    <span className="rounded-[4px] border border-[#5e6ad2]/35 bg-[#5e6ad2]/10 px-2 py-0.5 text-[#a5b0ff]">
                                      Registered: {msg.registeredName}
                                    </span>
                                  )}
                                </div>
                              )}

                              {msg.draft.python_code && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCodeIds((prev) => ({
                                        ...prev,
                                        [msg.id]: !prev[msg.id],
                                      }))
                                    }
                                    className="flex w-full items-center justify-between rounded-[5px] border border-[#22252b] bg-[#0f1012] px-3 py-1.5 font-mono text-[11px] text-[#a1a7b3] transition-colors hover:border-[#313640] hover:text-[#f3f4f6]"
                                  >
                                    <span className="inline-flex items-center gap-1.5">
                                      <Code2 className="h-3.5 w-3.5 text-[#5e6ad2]" />
                                      <span>
                                        {msg.draft.strategy_spec?.name || "strategy"}.py
                                      </span>
                                    </span>
                                    {codeOpen ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>

                                  {codeOpen && (
                                    <pre className="mt-2 max-h-60 overflow-auto rounded-[5px] border border-[#22252b] bg-[#08090a] p-3 font-mono text-[11px] leading-relaxed text-[#d0d6e0]">
                                      <code>{msg.draft.python_code}</code>
                                    </pre>
                                  )}
                                </div>
                              )}

                              {msg.draft.ready_to_register && !msg.registeredName && (
                                <button
                                  type="button"
                                  disabled={registeringId === msg.id}
                                  onClick={() =>
                                    void handleRegisterFromCard(msg.id, msg.draft!, true)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#f3f4f6] px-3 py-1.5 text-[12px] font-medium text-[#08090a] transition-colors hover:bg-white disabled:opacity-45"
                                >
                                  {registeringId === msg.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  <span>Register &amp; Backtest</span>
                                </button>
                              )}
                            </div>
                          )}

                        {/* Contextual Quick-Reply Buttons */}
                        {!isUser && msg.quickReplies && msg.quickReplies.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#22252b] pt-2.5">
                            {msg.quickReplies.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                disabled={busy}
                                onClick={() => void sendMessage(chip)}
                                className="rounded-[5px] border border-[#22252b] bg-[#0f1012] px-2.5 py-1 text-[11px] text-[#a1a7b3] transition-colors hover:border-[#313640] hover:text-[#f3f4f6] disabled:opacity-45"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {busy && (
                  <div className="inline-flex items-center gap-2 rounded-[5px] border border-[#22252b] bg-[#141619] px-3 py-2 font-mono text-[11px] text-[#a1a7b3]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5e6ad2]" />
                    <span>{busyStage}</span>
                  </div>
                )}
              </div>
            )}

            {/* Clean Command Input Row */}
            <form onSubmit={handleSubmit} className="flex items-end gap-2.5">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder={`Describe a ${context.symbol} strategy, refine rules, or ask a quant question…`}
                className="w-full resize-none bg-transparent text-[14px] leading-relaxed text-[#f3f4f6] placeholder:text-[#68707d] outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send message to Strategy Agent"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f3f4f6] text-[#08090a] transition-colors hover:bg-white disabled:opacity-35"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </form>

            {/* Quiet Starter Prompts Row */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#22252b] pt-3">
              {starterPrompts.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={busy}
                  onClick={() => void sendMessage(p.prompt)}
                  className="rounded-[5px] border border-[#22252b] bg-[#141619] px-2.5 py-1 text-[11px] text-[#a1a7b3] transition-colors hover:border-[#313640] hover:text-[#f3f4f6] disabled:opacity-45"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
