"use client";

import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Copy, Cpu, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";

/**
 * Lightweight, zero-dependency markdown renderer for Antigravity / Claude / Gemini-style
 * readable assistant replies (paragraphs, headings, lists, bold, inline code, fenced code).
 */
function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  // Match `code`, **bold**, or *italic*
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="mx-0.5 rounded-md border border-violet-300/25 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[13px] text-violet-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export function QuantMarkdownText({ text }: { text: string }) {
  const [copiedBlock, setCopiedBlock] = useState<number | null>(null);

  // Split out fenced code blocks first
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-[15px] leading-[1.72] tracking-[-0.004em] text-zinc-100 sm:text-[15.5px]">
      {segments.map((seg, segIdx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3);
          const firstNl = inner.indexOf("\n");
          const lang = firstNl > -1 ? inner.slice(0, firstNl).trim() : "";
          const code = firstNl > -1 ? inner.slice(firstNl + 1).trim() : inner.trim();
          return (
            <div
              key={segIdx}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#07080f]/90"
            >
              <div className="flex items-center justify-between border-b border-white/8 bg-white/[0.03] px-3.5 py-1.5 font-mono text-[11px] text-zinc-400">
                <span>{lang || "code"}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(code);
                    setCopiedBlock(segIdx);
                    window.setTimeout(() => setCopiedBlock(null), 1600);
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
                >
                  {copiedBlock === segIdx ? (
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
              </div>
              <pre className="max-h-72 overflow-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-emerald-100/95">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        const blocks = seg
          .split(/\n{2,}/)
          .map((b) => b.trim())
          .filter(Boolean);

        return blocks.map((block, bIdx) => {
          const lines = block.split("\n");
          const isUnordered = lines.every((l) => /^\s*[-•*]\s+/.test(l));
          const isOrdered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));

          if (isUnordered) {
            return (
              <ul
                key={`${segIdx}-${bIdx}`}
                className="space-y-1.5 pl-5 marker:text-violet-300 list-disc"
              >
                {lines.map((line, li) => (
                  <li key={li} className="pl-1 text-zinc-100/95">
                    {renderInline(line.replace(/^\s*[-•*]\s+/, ""))}
                  </li>
                ))}
              </ul>
            );
          }

          if (isOrdered) {
            return (
              <ol
                key={`${segIdx}-${bIdx}`}
                className="space-y-1.5 pl-5 marker:font-mono marker:text-violet-300 list-decimal"
              >
                {lines.map((line, li) => (
                  <li key={li} className="pl-1 text-zinc-100/95">
                    {renderInline(line.replace(/^\s*\d+[.)]\s+/, ""))}
                  </li>
                ))}
              </ol>
            );
          }

          // Headings (### / ## / #)
          const headingMatch = block.match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch && headingMatch[2]) {
            return (
              <h4
                key={`${segIdx}-${bIdx}`}
                className="pt-1 text-base font-semibold tracking-tight text-white"
              >
                {renderInline(headingMatch[2])}
              </h4>
            );
          }

          return (
            <p key={`${segIdx}-${bIdx}`} className="whitespace-pre-wrap break-words text-zinc-100/95">
              {renderInline(block)}
            </p>
          );
        });
      })}
    </div>
  );
}

const QUANT_CANDLES = [
  { x: 10, wickTop: 14, wickBot: 46, bodyTop: 22, bodyH: 16, bull: true, delay: 0 },
  { x: 24, wickTop: 18, wickBot: 48, bodyTop: 24, bodyH: 18, bull: false, delay: 0.14 },
  { x: 38, wickTop: 12, wickBot: 42, bodyTop: 18, bodyH: 17, bull: true, delay: 0.28 },
  { x: 52, wickTop: 8, wickBot: 38, bodyTop: 13, bodyH: 18, bull: true, delay: 0.42 },
  { x: 66, wickTop: 14, wickBot: 44, bodyTop: 20, bodyH: 15, bull: false, delay: 0.56 },
  { x: 80, wickTop: 6, wickBot: 34, bodyTop: 10, bodyH: 17, bull: true, delay: 0.7 },
];

interface QuantThinkingLoaderProps {
  stageText: string;
  symbol: string;
  timeframe: string;
  autoBacktest: boolean;
}

export function QuantThinkingLoader({
  stageText,
  symbol,
  timeframe,
  autoBacktest,
}: QuantThinkingLoaderProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const lowerStage = stageText.toLowerCase();
  const isBacktesting = lowerStage.includes("backtest") && lowerStage.includes("verified");
  const activeStep = isBacktesting ? 2 : elapsedMs > 2800 ? 1 : 0;

  const steps = autoBacktest
    ? [
        { label: "Reasoning & Rules", icon: Sparkles },
        { label: "Code & AST Guard", icon: ShieldCheck },
        { label: `${symbol} ${timeframe.toUpperCase()} SimBroker`, icon: TrendingUp },
      ]
    : [
        { label: "Quant Analysis", icon: Sparkles },
        { label: "Synthesizing Reply", icon: Cpu },
      ];

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-start gap-3.5"
    >
      {/* Glowing Quant Agent Avatar */}
      <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-violet-300/40 bg-gradient-to-br from-violet-500/30 via-indigo-500/20 to-sky-500/25 shadow-[0_0_24px_rgba(139,92,246,0.35)]">
        <Sparkles className="h-4 w-4 animate-pulse text-violet-200" />
        <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-[#0b0a14] bg-emerald-400" />
      </div>

      {/* Finance / Quant Live Thinking Panel */}
      <div className="w-full overflow-hidden rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/[0.08] via-[#0d0f1a]/90 to-sky-500/[0.06] p-4 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Animated Mini Candlestick + VWAP Pulse Visualizer */}
            <div className="relative flex h-12 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/55 px-1">
              <svg viewBox="0 0 92 54" className="h-11 w-full">
                {/* Subtle horizontal gridlines */}
                <line x1="0" y1="16" x2="92" y2="16" stroke="rgba(255,255,255,0.06)" strokeWidth="0.7" />
                <line x1="0" y1="34" x2="92" y2="34" stroke="rgba(255,255,255,0.06)" strokeWidth="0.7" />

                {/* Live Animated Candlesticks */}
                {QUANT_CANDLES.map((c, idx) => (
                  <motion.g
                    key={idx}
                    initial={reducedMotion ? false : { opacity: 0.35, scaleY: 0.7 }}
                    animate={
                      reducedMotion
                        ? undefined
                        : {
                            opacity: [0.4, 1, 0.55],
                            y: [2, -2, 2],
                          }
                    }
                    transition={{
                      duration: 1.5,
                      repeat: Infinity,
                      delay: c.delay,
                      ease: "easeInOut",
                    }}
                  >
                    <line
                      x1={c.x}
                      y1={c.wickTop}
                      x2={c.x}
                      y2={c.wickBot}
                      stroke={c.bull ? "#34D399" : "#FB7185"}
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <rect
                      x={c.x - 3.5}
                      y={c.bodyTop}
                      width="7"
                      height={c.bodyH}
                      rx="1.5"
                      fill={c.bull ? "#34D399" : "#FB7185"}
                    />
                  </motion.g>
                ))}

                {/* Glowing Animated EMA / VWAP Curve */}
                <motion.path
                  d="M 4 36 Q 22 30, 38 25 T 68 22 T 88 14"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  initial={reducedMotion ? false : { pathLength: 0.25, opacity: 0.6 }}
                  animate={reducedMotion ? undefined : { pathLength: [0.25, 1, 0.25], opacity: [0.55, 1, 0.55] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white">QuantBench Agent is thinking</span>
                <span className="inline-flex gap-1">
                  {[0, 0.2, 0.4].map((d) => (
                    <motion.span
                      key={d}
                      className="h-1.5 w-1.5 rounded-full bg-violet-300"
                      animate={reducedMotion ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, delay: d }}
                    />
                  ))}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-300">{stageText}</p>
            </div>
          </div>

          <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 font-mono text-[11px] text-cyan-200 tabular-nums">
            {(elapsedMs / 1000).toFixed(1)}s &bull; {symbol} {timeframe.toUpperCase()}
          </span>
        </div>

        {/* Live Quant Pipeline Progress Pills */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isDone = idx < activeStep;
            const isCurrent = idx === activeStep;
            return (
              <div
                key={step.label}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                  isDone
                    ? "border-emerald-300/35 bg-emerald-400/15 text-emerald-200"
                    : isCurrent
                    ? "border-violet-300/50 bg-violet-500/20 text-white shadow-[0_0_16px_rgba(139,92,246,0.3)]"
                    : "border-white/8 bg-white/[0.02] text-zinc-500"
                }`}
              >
                {isDone ? (
                  <Check className="h-3 w-3 text-emerald-300" />
                ) : (
                  <Icon className={`h-3 w-3 ${isCurrent ? "animate-pulse text-violet-200" : ""}`} />
                )}
                <span>{step.label}</span>
              </div>
            );
          })}
        </div>

        {/* Subtle Claude/Gemini-style Shimmer Skeleton Lines */}
        <div className="mt-3.5 space-y-2">
          <div className="h-2.5 w-[78%] animate-pulse rounded-full bg-white/[0.08]" />
          <div className="h-2.5 w-[54%] animate-pulse rounded-full bg-white/[0.05]" />
        </div>
      </div>
    </motion.div>
  );
}
