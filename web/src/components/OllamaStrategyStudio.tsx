"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  CornerDownLeft,
  Loader2,
  MessageSquare,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { chatStrategyApi, draftStrategyApi, registerStrategyApi } from "@/lib/api";
import type { DraftStrategyResponse, RunDetail } from "@/lib/types";

type StudioMode = "draft" | "chat";

interface StudioMessage {
  id: string;
  role: "user" | "assistant";
  mode: StudioMode;
  text: string;
  timestamp: string;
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

interface OllamaStrategyStudioProps {
  ollamaConnected: boolean;
  defaultModel: string;
  installedModels: string[];
  context: StudioWorkbenchContext;
  onRegistered: (strategyName: string, runImmediately?: boolean) => Promise<void> | void;
  onClose?: () => void;
  variant?: "docked" | "drawer";
}

function nowHHMM(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 5);
}

export default function OllamaStrategyStudio({
  ollamaConnected,
  defaultModel,
  installedModels,
  context,
  onRegistered,
  onClose,
  variant = "docked",
}: OllamaStrategyStudioProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const modelChoices = useMemo(() => {
    const set = new Set<string>();
    for (const m of installedModels) {
      if (m.trim()) set.add(m.trim());
    }
    if (defaultModel.trim()) set.add(defaultModel.trim());
    return Array.from(set);
  }, [installedModels, defaultModel]);

  // Prefer an actually installed local model if default isn't installed yet
  const preferredInitialModel = useMemo(() => {
    if (installedModels.includes(defaultModel)) return defaultModel;
    if (installedModels.length > 0 && installedModels[0]) return installedModels[0];
    return defaultModel || "qwen2.5-coder:7b";
  }, [installedModels, defaultModel]);

  const [selectedModel, setSelectedModel] = useState<string>(preferredInitialModel);
  const [mode, setMode] = useState<StudioMode>("draft");
  const [input, setInput] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [expandedCodeIds, setExpandedCodeIds] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<StudioMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      mode: "chat",
      timestamp: nowHHMM(),
      text:
        "Synced with your active chart and SimBroker settings. Use Draft Strategy to generate an AST-verified Python strategy ready to backtest in one click, or Ask / Refine to brainstorm rules and diagnose drawdown.",
    },
  ]);

  useEffect(() => {
    setSelectedModel((prev) => {
      if (installedModels.length > 0 && !installedModels.includes(prev) && prev === defaultModel) {
        return installedModels[0] ?? prev;
      }
      return prev;
    });
  }, [installedModels, defaultModel]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  }, [messages, busy, reducedMotion]);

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

    try {
      if (activeMode === "draft") {
        const contextualPrompt =
          `Target symbol: ${context.symbol} (${context.timeframe}), ` +
          `spread ${context.spreadBps} bps, risk ${context.riskPerTradePct}% per trade.\n` +
          `User request: ${trimmed}`;
        const res = await draftStrategyApi(contextualPrompt, selectedModel);
        const msgId = `a-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: "assistant",
            mode: "draft",
            timestamp: nowHHMM(),
            text: res.ok
              ? `Drafted and verified "${res.spec?.name ?? "strategy"}". Review the rules and Python code below before registering.`
              : res.error || "Strategy draft failed validation.",
            draft: res,
            error: res.ok ? null : res.error,
          },
        ]);
      } else {
        const apiMessages = nextHistory
          .filter((m) => m.id !== "welcome" && !m.error)
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.text }));
        const res = await chatStrategyApi(apiMessages, buildContextPayload(), selectedModel);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            mode: "chat",
            timestamp: nowHHMM(),
            text: res.ok
              ? res.reply || "No response received."
              : res.error || "Unable to reach Ollama.",
            error: res.ok ? null : res.error,
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          mode: activeMode,
          timestamp: nowHHMM(),
          text: err instanceof Error ? err.message : "Request to local Ollama failed.",
          error: err instanceof Error ? err.message : "Request failed",
        },
      ]);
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
    if (!draft.spec || !draft.python_code || !draft.ready_to_register) return;
    setRegisteringId(msgId);
    try {
      const reg = await registerStrategyApi(draft.spec, draft.python_code);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, registeredName: reg.name } : m))
      );
      await onRegistered(reg.name, runImmediately);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `reg-err-${Date.now()}`,
          role: "assistant",
          mode: "draft",
          timestamp: nowHHMM(),
          text: err instanceof Error ? err.message : "Strategy registration failed.",
          error: err instanceof Error ? err.message : "Registration failed",
        },
      ]);
    } finally {
      setRegisteringId(null);
    }
  };

  const quickPrompts = [
    {
      label: `${context.symbol} Breakout`,
      mode: "draft" as const,
      prompt: `Build a 20-bar Donchian breakout strategy for ${context.symbol} on ${context.timeframe} with protective stop at the opposite channel and 2.2R take-profit.`,
    },
    {
      label: "RSI Pullback",
      mode: "draft" as const,
      prompt: `Create an RSI(14) trend pullback strategy with EMA(50) bias filter and 1.5x ATR stop-loss for ${context.symbol}.`,
    },
    {
      label: "Analyze Run",
      mode: "chat" as const,
      prompt: `Review my current ${context.symbol} (${context.timeframe}) ${context.strategyName} run metrics and suggest concrete improvements to Sharpe and drawdown.`,
    },
  ];

  const isDrawer = variant === "drawer";

  return (
    <section
      aria-label="Ollama Strategy Studio"
      className={`flex min-w-0 flex-col overflow-hidden border border-white/10 bg-[#0E0E13]/95 shadow-2xl shadow-black/60 ${
        isDrawer
          ? "h-full w-full rounded-none border-y-0 border-r-0"
          : "h-[680px] rounded-2xl xl:sticky xl:top-[68px] xl:h-[calc(100vh-88px)]"
      }`}
    >
      {/* Ambient top accent hairline */}
      <div className="h-[2px] w-full bg-gradient-to-r from-emerald-500/80 via-indigo-500/80 to-emerald-400/40" />

      {/* Studio Header */}
      <div className="border-b border-white/8 bg-gradient-to-b from-indigo-500/[0.07] to-transparent px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300 shadow-[0_0_20px_rgba(99,102,241,0.22)]">
              <Bot className="h-4 w-4" />
              <span
                className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0E0E13] ${
                  ollamaConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-semibold tracking-tight text-white">
                  Ollama Strategy Studio
                </h2>
                <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-indigo-300 uppercase">
                  Local AI
                </span>
              </div>
              <p className="font-mono text-[10px] text-zinc-400">
                {ollamaConnected ? "Connected • AST + Pytest Gated" : "Ollama Offline"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: "welcome",
                    role: "assistant",
                    mode: "chat",
                    timestamp: nowHHMM(),
                    text:
                      "Conversation cleared. Switch between Draft Strategy (build & verify Python code) and Ask / Refine (iterate on rules or inspect active run metrics).",
                  },
                ])
              }
              title="Clear conversation"
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Hide AI Studio"
                title="Hide AI Studio"
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Model Selector & Live Workbench Context Sync */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <select
            aria-label="Select local Ollama model"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 outline-none focus:border-indigo-400/60"
          >
            {modelChoices.map((m) => (
              <option key={m} value={m}>
                {m} {installedModels.includes(m) ? "• Ready" : "• Pull"}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2 py-1 font-mono text-[10px] text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>
              {context.symbol} &bull; {context.timeframe}
            </span>
          </div>
        </div>
      </div>

      {/* Offline Banner */}
      {!ollamaConnected && (
        <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            Start <code className="font-mono">ollama serve</code> locally to draft or chat. Charts
            &amp; backtesting continue offline.
          </span>
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
        <AnimatePresence initial={false}>
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const codeOpen = Boolean(expandedCodeIds[msg.id]);

            return (
              <motion.div
                key={msg.id}
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[95%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    isUser
                      ? "rounded-br-md border border-indigo-400/30 bg-gradient-to-br from-indigo-500/25 to-indigo-600/15 text-indigo-50"
                      : msg.error
                      ? "w-full rounded-bl-md border border-rose-500/30 bg-rose-500/10 text-rose-100"
                      : "w-full rounded-bl-md border border-white/8 bg-[#14141B] text-zinc-200"
                  }`}
                >
                  {/* Bubble meta */}
                  <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-500">
                    <span className="flex items-center gap-1">
                      {isUser ? (
                        <>
                          <span className="text-indigo-300">You</span>
                          <span className="rounded bg-white/5 px-1 text-[9px] uppercase">
                            {msg.mode}
                          </span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-2.5 w-2.5 text-emerald-400" />
                          <span className="text-zinc-300">QuantBench AI</span>
                        </>
                      )}
                    </span>
                    <span>{msg.timestamp}</span>
                  </div>

                  {/* Text content */}
                  <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                  {/* Chat -> Turn into Strategy quick bridge */}
                  {!isUser && msg.mode === "chat" && msg.id !== "welcome" && !msg.error && (
                    <div className="mt-2.5 border-t border-white/6 pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setMode("draft");
                          void sendMessage(
                            `Convert the strategy concept we just discussed into an executable Python strategy:\n${msg.text.slice(0, 600)}`,
                            "draft"
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Draft This as Executable Strategy</span>
                      </button>
                    </div>
                  )}

                  {/* Embedded Strategy Blueprint Card */}
                  {msg.draft && (
                    <div className="mt-3 space-y-2.5 border-t border-white/8 pt-3">
                      {/* Security & Smoke Check Badges */}
                      <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                        <div
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${
                            msg.draft.ast_validation?.valid
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          }`}
                        >
                          {msg.draft.ast_validation?.valid ? (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>
                            AST: {msg.draft.ast_validation?.valid ? "PASS" : "BLOCKED"}
                          </span>
                        </div>

                        <div
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${
                            msg.draft.smoke_test?.passed
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-zinc-700 bg-white/[0.03] text-zinc-400"
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Pytest:{" "}
                            {msg.draft.smoke_test
                              ? msg.draft.smoke_test.passed
                                ? "PASS"
                                : "FAIL"
                              : "SKIP"}
                          </span>
                        </div>
                      </div>

                      {msg.draft.ast_validation &&
                        msg.draft.ast_validation.errors.length > 0 && (
                          <ul className="list-disc space-y-0.5 pl-4 font-mono text-[10px] text-rose-300">
                            {msg.draft.ast_validation.errors.map((err, i) => (
                              <li key={i}>{err}</li>
                            ))}
                          </ul>
                        )}

                      {/* Spec Summary */}
                      {msg.draft.spec && (
                        <div className="rounded-xl border border-white/8 bg-[#0B0B0F] p-2.5">
                          <div className="font-mono text-xs font-semibold text-white">
                            {msg.draft.spec.name}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-400">
                            {msg.draft.spec.description}
                          </p>
                          <div className="mt-2 space-y-1 text-[11px]">
                            <div className="font-mono text-[9px] text-emerald-400 uppercase">
                              Entries
                            </div>
                            <ul className="list-disc pl-4 text-zinc-300">
                              {msg.draft.spec.entry_rules.map((r, idx) => (
                                <li key={idx}>{r}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      {/* Collapsible Code Preview */}
                      {msg.draft.python_code && (
                        <div className="overflow-hidden rounded-xl border border-white/8 bg-[#09090B]">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCodeIds((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="flex w-full items-center justify-between px-3 py-2 font-mono text-[10px] text-zinc-300 transition hover:bg-white/[0.03]"
                          >
                            <span className="flex items-center gap-1.5">
                              <Code2 className="h-3.5 w-3.5 text-indigo-400" />
                              <span>Inspect Generated Python Module</span>
                            </span>
                            {codeOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                            )}
                          </button>
                          {codeOpen && (
                            <pre className="max-h-56 overflow-auto border-t border-white/8 p-3 font-mono text-[10px] leading-relaxed text-zinc-200">
                              {msg.draft.python_code}
                            </pre>
                          )}
                        </div>
                      )}

                      {/* Registration Actions */}
                      {msg.registeredName ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 font-mono text-[11px] text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Registered &ldquo;{msg.registeredName}&rdquo; in Strategy Selector</span>
                        </div>
                      ) : (
                        msg.draft.ready_to_register && (
                          <div className="space-y-1.5">
                            <p className="text-[10px] leading-snug text-zinc-500">
                              {msg.draft.sandbox_notice}
                            </p>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={registeringId === msg.id}
                                onClick={() =>
                                  void handleRegisterFromCard(msg.id, msg.draft!, false)
                                }
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/12 px-2.5 py-2 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve &amp; Add</span>
                              </button>
                              <button
                                type="button"
                                disabled={registeringId === msg.id}
                                onClick={() =>
                                  void handleRegisterFromCard(msg.id, msg.draft!, true)
                                }
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-2 text-[11px] font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                              >
                                {registeringId === msg.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Play className="h-3.5 w-3.5" />
                                )}
                                <span>Add &amp; Backtest</span>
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
          <div className="flex items-center gap-2 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 font-mono text-[11px] text-indigo-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            <span>
              {mode === "draft"
                ? `Drafting via ${selectedModel}, validating AST & running pytest…`
                : `Thinking with ${selectedModel}…`}
            </span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Quick Prompt Chips + Integrated Composer */}
      <div className="border-t border-white/8 bg-[#0B0B10] p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {quickPrompts.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={busy}
              onClick={() => {
                setMode(qp.mode);
                void sendMessage(qp.prompt, qp.mode);
              }}
              className="rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-zinc-400 transition hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-zinc-100 disabled:opacity-50"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Mode Toggle */}
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-[#09090B] p-1 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setMode("draft")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
              mode === "draft"
                ? "bg-emerald-500/20 text-emerald-300 shadow-inner shadow-emerald-500/20"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <Wand2 className="h-3 w-3" />
            <span>Draft Strategy</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("chat")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
              mode === "chat"
                ? "bg-indigo-500/20 text-indigo-300 shadow-inner shadow-indigo-500/20"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>Ask / Refine</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="relative">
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
            placeholder={
              mode === "draft"
                ? `Describe a ${context.symbol} strategy to generate & verify…`
                : `Ask about ${context.symbol} metrics, risk, or rules…`
            }
            className="w-full resize-none rounded-xl border border-white/10 bg-[#13131A] py-2.5 pr-11 pl-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-400/60"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Send message to Ollama Strategy Studio"
            className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CornerDownLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
