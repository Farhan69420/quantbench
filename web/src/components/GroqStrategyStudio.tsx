"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRightLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  KeyRound,
  Layers,
  Loader2,
  Paperclip,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  ApiMissingKeyError,
  ApiRateLimitError,
  GROQ_CONSOLE_KEYS_URL,
  agentTurnApi,
  clearStoredGroqApiKey,
  extractPdfPaperApi,
  getStoredGroqApiKey,
  registerStrategyApi,
  runBacktestApi,
  setStoredGroqApiKey,
  type BacktestPayload,
} from "@/lib/api";
import type {
  AgentStrategyBrief,
  DraftStrategyResponse,
  ExtractedPdfPaper,
  GroqModelStatus,
  RunDetail,
  RunMetrics,
  Timeframe,
} from "@/lib/types";
import { AnimatedSparkles } from "@/components/animate-ui/icons";
import { QuantMarkdownText, QuantThinkingLoader } from "./QuantChatHelpers";

interface StudioMessage {
  id: string;
  role: "user" | "assistant";
  action?: "converse" | "build_and_test";
  text: string;
  apiContent?: string;
  attachedPdf?: {
    filename: string;
    pageCount: number;
    extractedChars: number;
  };
  timestamp: string;
  elapsedSec?: number;
  promptRef?: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  fallbackReason?: string | null;
  strategyBrief?: AgentStrategyBrief | null;
  quickReplies?: string[];
  draft?: DraftStrategyResponse | null;
  error?: string | null;
  needsApiKey?: boolean;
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
  byokMode?: boolean;
  defaultModel: string;
  models: GroqModelStatus[];
  onModelsUpdated: (models: GroqModelStatus[]) => void;
  onUserKeyChange?: (hasKey: boolean) => void;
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
  externalPrompt?: { id: number; text: string } | null;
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
  byokMode = false,
  defaultModel,
  models,
  onModelsUpdated,
  onUserKeyChange,
  context,
  onRegistered,
  onAgentBacktestComplete,
  expanded,
  onToggleExpanded,
  externalPrompt,
}: GroqStrategyStudioProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Strategy PDF / Research Paper Upload State
  const [attachedPaper, setAttachedPaper] = useState<ExtractedPdfPaper | null>(null);
  const [pdfSentInThread, setPdfSentInThread] = useState<boolean>(false);
  const [pdfUploading, setPdfUploading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState<boolean>(false);
  const [isDraggingPdf, setIsDraggingPdf] = useState<boolean>(false);

  const modelPool = models.length > 0 ? models : DEFAULT_FALLBACK_MODELS;

  // Bring Your Own Groq API Key (stored strictly in user's browser localStorage)
  const [userApiKey, setUserApiKey] = useState<string>("");
  const [keyDraft, setKeyDraft] = useState<string>("");
  const [showKeyPanel, setShowKeyPanel] = useState<boolean>(false);
  const [revealKey, setRevealKey] = useState<boolean>(false);
  const [keyPulse, setKeyPulse] = useState<boolean>(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  useEffect(() => {
    const saved = getStoredGroqApiKey();
    if (saved) {
      setUserApiKey(saved);
      setKeyDraft(saved);
      onUserKeyChange?.(true);
    }
  }, [onUserKeyChange]);

  const effectiveGroqReady = Boolean(userApiKey) || (!byokMode && groqConfigured);

  useEffect(() => {
    if (!effectiveGroqReady) {
      setShowKeyPanel(true);
    }
  }, [effectiveGroqReady]);

  const promptForApiKey = (attemptedPrompt?: string) => {
    setShowKeyPanel(true);
    setKeyPulse(true);
    if (attemptedPrompt) {
      setQueuedPrompt(attemptedPrompt);
    }
    window.setTimeout(() => {
      keyInputRef.current?.focus();
    }, 60);
    window.setTimeout(() => setKeyPulse(false), 1800);
  };

  const handleSaveApiKey = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = keyDraft.trim();
    if (!cleaned) return;
    setStoredGroqApiKey(cleaned);
    setUserApiKey(cleaned);
    onUserKeyChange?.(true);
    setShowKeyPanel(false);
    setKeyPulse(false);

    if (queuedPrompt) {
      const toSend = queuedPrompt;
      setQueuedPrompt(null);
      window.setTimeout(() => {
        void sendMessage(toSend, true);
      }, 40);
    }
  };

  const handleClearApiKey = () => {
    clearStoredGroqApiKey();
    setUserApiKey("");
    setKeyDraft("");
    onUserKeyChange?.(false);
    setShowKeyPanel(true);
  };

  const maskedKeyLabel = userApiKey
    ? `${userApiKey.slice(0, 6)}•••${userApiKey.slice(-3)}`
    : null;

  const [selectedModel, setSelectedModel] = useState<string>(
    defaultModel || "openai/gpt-oss-120b"
  );
  const [autoFallback, setAutoFallback] = useState<boolean>(true);
  const [autoBacktest, setAutoBacktest] = useState<boolean>(true);
  const [showSettingsRow, setShowSettingsRow] = useState<boolean>(false);
  const [input, setInput] = useState<string>("");

  useEffect(() => {
    if (externalPrompt && externalPrompt.text) {
      setInput(externalPrompt.text);
    }
  }, [externalPrompt]);
  const [busy, setBusy] = useState<boolean>(false);
  const [busyStage, setBusyStage] = useState<string>("Thinking through your rules…");
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [expandedCodeIds, setExpandedCodeIds] = useState<Record<string, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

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

  const heroPills = useMemo(
    () => [
      {
        label: `Design a ${context.symbol} strategy`,
        prompt: `Help me design a high-probability ${context.symbol} strategy on ${context.timeframe} bars. Ask me about my preferred trading style, session, and risk-reward before building it.`,
      },
      {
        label: `Build & backtest ${context.symbol} Breakout`,
        prompt: `Build and backtest a 20-bar Donchian breakout strategy on ${context.symbol} (${context.timeframe}) with 1.5x ATR stop-loss and 2.2R take-profit across 2 years of live data.`,
      },
      {
        label: "Build NQ 5m EMA + RSI Pullback",
        prompt:
          "Build and backtest an EMA(50) trend filter + RSI(14) pullback strategy on NQ 5m bars with a 1.5x ATR protective stop and 2.0R take-profit.",
      },
      {
        label: "Audit my active backtest",
        prompt: `Analyze my active ${context.symbol} (${context.timeframe}) ${context.strategyName} backtest metrics and recommend concrete entry, stop-loss, or session improvements.`,
      },
      {
        label: "Optimize for Prop Firm",
        prompt: `How should we tune risk per trade, daily drawdown lockout, and strategy rules on ${context.symbol} to maximize pass odds on an FTMO 2-Step challenge?`,
      },
    ],
    [context.symbol, context.timeframe, context.strategyName]
  );

  const handlePdfFile = async (file: File | null | undefined) => {
    if (!file) return;
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setPdfError("Please upload a PDF (.pdf) strategy document or research paper.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setPdfError("PDF exceeds the 15 MB upload limit.");
      return;
    }

    setPdfUploading(true);
    setPdfError(null);
    setPdfPreviewOpen(false);
    try {
      const extracted = await extractPdfPaperApi(file);
      setAttachedPaper(extracted);
      setPdfSentInThread(false);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : "Could not extract text from the uploaded PDF."
      );
    } finally {
      setPdfUploading(false);
      if (pdfInputRef.current) {
        pdfInputRef.current.value = "";
      }
    }
  };

  const handleRemovePaper = () => {
    setAttachedPaper(null);
    setPdfSentInThread(false);
    setPdfError(null);
    setPdfPreviewOpen(false);
  };

  const buildContextPayload = (longUserInput?: string): Record<string, unknown> => ({
    symbol: context.symbol,
    timeframe: context.timeframe,
    lookback_days: context.lookbackDays,
    leverage: context.leverage,
    active_strategy: context.strategyName,
    spread_bps: context.spreadBps,
    commission_per_lot_usd: context.commissionPerLot,
    risk_per_trade_pct: context.riskPerTradePct,
    daily_lockout_pct: context.dailyLockoutPct,
    full_strategy_input:
      longUserInput && longUserInput.length > 3500 ? longUserInput.slice(0, 10000) : null,
    attached_paper: attachedPaper
      ? {
          filename: attachedPaper.filename,
          page_count: attachedPaper.page_count,
          detected_sections: attachedPaper.detected_sections,
          truncated: attachedPaper.truncated,
          text: attachedPaper.text.slice(0, 8500),
        }
      : null,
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

  const sendMessage = async (promptText: string, bypassKeyCheck: boolean = false) => {
    const rawTrimmed = promptText.trim();
    const trimmed =
      rawTrimmed ||
      (attachedPaper
        ? `Scan the attached strategy PDF (${attachedPaper.filename}) and extract its exact entry, exit, indicator, and risk rules so we can implement and backtest it on ${context.symbol} (${context.timeframe}).`
        : "");
    if (!trimmed || busy || pdfUploading) return;

    // Client-side BYOK fallback: guide user to paste their Groq key before calling the API
    if (!bypassKeyCheck && !effectiveGroqReady) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: "user",
          text: trimmed,
          attachedPdf: attachedPaper
            ? {
                filename: attachedPaper.filename,
                pageCount: attachedPaper.page_count,
                extractedChars: attachedPaper.extracted_chars,
              }
            : undefined,
          timestamp: nowHHMM(),
        },
        {
          id: `byok-${Date.now() + 1}`,
          role: "assistant",
          timestamp: nowHHMM(),
          needsApiKey: true,
          text:
            "Before we start designing or backtesting strategies, please paste your free Groq API key in the key box above. " +
            "Your key stays strictly in your browser (localStorage) and is forwarded securely per request. Once you click Save Key, I'll automatically answer your message!",
        },
      ]);
      setInput("");
      promptForApiKey(trimmed);
      return;
    }

    const includePaperInMessage = Boolean(attachedPaper && !pdfSentInThread);
    // Keep each wire message safely <= 3800 chars (backward-compatible with 4000-char schemas);
    // full PDF text & any >3500-char pasted script are always passed verbatim in context.
    const WIRE_MSG_LIMIT = 3800;
    const wireText =
      trimmed.length > WIRE_MSG_LIMIT
        ? `${trimmed.slice(0, WIRE_MSG_LIMIT - 120)}\n\n[... full strategy text passed in context.full_strategy_input]`
        : trimmed;
    const apiContent =
      includePaperInMessage && attachedPaper
        ? `${wireText}\n\n[Attached Strategy PDF: ${attachedPaper.filename} (${attachedPaper.page_count} pages) — full extracted text provided in context.attached_paper.text]`.slice(
            0,
            WIRE_MSG_LIMIT
          )
        : wireText;

    const userMsg: StudioMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      apiContent,
      attachedPdf:
        includePaperInMessage && attachedPaper
          ? {
              filename: attachedPaper.filename,
              pageCount: attachedPaper.page_count,
              extractedChars: attachedPaper.extracted_chars,
            }
          : undefined,
      timestamp: nowHHMM(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (includePaperInMessage) {
      setPdfSentInThread(true);
    }
    setInput("");
    setBusy(true);
    setBusyStage(
      attachedPaper
        ? `Scanning ${attachedPaper.filename} • extracting rules & verifying strategy…`
        : autoBacktest
        ? "Agent reasoning • coding, verifying & backtesting if ready…"
        : "Agent reasoning through your strategy…"
    );
    setFallbackNotice(null);
    setExhaustedBanner(null);
    const turnStartedAt = Date.now();

    try {
      const apiMessages = nextHistory
        .filter((m) => !m.error)
        .slice(-14)
        .map((m) => {
          const raw = m.apiContent || m.text;
          return {
            role: m.role,
            content: raw.length > WIRE_MSG_LIMIT ? raw.slice(0, WIRE_MSG_LIMIT) : raw,
          };
        });

      // Step 1: Ask the agent to converse OR generate + AST/smoke-verify Python code.
      // Splitting codegen and backtesting into two fast requests prevents cloud proxy timeouts
      // and guarantees your verified strategy is preserved even if market data takes time to load.
      const res = await agentTurnApi({
        messages: apiMessages,
        context: buildContextPayload(trimmed),
        model: selectedModel,
        auto_fallback: autoFallback,
        auto_backtest: false,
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

      const assistantMsgId = `a-${Date.now()}`;
      const elapsedSec = Number(((Date.now() - turnStartedAt) / 1000).toFixed(1));
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: "assistant",
          action: res.action,
          timestamp: nowHHMM(),
          elapsedSec,
          promptRef: trimmed,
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

      // Step 2: If Auto-Backtest is ON and the generated strategy passed AST + smoke checks,
      // register and run the backtest in a dedicated request so the UI updates step by step!
      if (
        autoBacktest &&
        res.action === "build_and_test" &&
        res.draft?.ready_to_register &&
        res.draft.strategy_spec &&
        res.draft.python_code
      ) {
        const validTfs = new Set(["5m", "15m", "1h", "4h", "1d"]);
        const targetSym = res.backtest_symbol || context.symbol;
        const targetTf = (
          res.backtest_timeframe && validTfs.has(res.backtest_timeframe)
            ? res.backtest_timeframe
            : context.timeframe
        ) as Timeframe;
        const targetLookback =
          res.strategy_brief?.lookback_days &&
          res.strategy_brief.lookback_days >= 2 &&
          res.strategy_brief.lookback_days <= 1825
            ? res.strategy_brief.lookback_days
            : context.lookbackDays;

        setBusyStage(
          `Strategy verified! Running ${targetSym} ${targetTf.toUpperCase()} backtest (${targetLookback}d)…`
        );
        try {
          const reg = await registerStrategyApi(res.draft.strategy_spec, res.draft.python_code);
          // Immediately refresh Strategy dropdown list so the user's new strategy is always saved & visible
          await onRegistered(reg.name, false);
          const bt = await runBacktestApi({
            symbol: targetSym,
            timeframe: targetTf,
            strategy_name: reg.name,
            lookback_days: targetLookback,
            dry_run: context.dryRun,
            broker_override: context.brokerOverride,
          });
          const m = bt.metrics;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? {
                    ...msg,
                    registeredName: reg.name,
                    backtestRunId: bt.run_id,
                    backtestSymbol: targetSym,
                    backtestTimeframe: targetTf,
                    backtestMetrics: m,
                    text: `${msg.text}\n\nBacktested \`${reg.name}\` on **${targetSym} (${targetTf}, ${targetLookback}d)**: Return **${
                      m.total_return_pct >= 0 ? "+" : ""
                    }${m.total_return_pct.toFixed(2)}%** | Sharpe **${m.sharpe_ratio.toFixed(
                      2
                    )}** | PF **${m.profit_factor.toFixed(2)}** | Max DD **${m.max_drawdown_pct.toFixed(
                      2
                    )}%** | **${m.trade_count}** trades. Loaded onto your chart & Prop Firm Lab below!`,
                  }
                : msg
            )
          );
          await onAgentBacktestComplete({
            runId: bt.run_id,
            strategyName: reg.name,
            symbol: targetSym,
            timeframe: targetTf,
          });
        } catch (btErr) {
          const btErrMsg =
            btErr instanceof Error ? btErr.message : "Backtest request timed out.";
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? {
                    ...msg,
                    text: `${msg.text}\n\nStrategy passed AST & smoke verification! Auto-backtest hit an issue (${btErrMsg}) — click **Register & Run** below to retry without regenerating the code.`,
                  }
                : msg
            )
          );
        }
      } else if (res.backtest_run_id && res.registered_name) {
        await onAgentBacktestComplete({
          runId: res.backtest_run_id,
          strategyName: res.registered_name,
          symbol: res.backtest_symbol || context.symbol,
          timeframe: (res.backtest_timeframe as Timeframe) || context.timeframe,
        });
      }
    } catch (err) {
      if (err instanceof ApiMissingKeyError) {
        setMessages((prev) => [
          ...prev,
          {
            id: `byok-srv-${Date.now()}`,
            role: "assistant",
            timestamp: nowHHMM(),
            needsApiKey: true,
            text:
              "This deployment uses Bring Your Own Groq API Key. Please paste your free Groq API key above and click Save Key — your message is queued and will run automatically.",
          },
        ]);
        promptForApiKey(trimmed);
      } else if (err instanceof ApiRateLimitError) {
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
      ? `${activeQuotaModel.remaining_requests}/${activeQuotaModel.rpd_limit} left today`
      : `${activeQuotaModel?.rpd_limit ?? 100}/100 left today`;

  return (
    <section
      id="ai-strategy-builder"
      aria-label="QuantBench AI Strategy Agent"
      className="relative mx-auto w-full max-w-[1180px] pt-2 pb-1"
    >
      {/* NeuroPilot-Style Centered Editorial Header + Animated Lucide Badge */}
      <div className="mb-5 text-center">
        <div className="mb-2.5 flex justify-center">
          <span className="liquid-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-[11px] text-violet-200">
            <AnimatedSparkles size={14} className="text-violet-300" />
            <span>QuantBench Strategy Agent</span>
          </span>
        </div>
        <h1 className="bg-gradient-to-b from-white via-white to-violet-200/80 bg-clip-text text-3xl font-semibold tracking-tight text-transparent sm:text-4xl">
          Describe Your Edge. Backtest Automatically.
        </h1>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 font-mono text-[10px] text-zinc-300">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 backdrop-blur-md">
            <Layers className="h-3 w-3 text-cyan-300" />
            <span>2Y Live Massive Feeds</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 backdrop-blur-md">
            <ShieldCheck className="h-3 w-3 text-emerald-300" />
            <span>AST + Pytest Verified</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 backdrop-blur-md">
            <Zap className="h-3 w-3 text-amber-300" />
            <span>Conversational Auto-Backtest</span>
          </span>
        </div>
      </div>

      {/* Animated Rotating Multi-Color Aurora Border Command Shell (Supports PDF Drag & Drop) */}
      <div
        className="aurora-command-shell"
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDraggingPdf) setIsDraggingPdf(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingPdf(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingPdf(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handlePdfFile(dropped);
        }}
      >
        <div className="aurora-command-inner relative p-4 sm:p-5">
          {isDraggingPdf && (
            <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-300/75 bg-[#0D0A18]/90 backdrop-blur-md">
              <FileUp className="h-8 w-8 text-violet-300" />
              <div className="text-sm font-semibold text-white">
                Drop strategy PDF or research paper to scan
              </div>
              <div className="font-mono text-[11px] text-zinc-400">
                Up to 15 MB &bull; extracts methodology, indicators, entry/exit &amp; risk rules
              </div>
            </div>
          )}
          {/* Bring Your Own Groq API Key Bar (Always accessible + highlighted fallback when chatting without a key) */}
          <AnimatePresence initial={false}>
            {(showKeyPanel || !effectiveGroqReady) && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                className="mb-3.5 overflow-hidden"
              >
                <div
                  className={`rounded-2xl border p-3.5 transition-all ${
                    keyPulse
                      ? "border-amber-300/80 bg-amber-400/15 shadow-[0_0_28px_rgba(251,191,36,0.28)]"
                      : "border-violet-300/25 bg-white/[0.04]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                      <span>Bring Your Own Groq API Key (stored locally in your browser)</span>
                    </div>

                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-300">
                      <span>Get your own API key:</span>
                      <a
                        href={GROQ_CONSOLE_KEYS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-violet-300/35 bg-violet-500/20 px-2.5 py-0.5 font-semibold text-violet-200 transition hover:bg-violet-500/35 hover:text-white"
                      >
                        <span>console.groq.com/keys</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <form
                    onSubmit={handleSaveApiKey}
                    className="mt-2.5 flex flex-wrap items-center gap-2"
                  >
                    <div className="relative min-w-[220px] flex-1">
                      <input
                        ref={keyInputRef}
                        type={revealKey ? "text" : "password"}
                        value={keyDraft}
                        onChange={(e) => setKeyDraft(e.target.value)}
                        placeholder="Paste your Groq API key (gsk_...) to start chatting"
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-white/12 bg-black/55 py-2 pr-9 pl-3 font-mono text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-300/60"
                      />
                      <button
                        type="button"
                        onClick={() => setRevealKey((v) => !v)}
                        aria-label={revealKey ? "Hide API key" : "Show API key"}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-white"
                      >
                        {revealKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={!keyDraft.trim()}
                      className="rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-500 px-4 py-2 font-mono text-xs font-semibold text-white shadow-[0_0_20px_rgba(139,92,246,0.38)] transition hover:brightness-110 disabled:opacity-40"
                    >
                      {queuedPrompt ? "Save Key & Send" : "Save Key"}
                    </button>

                    {userApiKey && (
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-200 transition hover:bg-rose-500/20"
                      >
                        Clear
                      </button>
                    )}
                  </form>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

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

          {/* Live Agentic Conversation Thread (Modern Antigravity / Claude / Gemini Editorial Layout) */}
          {expanded && (messages.length > 0 || busy) && (
            <div
              ref={scrollContainerRef}
              className="mb-5 max-h-[540px] space-y-6 overflow-y-auto border-b border-white/10 pb-5 pr-2"
            >
              <AnimatePresence initial={false}>
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  const codeOpen = Boolean(expandedCodeIds[msg.id]);

                  if (isUser) {
                    return (
                      <motion.div
                        key={msg.id}
                        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22 }}
                        className="flex justify-end"
                      >
                        <div className="max-w-[82%] rounded-[24px] rounded-br-md border border-violet-300/25 bg-gradient-to-br from-orange-500/18 via-violet-500/20 to-sky-500/18 px-5 py-3.5 text-zinc-50 shadow-[0_8px_30px_rgba(0,0,0,0.22)] backdrop-blur-md">
                          <div className="mb-1 flex items-center justify-end gap-2 font-mono text-[10.5px] text-zinc-400">
                            <span className="font-semibold text-orange-200">You</span>
                            <span>&bull;</span>
                            <span>{msg.timestamp}</span>
                          </div>
                          {msg.attachedPdf && (
                            <div className="mb-2 inline-flex items-center gap-2 rounded-xl border border-violet-300/30 bg-black/35 px-3 py-1.5 font-mono text-[11px] text-violet-100">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                              <span className="max-w-[220px] truncate font-semibold">
                                {msg.attachedPdf.filename}
                              </span>
                              <span className="text-zinc-400">
                                {msg.attachedPdf.pageCount}{" "}
                                {msg.attachedPdf.pageCount === 1 ? "page" : "pages"}
                              </span>
                            </div>
                          )}
                          <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.65] text-white sm:text-[16px]">
                            {msg.text}
                          </div>
                        </div>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.div
                      key={msg.id}
                      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.24 }}
                      className="group flex items-start gap-3.5"
                    >
                      {/* Assistant Glowing Avatar Orb */}
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border shadow-[0_0_20px_rgba(139,92,246,0.25)] ${
                          msg.error
                            ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
                            : "border-violet-300/35 bg-gradient-to-br from-violet-500/28 via-indigo-500/20 to-sky-500/20 text-violet-200"
                        }`}
                      >
                        {msg.error ? (
                          <ShieldAlert className="h-4 w-4" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                      </div>

                      {/* Clean Open Assistant Reply Column */}
                      <div
                        className={`min-w-0 flex-1 rounded-[24px] px-4 py-3.5 sm:px-5 sm:py-4 ${
                          msg.error
                            ? "border border-rose-400/30 bg-rose-500/10 text-rose-100"
                            : "border border-white/8 bg-white/[0.028] text-zinc-100 backdrop-blur-md"
                        }`}
                      >
                        {/* Header Row */}
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-semibold tracking-tight text-white">
                              QuantBench Agent
                            </span>
                            {msg.modelUsed && (
                              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
                                {msg.modelUsed}
                              </span>
                            )}
                            {msg.action === "build_and_test" && (
                              <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-200">
                                Build &amp; Test
                              </span>
                            )}
                            {msg.fallbackTriggered && (
                              <span className="rounded-full border border-violet-300/30 bg-violet-400/20 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
                                Auto-Fallback
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 font-mono text-[10.5px] text-zinc-500">
                            {msg.elapsedSec !== undefined && (
                              <span className="text-zinc-400">{msg.elapsedSec.toFixed(1)}s</span>
                            )}
                            <span>{msg.timestamp}</span>
                          </div>
                        </div>

                        {/* Rich Markdown Editorial Reply Body */}
                        <QuantMarkdownText text={msg.text} />

                        {/* Interactive BYOK Fallback Action Strip inside Fallback Reply */}
                        {msg.needsApiKey && (
                          <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-3 font-mono text-xs">
                            <button
                              type="button"
                              onClick={() => promptForApiKey()}
                              className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-4 py-1.5 font-semibold text-zinc-950 transition hover:bg-amber-200"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>Paste Your Groq API Key</span>
                            </button>
                            <span className="text-zinc-400">Get your own API key:</span>
                            <a
                              href={GROQ_CONSOLE_KEYS_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-violet-300 underline decoration-violet-400/50 underline-offset-2 hover:text-white"
                            >
                              <span>console.groq.com/keys</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}

                        {/* Live Strategy Rule Brief Card (while collaborating before/during build) */}
                        {msg.strategyBrief &&
                          (msg.strategyBrief.summary ||
                            msg.strategyBrief.entry_rules.length > 0 ||
                            msg.strategyBrief.exit_rules.length > 0) && (
                            <div className="mt-4 rounded-2xl border border-violet-300/25 bg-black/45 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-semibold text-violet-200 uppercase">
                                  Agreed Strategy Rules
                                </span>
                                <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10.5px] text-zinc-200">
                                  {msg.strategyBrief.symbol || context.symbol} &bull;{" "}
                                  {(msg.strategyBrief.timeframe || context.timeframe).toUpperCase()}{" "}
                                  &bull; {msg.strategyBrief.lookback_days || context.lookbackDays}d
                                </span>
                              </div>
                              {msg.strategyBrief.summary && (
                                <p className="mt-2 text-[14px] leading-relaxed text-zinc-200">
                                  {msg.strategyBrief.summary}
                                </p>
                              )}
                              <div className="mt-3 grid gap-3.5 sm:grid-cols-3">
                                {msg.strategyBrief.entry_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10.5px] font-semibold text-emerald-300 uppercase">
                                      Entries
                                    </div>
                                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-zinc-200">
                                      {msg.strategyBrief.entry_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {msg.strategyBrief.exit_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10.5px] font-semibold text-sky-300 uppercase">
                                      Exits
                                    </div>
                                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-zinc-200">
                                      {msg.strategyBrief.exit_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {msg.strategyBrief.risk_rules.length > 0 && (
                                  <div>
                                    <div className="font-mono text-[10.5px] font-semibold text-amber-300 uppercase">
                                      Risk
                                    </div>
                                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-zinc-200">
                                      {msg.strategyBrief.risk_rules.map((r, i) => (
                                        <li key={i}>{r}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>

                              {msg.action === "converse" && !msg.backtestRunId && (
                                <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void sendMessage(
                                        "These rules look great — code, smoke-test, register, and backtest this strategy now on the 2-year Massive feed."
                                      )
                                    }
                                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-orange-400 via-violet-500 to-sky-400 px-4 py-2 font-mono text-xs font-semibold text-white shadow-[0_0_24px_rgba(139,92,246,0.45)] transition hover:brightness-110"
                                  >
                                    <Wand2 className="h-3.5 w-3.5" />
                                    <span>Approve Rules &amp; Backtest Now</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                        {/* Auto-Backtest Telemetry Banner */}
                        {msg.backtestMetrics && msg.registeredName && (
                          <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 p-3.5 font-mono sm:grid-cols-4">
                            <div>
                              <div className="text-[10px] text-emerald-200/75 uppercase">Return</div>
                              <div className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                                {msg.backtestMetrics.total_return_pct >= 0 ? "+" : ""}
                                {msg.backtestMetrics.total_return_pct.toFixed(2)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-emerald-200/75 uppercase">Sharpe</div>
                              <div className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                                {msg.backtestMetrics.sharpe_ratio.toFixed(2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-emerald-200/75 uppercase">Max DD</div>
                              <div className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                                -{Math.abs(msg.backtestMetrics.max_drawdown_pct).toFixed(2)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-emerald-200/75 uppercase">Trades</div>
                              <div className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                                {msg.backtestMetrics.trade_count} (WR{" "}
                                {msg.backtestMetrics.win_rate_pct.toFixed(1)}%)
                              </div>
                            </div>
                          </div>
                        )}

                        {/* AST / Smoke Verification & Code Inspector (only when code ran) */}
                        {msg.draft &&
                          (msg.draft.ast_validation ||
                            msg.draft.strategy_spec ||
                            msg.draft.python_code) && (
                            <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3.5">
                              {msg.draft.ast_validation && (
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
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
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
                                      msg.draft.smoke_test?.passed
                                        ? "border-emerald-300/35 bg-emerald-400/12 text-emerald-200"
                                        : "border-white/10 bg-white/[0.03] text-zinc-400"
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>
                                      Smoke Check:{" "}
                                      {msg.draft.smoke_test
                                        ? msg.draft.smoke_test.passed
                                          ? "PASSED"
                                          : "FAILED"
                                        : "SKIPPED"}
                                    </span>
                                  </span>

                                  {msg.registeredName && (
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/35 bg-violet-400/15 px-3 py-1 text-violet-200">
                                      <Play className="h-3 w-3" />
                                      <span>Saved: {msg.registeredName}</span>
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
                                    className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 font-mono text-xs text-zinc-200 transition hover:border-violet-300/40"
                                  >
                                    <span className="inline-flex items-center gap-2">
                                      <Code2 className="h-4 w-4 text-violet-300" />
                                      <span>
                                        Inspect Generated Python Module (
                                        {msg.draft.strategy_spec?.name || "strategy"}.py)
                                      </span>
                                    </span>
                                    {codeOpen ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </button>

                                  {codeOpen && (
                                    <pre className="mt-2 max-h-72 overflow-auto rounded-xl border border-white/10 bg-black/75 p-3.5 font-mono text-xs leading-relaxed text-emerald-100/95">
                                      <code>{msg.draft.python_code}</code>
                                    </pre>
                                  )}
                                </div>
                              )}

                              {msg.draft.ready_to_register && !msg.registeredName && (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={registeringId === msg.id}
                                    onClick={() =>
                                      void handleRegisterFromCard(msg.id, msg.draft!, true)
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 font-mono text-xs font-semibold text-zinc-950 transition hover:bg-violet-100 disabled:opacity-50"
                                  >
                                    {registeringId === msg.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Play className="h-3.5 w-3.5" />
                                    )}
                                    <span>Register &amp; Backtest Now</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                        {/* Contextual Quick-Reply Chips from the Agent */}
                        {msg.quickReplies && msg.quickReplies.length > 0 && (
                          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                            {msg.quickReplies.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                disabled={busy}
                                onClick={() => void sendMessage(chip)}
                                className="rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs text-zinc-200 transition hover:border-violet-300/45 hover:bg-violet-500/18 hover:text-white disabled:opacity-50"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Claude / Antigravity-Style Subtle Reply Footer Actions (Copy & Retry) */}
                        <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-zinc-500">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(msg.text);
                              setCopiedMsgId(msg.id);
                              window.setTimeout(() => setCopiedMsgId(null), 1600);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono transition hover:bg-white/[0.06] hover:text-zinc-200"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-300" />
                                <span className="text-emerald-200">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          {msg.promptRef && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void sendMessage(msg.promptRef!)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono transition hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-40"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Retry</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {busy && (
                <QuantThinkingLoader
                  stageText={busyStage}
                  symbol={context.symbol}
                  timeframe={context.timeframe}
                  autoBacktest={autoBacktest}
                />
              )}
            </div>
          )}

          {/* Hidden PDF File Input */}
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => void handlePdfFile(e.target.files?.[0])}
          />

          {/* PDF Extraction Error Banner */}
          {pdfError && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2 text-xs text-rose-100">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span>{pdfError}</span>
              </div>
              <button
                type="button"
                onClick={() => setPdfError(null)}
                aria-label="Dismiss PDF error"
                className="text-rose-200 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Scanning PDF Indicator */}
          {pdfUploading && (
            <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-violet-300/30 bg-violet-500/12 px-3.5 py-2.5 font-mono text-xs text-violet-100">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              <span>Scanning PDF &amp; extracting strategy rules, formulas, and sections…</span>
            </div>
          )}

          {/* Attached Strategy PDF / Paper Card */}
          {attachedPaper && !pdfUploading && (
            <div
              data-testid="attached-pdf-card"
              className="mb-3.5 rounded-2xl border border-violet-300/30 bg-white/[0.045] p-3.5 backdrop-blur-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-300/35 bg-violet-500/20 text-violet-200">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {attachedPaper.filename}
                      </span>
                      <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                        {attachedPaper.page_count}{" "}
                        {attachedPaper.page_count === 1 ? "page" : "pages"} &bull;{" "}
                        {Math.round(attachedPaper.extracted_chars / 1000 * 10) / 10}k chars
                      </span>
                      {attachedPaper.truncated && (
                        <span className="rounded-full border border-sky-300/30 bg-sky-400/12 px-2 py-0.5 font-mono text-[10px] text-sky-200">
                          Key strategy pages prioritized
                        </span>
                      )}
                    </div>
                    {attachedPaper.detected_sections.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-emerald-200/85">
                        {attachedPaper.detected_sections.slice(0, 5).map((sec) => (
                          <span
                            key={sec}
                            className="rounded-md bg-emerald-400/10 px-1.5 py-0.5"
                          >
                            {sec}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPdfPreviewOpen((v) => !v)}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10.5px] text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                  >
                    {pdfPreviewOpen ? "Hide preview" : "Preview"}
                  </button>
                  <button
                    type="button"
                    onClick={handleRemovePaper}
                    aria-label="Remove attached PDF"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-400 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {pdfPreviewOpen && (
                <div className="mt-2.5 max-h-36 overflow-y-auto rounded-xl border border-white/10 bg-black/45 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap">
                  {attachedPaper.text.slice(0, 2200)}
                  {attachedPaper.text.length > 2200 ? "\n…" : ""}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendMessage(
                      `Scan the attached strategy PDF (${attachedPaper.filename}) and extract its exact trading hypothesis, indicators/formulas, entry rules, exit rules, and risk parameters for ${context.symbol} (${context.timeframe}). Summarize the rules cleanly before coding.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300/35 bg-violet-500/18 px-3 py-1.5 font-mono text-[11px] font-medium text-violet-100 transition hover:bg-violet-500/30 disabled:opacity-45"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Scan &amp; Summarize Rules</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendMessage(
                      `Read the attached strategy paper (${attachedPaper.filename}) and immediately implement, AST/smoke-verify, register, and backtest its core trading strategy on ${context.symbol} (${context.timeframe}) with protective ATR stop-loss and zero lookahead.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-500 px-3 py-1.5 font-mono text-[11px] font-semibold text-white shadow-[0_0_20px_rgba(139,92,246,0.35)] transition hover:brightness-110 disabled:opacity-45"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>Implement &amp; Backtest Paper</span>
                </button>
              </div>
            </div>
          )}

          {/* Prompt Input Surface (Larger, Comfortable Claude/Gemini Composer) */}
          <form onSubmit={handleSubmit}>
            <textarea
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder={
                attachedPaper
                  ? `Tell the agent how to implement "${attachedPaper.filename}" on ${context.symbol} (${context.timeframe}), or press Enter to scan it…`
                  : `Ask a quant question, describe a ${context.symbol} strategy, or drop/upload a strategy PDF paper…`
              }
              className="w-full resize-none bg-transparent text-[15px] leading-[1.65] text-white placeholder:text-zinc-500 outline-none sm:text-[16px]"
            />

            {/* Modern Single-Row Claude / Antigravity / Gemini Composer Toolbar */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
              {/* Left Minimal Interactive Controls */}
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {/* Upload Strategy PDF / Research Paper Button */}
                <button
                  type="button"
                  disabled={pdfUploading || busy}
                  onClick={() => pdfInputRef.current?.click()}
                  title="Upload a trading strategy PDF or research paper for the AI agent to scan & implement"
                  data-testid="upload-pdf-btn"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-45 ${
                    attachedPaper
                      ? "bg-violet-500/22 text-violet-100 hover:bg-violet-500/32"
                      : "bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1] hover:text-white"
                  }`}
                >
                  {pdfUploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
                  ) : (
                    <Paperclip className="h-3.5 w-3.5 text-violet-300" />
                  )}
                  <span>{attachedPaper ? "PDF Attached" : "Upload PDF"}</span>
                </button>

                {/* Sleek Model Selector */}
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.09]">
                  <Cpu className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                  <select
                    aria-label="Select Groq model"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-zinc-100 outline-none"
                  >
                    {modelPool.map((m) => {
                      const quotaTag = m.exhausted
                        ? "Cap hit"
                        : m.remaining_requests !== null
                        ? `${m.remaining_requests}/${m.rpd_limit}`
                        : "Free";
                      return (
                        <option
                          key={m.model_id}
                          value={m.model_id}
                          className="bg-[#0D0A18] text-zinc-100"
                        >
                          {m.label} ({quotaTag})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Compact Auto-Backtest Toggle */}
                <button
                  type="button"
                  onClick={() => setAutoBacktest((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                    autoBacktest
                      ? "bg-emerald-400/12 text-emerald-200 hover:bg-emerald-400/18"
                      : "bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      autoBacktest ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-zinc-600"
                    }`}
                  />
                  <span>Auto-Backtest</span>
                </button>

                {/* Compact BYOK Key Trigger */}
                <button
                  type="button"
                  onClick={() => setShowKeyPanel((v) => !v)}
                  title={maskedKeyLabel ? `Groq Key connected (${maskedKeyLabel})` : "Add your Groq API key"}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                    userApiKey
                      ? "bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09] hover:text-white"
                      : "bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                  }`}
                >
                  <KeyRound
                    className={`h-3.5 w-3.5 ${userApiKey ? "text-emerald-300" : "text-amber-300"}`}
                  />
                  <span className="hidden sm:inline">
                    {userApiKey ? "Key Connected" : "Add API Key"}
                  </span>
                </button>

                {/* Failover & Model Pool Quota Popover Toggle */}
                <button
                  type="button"
                  onClick={() => setShowSettingsRow((v) => !v)}
                  title="Model failover & daily quota"
                  aria-label="Toggle rate-limit failover settings"
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
                    showSettingsRow
                      ? "bg-violet-500/20 text-violet-200"
                      : "text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Right Anchored Context Whisper + Clean Actions + Circular Send */}
              <div className="flex shrink-0 items-center gap-2">
                <div
                  data-testid="groq-quota-badge"
                  className="hidden items-center gap-2 text-[11.5px] text-zinc-400 lg:flex"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                    <span className="font-medium text-zinc-300">{context.symbol}</span>
                    <span>&middot;</span>
                    <span>{context.timeframe.toUpperCase()}</span>
                    <span>&middot;</span>
                    <span>1:{context.leverage}</span>
                  </span>
                  <span className="text-white/15">|</span>
                  <span
                    className={
                      allExhausted
                        ? "text-rose-300"
                        : effectiveGroqReady
                        ? "text-zinc-400"
                        : "text-amber-300"
                    }
                  >
                    {remainingDailyText}
                  </span>
                </div>

                {messages.length > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMessages([]);
                        setFallbackNotice(null);
                        setPdfSentInThread(false);
                      }}
                      title="New conversation"
                      aria-label="Reset conversation"
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                    >
                      <Clock className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleExpanded}
                      className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                    >
                      {expanded ? "Hide" : `Chat (${messages.length})`}
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || pdfUploading || (!input.trim() && !attachedPaper)}
                  aria-label="Send message to Strategy Agent"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.25)] transition hover:scale-105 hover:bg-violet-100 disabled:bg-white/15 disabled:text-zinc-500 disabled:shadow-none"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4 stroke-[2.4]" />
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Centered Suggestion Pills Below the Glowing Hero Box + Always-Visible Get Key Link */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={busy || pdfUploading}
          onClick={() => pdfInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/35 bg-violet-500/14 px-3.5 py-1.5 font-mono text-[11px] font-medium text-violet-100 backdrop-blur-md transition hover:border-violet-300/60 hover:bg-violet-500/24 hover:text-white disabled:opacity-45"
        >
          <FileUp className="h-3 w-3 text-violet-300" />
          <span>Upload Strategy PDF / Paper</span>
        </button>
        {heroPills.map((pill) => (
          <button
            key={pill.label}
            type="button"
            disabled={busy}
            onClick={() => void sendMessage(pill.prompt)}
            className="rounded-full border border-white/10 bg-white/[0.035] px-3.5 py-1.5 font-mono text-[11px] text-zinc-300 backdrop-blur-md transition hover:border-violet-300/40 hover:bg-white/[0.08] hover:text-white disabled:opacity-45"
          >
            {pill.label}
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-center gap-1.5 font-mono text-[11px] text-zinc-400">
        <span>Get your own API key:</span>
        <a
          href={GROQ_CONSOLE_KEYS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-violet-300 underline decoration-violet-400/40 underline-offset-2 transition hover:text-white"
        >
          <span>console.groq.com/keys</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </section>
  );
}
