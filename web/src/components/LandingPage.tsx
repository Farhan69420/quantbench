"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Cpu,
  Database,
  GitBranch,
  Layers,
  ShieldCheck,
  Terminal,
  Trophy,
} from "lucide-react";
import { fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";
import LiquidBackdrop from "./LiquidBackdrop";

const SYMBOLS = [
  { ticker: "XAUUSD", feed: "C:XAUUSD", spread: "1.8 bps", bars: "139,796", src: "Live" },
  { ticker: "GBPJPY", feed: "C:GBPJPY", spread: "1.6 bps", bars: "136,538", src: "Live" },
  { ticker: "USDCHF", feed: "C:USDCHF", spread: "1.4 bps", bars: "146,083", src: "Live" },
  { ticker: "NQ", feed: "QQQ proxy", spread: "1.2 bps", bars: "96,235", src: "Proxy" },
  { ticker: "S&P", feed: "SPY proxy", spread: "1.0 bps", bars: "95,939", src: "Proxy" },
  { ticker: "BTCUSD", feed: "X:BTCUSD", spread: "3.5 bps", bars: "208,593", src: "Live" },
];

const CAPABILITIES = [
  {
    icon: Database,
    eyebrow: "01 / DATA LAYER",
    title: "2-Year Partitioned Parquet Cache",
    body: "Incremental Massive OHLCV ingestion starting at 5-minute resolution, auto-derived to 15m, 1H, 4H, and 1D with UTC normalization and deduplication.",
  },
  {
    icon: ShieldCheck,
    eyebrow: "02 / EXECUTION",
    title: "Zero-Lookahead CFD SimBroker",
    body: "Bar-N close signals fill strictly at Bar-(N+1) open. Models leverage margin caps (1:10–1:500), spread, slippage, low/zero commissions, and daily lockouts.",
  },
  {
    icon: Bot,
    eyebrow: "03 / STRATEGY AGENT",
    title: "Conversational Groq Architect",
    body: "3-model free-tier pool (gpt-oss-120b, qwen3.8-27b, gpt-oss-20b) with 429 failover, AST import allowlist, isolated pytest smoke-testing, and auto-repair.",
  },
  {
    icon: Trophy,
    eyebrow: "04 / RISK ANALYTICS",
    title: "Prop Firm Monte Carlo Lab",
    body: "2,000-path bootstrap evaluation for 1-Step and 2-Step challenges with static or trailing floors, breach probabilities, and risk-size optimization.",
  },
  {
    icon: GitBranch,
    eyebrow: "05 / VALIDATION",
    title: "Purged Walk-Forward Splits",
    body: "Rolling 12-month train / 3-month out-of-sample test folds with embargo windows and full run provenance (git SHA, data hash, Parquet artifacts).",
  },
  {
    icon: Terminal,
    eyebrow: "06 / AUTOMATION",
    title: "FastAPI, CLI & MCP Server",
    body: "Shared Python service layer exposing ingest_data, run_backtest, run_walk_forward, and list_runs cleanly to scripts and external coding agents.",
  },
];

const PIPELINE = [
  {
    step: "01",
    title: "Ingest",
    detail: "Fetch 2 years of 5m OHLCV bars from Massive into partitioned local Parquet storage.",
  },
  {
    step: "02",
    title: "Architect",
    detail: "Discuss entry, exit, and risk rules with the Groq agent; AST + pytest verify generated code.",
  },
  {
    step: "03",
    title: "Replay",
    detail: "Execute event-driven bar replay with realistic CFD spreads, leverage caps, and lockouts.",
  },
  {
    step: "04",
    title: "Validate",
    detail: "Stress-test on purged walk-forward folds and 2,000-path Prop Firm Monte Carlo paths.",
  },
];

export default function LandingPage() {
  const reducedMotion = Boolean(useReducedMotion());
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const groqStatus = health?.groq_configured ? "Groq API Ready" : "Local Mode";

  return (
    <div className="relative min-h-screen bg-[#08090a] text-[#f3f4f6]">
      <LiquidBackdrop intensity="landing" />

      {/* Crisp 56px Hairline Header (Linear / VoltAgent Discipline) */}
      <header className="sticky top-0 z-40 h-14 border-b border-[#22252b] bg-[#08090a]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between px-5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-[5px] border border-[#313640] bg-[#141619] font-mono text-[11px] font-semibold text-[#f3f4f6]">
              Q
            </span>
            <span className="text-[14px] font-medium tracking-tight text-[#f3f4f6]">
              QuantBench
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-[13px] text-[#a1a7b3] md:flex">
            <a href="#features" className="transition-colors hover:text-[#f3f4f6]">
              Capabilities
            </a>
            <a href="#execution" className="transition-colors hover:text-[#f3f4f6]">
              Market Coverage
            </a>
            <a href="#architecture" className="transition-colors hover:text-[#f3f4f6]">
              Pipeline
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/workbench?studio=ai"
              className="hidden rounded-[6px] border border-[#22252b] bg-[#0f1012] px-3 py-1.5 text-[13px] font-medium text-[#d0d6e0] transition-colors hover:border-[#313640] hover:text-white sm:inline-flex"
            >
              Strategy Agent
            </Link>
            <Link
              href="/workbench"
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#f3f4f6] px-3.5 py-1.5 text-[13px] font-medium text-[#08090a] transition-colors hover:bg-white"
            >
              <span>Launch Workbench</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1200px] px-5 sm:px-6">
        {/* Editorial Hero Band */}
        <section className="pt-16 pb-16 sm:pt-24 sm:pb-20">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="max-w-3xl"
          >
            <div className="mb-5 inline-flex items-center gap-2 rounded-[4px] border border-[#22252b] bg-[#0f1012] px-2.5 py-1 font-mono text-[11px] text-[#a1a7b3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0ecb81]" />
              <span>Local-First CFD Quant Engine · Python + DuckDB + Parquet</span>
            </div>

            <h1 className="text-[38px] font-medium leading-[1.08] tracking-[-0.035em] text-[#f3f4f6] sm:text-[54px]">
              Backtest CFD strategies at local speed.
            </h1>

            <p className="mt-5 max-w-2xl text-[16px] leading-[1.55] text-[#a1a7b3] sm:text-[17px]">
              Design rules conversationally with a verified Groq strategy agent, replay 2 years of
              5-minute Massive market data with institutional spread and leverage physics, and
              quantify Prop Firm challenge odds on your own hardware.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/workbench"
                className="inline-flex items-center gap-2 rounded-[6px] bg-[#f3f4f6] px-4 py-2.5 text-[14px] font-medium text-[#08090a] transition-colors hover:bg-white"
              >
                <span>Open Trading Workbench</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/workbench?studio=ai"
                className="inline-flex items-center gap-2 rounded-[6px] border border-[#22252b] bg-[#0f1012] px-4 py-2.5 text-[14px] font-medium text-[#f3f4f6] transition-colors hover:border-[#313640] hover:bg-[#141619]"
              >
                <Cpu className="h-4 w-4 text-[#5e6ad2]" />
                <span>Architect with AI Agent</span>
              </Link>
            </div>
          </motion.div>

          {/* True-to-Life Product Frame (Linear-style dark product panel, zero glow) */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="mt-14 overflow-hidden rounded-[10px] border border-[#22252b] bg-[#0f1012]"
          >
            {/* Window Chrome Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
              <div className="flex items-center gap-3 font-mono text-[11px] text-[#a1a7b3]">
                <span className="font-medium text-[#f3f4f6]">XAUUSD</span>
                <span className="text-[#68707d]">5m → 1D</span>
                <span className="rounded-[4px] border border-[#22252b] bg-[#0f1012] px-1.5 py-0.5 text-[10px] text-[#0ecb81]">
                  MASSIVE LIVE
                </span>
                <span className="hidden text-[#68707d] sm:inline">Jan 2025 – Dec 2026</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#68707d]">
                <span>1:100 CFD</span>
                <span>·</span>
                <span>Spread 1.8 bps</span>
                <span>·</span>
                <span>Comm $0.00</span>
              </div>
            </div>

            {/* Unified Hairline KPI Strip */}
            <div className="grid grid-cols-2 divide-x divide-y divide-[#22252b] border-b border-[#22252b] sm:grid-cols-5 sm:divide-y-0">
              {[
                { label: "Final Equity", val: "$118,420.50", delta: "+18.42%", pos: true },
                { label: "Sharpe Ratio", val: "1.94", delta: "Annualized daily", pos: true },
                { label: "Profit Factor", val: "1.68", delta: "Win rate 54.2%", pos: true },
                { label: "Max Drawdown", val: "-4.18%", delta: "Daily max -1.62%", pos: false },
                { label: "Prop Pass Odds", val: "74.2%", delta: "FTMO 2-Step · 2k MC", pos: true },
              ].map((m) => (
                <div key={m.label} className="p-4">
                  <div className="text-[11px] font-medium text-[#68707d]">{m.label}</div>
                  <div className="mt-1 font-mono text-[18px] font-medium text-[#f3f4f6] tabular-nums">
                    {m.val}
                  </div>
                  <div
                    className={`mt-1 font-mono text-[11px] tabular-nums ${
                      m.label === "Max Drawdown"
                        ? "text-[#f6465d]"
                        : m.label === "Final Equity" || m.label === "Prop Pass Odds"
                        ? "text-[#0ecb81]"
                        : "text-[#68707d]"
                    }`}
                  >
                    {m.delta}
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Architectural Chart + Agent Preview Row */}
            <div className="grid grid-cols-1 divide-y divide-[#22252b] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <div className="p-5 lg:col-span-8">
                <div className="mb-3 flex items-center justify-between text-[11px] text-[#68707d]">
                  <span className="font-mono">EQUITY CURVE &amp; CANDLESTICK REPLAY</span>
                  <div className="flex items-center gap-1 font-mono">
                    {["5m", "15m", "1H", "4H", "1D"].map((tf) => (
                      <span
                        key={tf}
                        className={`rounded-[4px] px-2 py-0.5 ${
                          tf === "15m"
                            ? "bg-[#1b1e23] text-[#f3f4f6]"
                            : "text-[#68707d]"
                        }`}
                      >
                        {tf}
                      </span>
                    ))}
                  </div>
                </div>
                <svg viewBox="0 0 640 165" className="h-40 w-full">
                  <defs>
                    <linearGradient id="qb-eq-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5e6ad2" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#5e6ad2" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[32, 74, 116, 152].map((y) => (
                    <line
                      key={y}
                      x1="0"
                      y1={y}
                      x2="640"
                      y2={y}
                      stroke="#1b1e23"
                      strokeWidth="1"
                    />
                  ))}
                  <path
                    d="M0 132 L45 126 L92 129 L138 112 L185 118 L236 96 L284 102 L336 78 L390 83 L442 62 L498 54 L554 44 L602 35 L640 24 L640 165 L0 165 Z"
                    fill="url(#qb-eq-fill)"
                  />
                  <path
                    d="M0 132 L45 126 L92 129 L138 112 L185 118 L236 96 L284 102 L336 78 L390 83 L442 62 L498 54 L554 44 L602 35 L640 24"
                    fill="none"
                    stroke="#5e6ad2"
                    strokeWidth="2"
                  />
                  {[
                    { x: 138, y: 112, c: "#0ecb81" },
                    { x: 236, y: 96, c: "#0ecb81" },
                    { x: 336, y: 78, c: "#0ecb81" },
                    { x: 390, y: 83, c: "#f6465d" },
                    { x: 498, y: 54, c: "#0ecb81" },
                  ].map((pt, i) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r="3" fill={pt.c} />
                  ))}
                </svg>
              </div>

              <div className="flex flex-col justify-between p-5 lg:col-span-4">
                <div>
                  <div className="font-mono text-[11px] text-[#68707d]">
                    AGENTIC STRATEGY PIPELINE
                  </div>
                  <div className="mt-3 space-y-2.5 text-[12px]">
                    <div className="rounded-[6px] border border-[#22252b] bg-[#141619] p-3 text-[#d0d6e0]">
                      &ldquo;Design a London-session XAUUSD 15m breakout with 1.5x ATR stop and 2R
                      target, then backtest it across 2 years.&rdquo;
                    </div>
                    <div className="space-y-1.5 font-mono text-[11px]">
                      <div className="flex items-center justify-between text-[#a1a7b3]">
                        <span>AST import allowlist</span>
                        <span className="text-[#0ecb81]">PASSED</span>
                      </div>
                      <div className="flex items-center justify-between text-[#a1a7b3]">
                        <span>Isolated pytest smoke</span>
                        <span className="text-[#0ecb81]">PASSED</span>
                      </div>
                      <div className="flex items-center justify-between text-[#a1a7b3]">
                        <span>2Y Massive bar replay</span>
                        <span className="text-[#f3f4f6]">47,065 bars</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[#22252b] pt-3 font-mono text-[11px] text-[#68707d]">
                  <span>gpt-oss-120b</span>
                  <span className="text-[#0ecb81]">Auto-failover armed</span>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Hairline-Ruled 6-Cell Capabilities Grid (Linear/Vercel Matrix) */}
        <section id="features" className="border-t border-[#22252b] py-16">
          <div className="mb-10 max-w-xl">
            <div className="font-mono text-[11px] text-[#68707d] uppercase tracking-wider">
              System Architecture
            </div>
            <h2 className="mt-2 text-[28px] font-medium tracking-[-0.025em] text-[#f3f4f6]">
              Built for reproducible CFD research.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[8px] border border-[#22252b] bg-[#22252b] md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="bg-[#0f1012] p-6 transition-colors hover:bg-[#141619]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#68707d]">{cap.eyebrow}</span>
                    <Icon className="h-4 w-4 text-[#a1a7b3]" />
                  </div>
                  <h3 className="mt-4 text-[15px] font-medium text-[#f3f4f6]">{cap.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.55] text-[#a1a7b3]">{cap.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Market Coverage Table */}
        <section id="execution" className="border-t border-[#22252b] py-16">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[11px] text-[#68707d] uppercase tracking-wider">
                Cached Universe
              </div>
              <h2 className="mt-2 text-[28px] font-medium tracking-[-0.025em] text-[#f3f4f6]">
                Six instruments, two full years on disk.
              </h2>
            </div>
            <span className="font-mono text-[12px] text-[#68707d]">
              Base 5m → 15m · 1H · 4H · 1D (UTC)
            </span>
          </div>

          <div className="overflow-x-auto rounded-[8px] border border-[#22252b] bg-[#0f1012]">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="border-b border-[#22252b] bg-[#141619] font-mono text-[11px] text-[#68707d] uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Symbol</th>
                  <th className="px-4 py-3 font-medium">Massive Ticker</th>
                  <th className="px-4 py-3 font-medium">Default Spread</th>
                  <th className="px-4 py-3 font-medium">Cached 5m Bars</th>
                  <th className="px-4 py-3 font-medium">Feed Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22252b] font-mono text-[12px]">
                {SYMBOLS.map((row) => (
                  <tr key={row.ticker} className="transition-colors hover:bg-[#141619]">
                    <td className="px-4 py-3 font-medium text-[#f3f4f6]">{row.ticker}</td>
                    <td className="px-4 py-3 text-[#a1a7b3]">{row.feed}</td>
                    <td className="px-4 py-3 text-[#a1a7b3] tabular-nums">{row.spread}</td>
                    <td className="px-4 py-3 text-[#f3f4f6] tabular-nums">{row.bars}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[10px] ${
                          row.src === "Live"
                            ? "border-[#0ecb81]/25 bg-[#0ecb81]/10 text-[#0ecb81]"
                            : "border-[#5e6ad2]/30 bg-[#5e6ad2]/10 text-[#a5b0ff]"
                        }`}
                      >
                        {row.src === "Live" ? "Massive Live" : "Massive ETF Proxy"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4-Step Pipeline Strip */}
        <section id="architecture" className="border-t border-[#22252b] py-16">
          <div className="mb-8">
            <div className="font-mono text-[11px] text-[#68707d] uppercase tracking-wider">
              Workflow
            </div>
            <h2 className="mt-2 text-[28px] font-medium tracking-[-0.025em] text-[#f3f4f6]">
              From plain-English idea to walk-forward proof.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[8px] border border-[#22252b] bg-[#22252b] sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE.map((item) => (
              <div key={item.step} className="bg-[#0f1012] p-5">
                <div className="font-mono text-[11px] text-[#5e6ad2]">{item.step}</div>
                <div className="mt-2 text-[15px] font-medium text-[#f3f4f6]">{item.title}</div>
                <p className="mt-1.5 text-[13px] leading-[1.5] text-[#a1a7b3]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA Band */}
        <section className="border-t border-[#22252b] py-16">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[8px] border border-[#22252b] bg-[#0f1012] p-7 sm:flex-row sm:items-center sm:p-9">
            <div>
              <h2 className="text-[22px] font-medium tracking-[-0.02em] text-[#f3f4f6]">
                Ready to test your next edge?
              </h2>
              <p className="mt-1.5 text-[14px] text-[#a1a7b3]">
                Everything runs locally against your Parquet cache—no broker lock-in, no paywalls.
              </p>
            </div>
            <Link
              href="/workbench"
              className="inline-flex shrink-0 items-center gap-2 rounded-[6px] bg-[#f3f4f6] px-4 py-2.5 text-[14px] font-medium text-[#08090a] transition-colors hover:bg-white"
            >
              <span>Launch Workbench</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      {/* Minimal 1px Hairline Footer */}
      <footer className="relative z-10 border-t border-[#22252b] bg-[#08090a]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12px] text-[#68707d] sm:px-6">
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-[#a1a7b3]" />
            <span>QuantBench · Local-First CFD Research Workbench</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#a1a7b3]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0ecb81]" />
            <span>Local Engine Ready · {groqStatus}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
