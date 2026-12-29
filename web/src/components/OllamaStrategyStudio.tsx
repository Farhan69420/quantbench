"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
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
  expanded: boolean;
  onToggleExpanded: () => void;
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
  expanded,
  onToggleExpanded,
}: OllamaStrategyStudioProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const modelChoices = useMemo(() => {
    const set = new Set<string>();
    for (const m of installedModels) {
      if (m.trim()) set.add(m.trim());
    }
    if (defaultModel.trim()) set.add(defaultModel.trim());
    return Array.from(set);
  }, [installedModels, defaultModel]);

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
        "Connected directly to your strategy builder and active chart. Use Draft Strategy to generate an AST-verified Python strategy and run it on your chart in one click, or switch to Ask / Refine to iterate on rules and drawdown.",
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
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, busy]);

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
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            mode: "draft",
            timestamp: nowHHMM(),
            text: res.ok
              ? `Drafted and verified "${res.spec?.name ?? "strategy"}". Inspect the rules and Python code below, then click Approve & Add or Add & Backtest.`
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
      label: `${context.symbol} 20-Bar Breakout`,
      mode: "draft" as const,
      prompt: `Build a 20-bar Donchian breakout strategy for ${context.symbol} on ${context.timeframe} with protective stop at the opposite channel and 2.2R take-profit.`,
    },
    {
      label: "RSI Trend Pullback",
      mode: "draft" as const,
      prompt: `Create an RSI(14) trend pullback strategy with EMA(50) bias filter and 1.5x ATR stop-loss for ${context.symbol}.`,
    },
    {
      label: "Volatility Squeeze ORB",
      mode: "draft" as const,
      prompt: `Draft a range-compression breakout strategy on ${context.symbol} (${context.timeframe}) with ATR stop-loss and 2.0R target.`,
    },
    {
      label: "Diagnose Active Run",
      mode: "chat" as const,
      prompt: `Review my current ${context.symbol} (${context.timeframe}) ${context.strategyName} run metrics and suggest concrete improvements to Sharpe and drawdown.`,
    },
  ];

  return (
    <section
      id="ollama-strategy-builder"
      aria-label="Ollama AI Strategy Builder"
      className="relative min-w-0 overflow-hidden rounded-2xl border border-indigo-500/25 bg-[#0F0F15] shadow-[0_0_40px_rgba(99,102,241,0.08)]"
    >
      {/* Top Emerald/Indigo Gradient Accent */}
      <div className="h-[2px] w-full bg-gradient-to-r from-emerald-500 via-indigo-500 to-emerald-400/50" />

      {/* Integrated Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-gradient-to-r from-indigo-500/[0.08] via-transparent to-emerald-500/[0.05] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300 shadow-[0_0_20px_rgba(99,102,241,0.2)]">
            <Bot className="h-4.5 w-4.5" />
            <span
              className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0F0F15] ${
                ollamaConnected ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Ollama AI Strategy Builder
              </h2>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                {context.symbol} &bull; {context.timeframe} &bull; {context.strategyName}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
              {ollamaConnected
                ? "Local Ollama Connected • AST Allowlist + Isolated Pytest Verified"
                : "Local Ollama Offline • Start ollama serve to draft strategies"}
            </p>
          </div>
        </div>

        {/* Right Controls: Mode Toggle + Model Selector + Clear + Collapse */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/8 bg-[#09090B] p-0.5 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setMode("draft")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "draft"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Wand2 className="h-3 w-3" />
              <span>Draft Strategy</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("chat")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "chat"
                  ? "bg-indigo-500/20 text-indigo-300"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <MessageSquare className="h-3 w-3" />
              <span>Ask / Refine</span>
            </button>
          </div>

          <select
            aria-label="Select local Ollama model"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 outline-none focus:border-indigo-400/60"
          >
            {modelChoices.map((m) => (
              <option key={m} value={m}>
                {m} {installedModels.includes(m) ? "• Ready" : "• Pull"}
              </option>
            ))}
          </select>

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
                    "Conversation cleared. Use Draft Strategy to build & verify a new Python strategy, or Ask / Refine to discuss indicators and active run metrics.",
                },
              ])
            }
            title="Clear chat"
            className="rounded-lg border border-white/8 p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label={expanded ? "Collapse AI Strategy Builder" : "Expand AI Strategy Builder"}
            className="inline-flex items-center gap-1 rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5 font-mono text-[11px] text-zinc-400 transition hover:bg-white/5 hover:text-white"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Minimize</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Expand</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Body right inside the Dashboard */}
      {expanded && (
        <div>
          {!ollamaConnected && (
            <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Local Ollama is unreachable. Run <code className="font-mono">ollama serve</code> to
                enable drafting and chat; backtesting and charts continue normally offline.
              </span>
            </div>
          )}

          {/* Chat Message Thread */}
          <div
            ref={scrollContainerRef}
            className="max-h-[360px] min-h-[150px] space-y-3 overflow-y-auto px-4 py-3.5"
          >
            <AnimatePresence initial={false}>
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const codeOpen = Boolean(expandedCodeIds[msg.id]);

                return (
                  <motion.div
                    key={msg.id}
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        isUser
                          ? "max-w-[85%] rounded-br-md border border-indigo-400/30 bg-gradient-to-br from-indigo-500/25 to-indigo-600/15 text-indigo-50"
                          : msg.error
                          ? "w-full rounded-bl-md border border-rose-500/30 bg-rose-500/10 text-rose-100"
                          : "w-full rounded-bl-md border border-white/8 bg-[#15151D] text-zinc-200"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-500">
                        <span className="flex items-center gap-1.5">
                          {isUser ? (
                            <>
                              <span className="text-indigo-300">You</span>
                              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase">
                                {msg.mode}
                              </span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-3 w-3 text-emerald-400" />
                              <span className="text-zinc-300">QuantBench AI</span>
                            </>
                          )}
                        </span>
                        <span>{msg.timestamp}</span>
                      </div>

                      <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                      {/* Turn chat insight straight into a strategy */}
                      {!isUser && msg.mode === "chat" && msg.id !== "welcome" && !msg.error && (
                        <div className="mt-2.5 border-t border-white/6 pt-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setMode("draft");
                              void sendMessage(
                                `Convert this strategy idea into an executable Python strategy:\n${msg.text.slice(0, 600)}`,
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

                      {/* Full-Width Embedded Strategy Blueprint Card */}
                      {msg.draft && (
                        <div className="mt-3 space-y-3 border-t border-white/8 pt-3">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                                msg.draft.ast_validation?.valid
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                              }`}
                            >
                              {msg.draft.ast_validation?.valid ? (
                                <ShieldCheck className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              )}
                              <span>
                                AST Allowlist:{" "}
                                {msg.draft.ast_validation?.valid ? "PASSED" : "BLOCKED"}
                              </span>
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                                msg.draft.smoke_test?.passed
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : "border-zinc-700 bg-white/[0.03] text-zinc-400"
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

                          {msg.draft.ast_validation &&
                            msg.draft.ast_validation.errors.length > 0 && (
                              <ul className="list-disc space-y-0.5 pl-4 font-mono text-[11px] text-rose-300">
                                {msg.draft.ast_validation.errors.map((err, i) => (
                                  <li key={i}>{err}</li>
                                ))}
                              </ul>
                            )}

                          {msg.draft.spec && (
                            <div className="rounded-xl border border-white/8 bg-[#0B0B10] p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-mono text-xs font-semibold text-white">
                                  {msg.draft.spec.name}
                                </div>
                                <span className="font-mono text-[10px] text-zinc-500">
                                  {msg.draft.spec.indicators.join(" • ")}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-zinc-400">
                                {msg.draft.spec.description}
                              </p>
                              <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                                <div>
                                  <div className="font-mono text-[10px] text-emerald-400 uppercase">
                                    Entry Rules
                                  </div>
                                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-300">
                                    {msg.draft.spec.entry_rules.map((r, idx) => (
                                      <li key={idx}>{r}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div>
                                  <div className="font-mono text-[10px] text-indigo-400 uppercase">
                                    Exit &amp; Risk Rules
                                  </div>
                                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-300">
                                    {msg.draft.spec.exit_rules.map((r, idx) => (
                                      <li key={idx}>{r}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            </div>
                          )}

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
                                className="flex w-full items-center justify-between px-3 py-2 font-mono text-[11px] text-zinc-300 transition hover:bg-white/[0.03]"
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
                                <pre className="max-h-64 overflow-auto border-t border-white/8 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                                  {msg.draft.python_code}
                                </pre>
                              )}
                            </div>
                          )}

                          {msg.registeredName ? (
                            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-xs text-emerald-300">
                              <CheckCircle2 className="h-4 w-4" />
                              <span>
                                Registered &ldquo;{msg.registeredName}&rdquo; and selected in
                                Strategy Builder
                              </span>
                            </div>
                          ) : (
                            msg.draft.ready_to_register && (
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-[11px] text-zinc-500">
                                  {msg.draft.sandbox_notice}
                                </p>
                                <div className="flex shrink-0 items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={registeringId === msg.id}
                                    onClick={() =>
                                      void handleRegisterFromCard(msg.id, msg.draft!, false)
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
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
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                                  >
                                    {registeringId === msg.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Play className="h-3.5 w-3.5" />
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
              <div className="flex items-center gap-2 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 px-4 py-2.5 font-mono text-xs text-indigo-200">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                <span>
                  {mode === "draft"
                    ? `Drafting via ${selectedModel}, validating AST allowlist & running pytest…`
                    : `Thinking with ${selectedModel}…`}
                </span>
              </div>
            )}
          </div>

          {/* Bottom Inline Composer & Quick Strategy Chips */}
          <div className="border-t border-white/8 bg-[#0B0B10] px-4 py-3">
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-zinc-500 uppercase">Quick Ideas:</span>
              {quickPrompts.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode(qp.mode);
                    void sendMessage(qp.prompt, qp.mode);
                  }}
                  className="rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-zinc-300 transition hover:border-indigo-400/45 hover:bg-indigo-500/12 hover:text-white disabled:opacity-50"
                >
                  {qp.label}
                </button>
              ))}
            </div>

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
                placeholder={
                  mode === "draft"
                    ? `Describe a ${context.symbol} (${context.timeframe}) strategy to generate, AST-verify, and backtest…`
                    : `Ask QuantBench AI about your ${context.symbol} run metrics, stop placement, or strategy logic…`
                }
                className="min-w-0 flex-1 resize-none rounded-xl border border-white/10 bg-[#14141C] px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-400/60"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="inline-flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-emerald-500 px-4 text-xs font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.28)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CornerDownLeft className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {mode === "draft" ? "Draft & Verify" : "Send"}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
