"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  PINE_TEMPLATES,
  executePineScript,
  type PineExecutionResult,
} from "@/lib/pineEngine";
import type { BarPoint } from "@/lib/types";

interface PineScriptEditorProps {
  symbol: string;
  timeframe: string;
  bars: BarPoint[];
  initialBalanceUsd?: number;
  riskPerTradePct?: number;
  spreadBps?: number;
  activeResult: PineExecutionResult | null;
  onApplyResult: (result: PineExecutionResult) => void;
  onClearOverlay: () => void;
  onSendToAi?: (pineCode: string, scriptName: string) => void;
  onClose?: () => void;
}

export default function PineScriptEditor({
  symbol,
  timeframe,
  bars,
  initialBalanceUsd = 100000,
  riskPerTradePct = 1.0,
  spreadBps = 1.5,
  activeResult,
  onApplyResult,
  onClearOverlay,
  onSendToAi,
  onClose,
}: PineScriptEditorProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(PINE_TEMPLATES[0]!.id);
  const [code, setCode] = useState<string>(PINE_TEMPLATES[0]!.code);
  const [lastError, setLastError] = useState<{ msg: string; line?: number } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const lineCount = useMemo(() => Math.max(12, code.split(/\r?\n/).length), [code]);

  const handleRunOnChart = () => {
    const res = executePineScript(code, bars, {
      symbol,
      initialBalanceUsd,
      riskPerTradePct,
      spreadBps,
    });
    if (!res.ok) {
      setLastError({ msg: res.error || "Pine Script error", line: res.errorLine });
      setWarnings(res.warnings);
      return;
    }
    setLastError(null);
    setWarnings(res.warnings);
    onApplyResult(res);
  };

  const handleSelectTemplate = (tplId: string) => {
    const tpl = PINE_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setSelectedTemplateId(tpl.id);
    setCode(tpl.code);
    setLastError(null);
    setWarnings([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl/Cmd + Enter runs script on chart immediately
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleRunOnChart();
      return;
    }
    // Insert 4 spaces on Tab for Pine Script indentation
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + "    " + code.slice(end);
      setCode(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="liquid-glass overflow-hidden rounded-[26px] border border-violet-300/20 bg-[#090a12]/90">
      {/* Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-white/[0.025] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-violet-300/35 bg-violet-500/20 text-violet-200">
            <Code2 className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">Pine Script™ v5 Editor</span>
              <span className="rounded-full border border-emerald-300/30 bg-emerald-400/12 px-2 py-0.5 font-mono text-[9px] font-semibold text-emerald-200 uppercase">
                Live Chart Engine
              </span>
              {activeResult && (
                <span className="rounded-full border border-sky-300/35 bg-sky-400/15 px-2 py-0.5 font-mono text-[9px] text-sky-200">
                  Active: {activeResult.scriptName}
                </span>
              )}
            </div>
            <p className="font-mono text-[10px] text-zinc-400">
              Write Pine v5 (`ta.ema`, `ta.vwap`, `ta.rsi`, `ta.atr`, `plot`, `strategy.entry/exit`) &bull; Ctrl+Enter to run &amp; replay on {symbol} {timeframe.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleRunOnChart}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 font-mono text-[11px] font-semibold text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.4)] transition hover:brightness-110"
          >
            <Play className="h-3 w-3 fill-zinc-950" />
            <span>Add to Chart &amp; Simulate</span>
          </button>

          {activeResult && (
            <button
              type="button"
              onClick={onClearOverlay}
              className="inline-flex items-center gap-1 rounded-full border border-rose-300/30 bg-rose-500/15 px-3 py-1.5 font-mono text-[10px] text-rose-200 transition hover:bg-rose-500/25"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Pine</span>
            </button>
          )}

          {onSendToAi && (
            <button
              type="button"
              onClick={() => onSendToAi(code, activeResult?.scriptName || "Pine Strategy")}
              title="Send this Pine Script to Groq AI to generate a verified Python SimBroker strategy"
              className="inline-flex items-center gap-1 rounded-full border border-violet-300/35 bg-violet-500/18 px-3 py-1.5 font-mono text-[10px] font-medium text-violet-100 transition hover:bg-violet-500/30"
            >
              <Sparkles className="h-3 w-3 text-violet-300" />
              <span>Convert with Groq AI</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pine Editor"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Template Quick-Load Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-black/35 px-4 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] text-zinc-500 uppercase">Templates:</span>
          {PINE_TEMPLATES.map((tpl) => {
            const selected = selectedTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] transition ${
                  selected
                    ? "border-violet-300/50 bg-violet-500/22 text-white"
                    : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-100"
                }`}
              >
                <span>{tpl.label}</span>
                <span className="rounded bg-white/10 px-1 text-[8px] text-zinc-300 uppercase">
                  {tpl.badge}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleSelectTemplate(selectedTemplateId)}
          className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 transition hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset Template</span>
        </button>
      </div>

      {/* Code Editor Area with Line Numbers */}
      <div className="relative flex max-h-[300px] min-h-[220px] bg-[#06070d]/95 font-mono text-xs">
        <div
          aria-hidden="true"
          className="w-11 shrink-0 select-none overflow-hidden border-r border-white/8 bg-black/40 py-3 pr-2.5 text-right text-[11px] leading-5 text-zinc-600"
        >
          {Array.from({ length: lineCount }).map((_, idx) => (
            <div
              key={idx}
              className={
                lastError?.line === idx + 1 ? "font-bold text-rose-400" : undefined
              }
            >
              {idx + 1}
            </div>
          ))}
        </div>
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          aria-label="Pine Script v5 editor"
          className="h-[260px] w-full resize-y bg-transparent px-3.5 py-3 font-mono text-[12px] leading-5 text-emerald-100/95 outline-none selection:bg-violet-500/40"
        />
      </div>

      {/* Live Pine Compiler & Simulation Telemetry Strip */}
      <div className="border-t border-white/10 bg-black/45 px-4 py-2.5">
        {lastError ? (
          <div className="flex items-center gap-2 font-mono text-[11px] text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>
              {lastError.line ? `Line ${lastError.line}: ` : ""}
              {lastError.msg}
            </span>
          </div>
        ) : activeResult ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-semibold text-white">{activeResult.summary.scriptName}</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                  activeResult.summary.totalReturnPct >= 0
                    ? "border-emerald-300/35 bg-emerald-400/15 text-emerald-200"
                    : "border-rose-400/35 bg-rose-500/15 text-rose-200"
                }`}
              >
                {activeResult.summary.totalReturnPct >= 0 ? "+" : ""}
                {activeResult.summary.totalReturnPct.toFixed(2)}%
              </span>
              <span className="text-zinc-300 tabular-nums">
                Trades: <strong className="text-white">{activeResult.summary.tradeCount}</strong>
              </span>
              <span className="text-zinc-300 tabular-nums">
                Win:{" "}
                <strong className="text-emerald-200">
                  {activeResult.summary.winRatePct.toFixed(1)}%
                </strong>
              </span>
              <span className="text-zinc-300 tabular-nums">
                PF:{" "}
                <strong className="text-violet-200">
                  {activeResult.summary.profitFactor.toFixed(2)}
                </strong>
              </span>
              <span className="text-zinc-300 tabular-nums">
                Max DD:{" "}
                <strong className="text-rose-300">
                  -{activeResult.summary.maxDrawdownPct.toFixed(2)}%
                </strong>
              </span>
              <span className="text-zinc-400">
                &bull; {activeResult.plots.length} plot(s) overlaid &bull; Ready for Bar Replay!
              </span>
            </div>
            {warnings.length > 0 && (
              <span className="font-mono text-[10px] text-amber-300">
                {warnings.length} notice(s)
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
            <Terminal className="h-3.5 w-3.5 text-violet-300" />
            <span>
              Click <strong className="text-white">Add to Chart &amp; Simulate</strong> to plot
              indicators, run client-side Pine backtest trades, and replay them candle-by-candle.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
