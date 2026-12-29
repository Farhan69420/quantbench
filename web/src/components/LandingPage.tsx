"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  GitBranch,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
} from "lucide-react";
import { fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

const SAMPLE_CANDLES = [
  { o: 58, h: 66, l: 54, c: 63, up: true },
  { o: 63, h: 68, l: 59, c: 61, up: false },
  { o: 61, h: 72, l: 60, c: 70, up: true, marker: "BUY" as const },
  { o: 70, h: 77, l: 68, c: 75, up: true },
  { o: 75, h: 79, l: 71, c: 73, up: false },
  { o: 73, h: 83, l: 72, c: 81, up: true },
  { o: 81, h: 88, l: 79, c: 86, up: true },
  { o: 86, h: 89, l: 80, c: 82, up: false, marker: "TP" as const },
  { o: 82, h: 85, l: 76, c: 78, up: false },
  { o: 78, h: 81, l: 70, c: 72, up: false, marker: "SELL" as const },
  { o: 72, h: 74, l: 64, c: 66, up: false },
  { o: 66, h: 71, l: 62, c: 69, up: true },
  { o: 69, h: 78, l: 68, c: 76, up: true },
  { o: 76, h: 84, l: 74, c: 82, up: true },
  { o: 82, h: 92, l: 80, c: 90, up: true },
  { o: 90, h: 95, l: 87, c: 93, up: true },
];

const UNIVERSE_TICKERS = [
  { sym: "XAUUSD", tag: "Metals", spread: "1.8 bps" },
  { sym: "GBPJPY", tag: "FX", spread: "1.5 bps" },
  { sym: "USDCHF", tag: "FX", spread: "1.2 bps" },
  { sym: "NQ", tag: "Futures", spread: "0.8 bps" },
  { sym: "S&P", tag: "Index", spread: "0.6 bps" },
  { sym: "BTCUSD", tag: "24/7", spread: "4.0 bps" },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Ingest",
    subtitle: "2-Year UTC Parquet",
    desc: "Incremental Massive API fetch or deterministic offline dry-run. 1m canonical bars resampled locally to 5m, 15m, and 1h with zero gap fabrication.",
    icon: Database,
    accent: "text-emerald-400",
    glow: "from-emerald-500/20 to-emerald-500/0",
  },
  {
    step: "02",
    title: "Draft",
    subtitle: "Groq Strategy Builder",
    desc: "Generate schema-validated strategy specs + Python modules across a 3-model Groq free-tier pool with automatic 429 failover, AST import allowlist, and isolated pytest checks.",
    icon: Bot,
    accent: "text-indigo-400",
    glow: "from-indigo-500/20 to-indigo-500/0",
  },
  {
    step: "03",
    title: "Backtest",
    subtitle: "CFD SimBroker Replay",
    desc: "Bar-by-bar event replay with strict next-bar fills, single-counted half-spread + optional $0-$3/lot commission, exit-time FX conversion, and daily lockout.",
    icon: Activity,
    accent: "text-emerald-400",
    glow: "from-emerald-500/20 to-emerald-500/0",
  },
  {
    step: "04",
    title: "Walk-Forward",
    subtitle: "Purged OOS Validation",
    desc: "4 rolling folds across 2 years (12m train / 3m test / 3m step) with overlapping-trade purge, 1-day embargo, and isolated out-of-sample equity reporting.",
    icon: ShieldCheck,
    accent: "text-indigo-400",
    glow: "from-indigo-500/20 to-indigo-500/0",
  },
];

function TerminalPreviewCard({ reducedMotion }: { reducedMotion: boolean }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 180, damping: 24 });
  const smoothY = useSpring(mouseY, { stiffness: 180, damping: 24 });

  const rotateX = useTransform(smoothY, [-0.5, 0.5], reducedMotion ? [0, 0] : [7, -7]);
  const rotateY = useTransform(smoothX, [-0.5, 0.5], reducedMotion ? [0, 0] : [-9, 9]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(x);
    mouseY.set(y);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <div
      className="relative mx-auto w-full max-w-xl [perspective:1200px]"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Ambient glow behind terminal */}
      <div className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-emerald-500/20 via-indigo-500/15 to-transparent opacity-70 blur-2xl" />

      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        initial={reducedMotion ? false : { opacity: 0, y: 24, rotateX: 6, rotateY: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#111116]/95 p-5 shadow-2xl shadow-black/80 backdrop-blur-xl transition-colors duration-300 hover:border-emerald-500/40"
      >
        {/* Top bar */}
        <div className="mb-4 flex items-center justify-between border-b border-white/8 pb-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
            <span className="ml-2 font-mono text-xs text-zinc-400">
              XAUUSD • 15m • orb_15m
            </span>
          </div>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-wide text-amber-300 uppercase">
            Sample Data
          </span>
        </div>

        {/* Mini OHLC Chart SVG */}
        <div className="relative mb-4 rounded-xl border border-white/5 bg-[#09090B]/90 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span>O: 2,364.20 &nbsp; H: 2,389.50 &nbsp; L: 2,358.10</span>
            <span className="text-emerald-400">+1.42% (Sample)</span>
          </div>
          <svg
            viewBox="0 0 320 115"
            className="h-36 w-full"
            role="img"
            aria-label="Sample candlestick chart preview"
          >
            {/* Gridlines */}
            {[25, 55, 85].map((y) => (
              <line
                key={y}
                x1="0"
                y1={y}
                x2="320"
                y2={y}
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="3 3"
              />
            ))}
            {/* Equity line overlay */}
            <polyline
              fill="none"
              stroke="rgba(99,102,241,0.55)"
              strokeWidth="1.5"
              points="10,92 30,89 50,82 70,76 90,78 110,68 130,61 150,58 170,62 190,54 210,49 230,46 250,42 270,35 290,26 310,18"
            />
            {SAMPLE_CANDLES.map((c, idx) => {
              const x = 10 + idx * 20;
              const scaleY = (v: number) => 110 - v;
              const top = Math.min(scaleY(c.o), scaleY(c.c));
              const bodyH = Math.max(3, Math.abs(scaleY(c.o) - scaleY(c.c)));
              const color = c.up ? "#10B981" : "#F43F5E";
              return (
                <g key={idx}>
                  <line
                    x1={x}
                    y1={scaleY(c.h)}
                    x2={x}
                    y2={scaleY(c.l)}
                    stroke={color}
                    strokeWidth="1.4"
                  />
                  <rect
                    x={x - 4.5}
                    y={top}
                    width="9"
                    height={bodyH}
                    rx="1.5"
                    fill={color}
                    fillOpacity="0.9"
                  />
                  {c.marker && (
                    <circle
                      cx={x}
                      cy={c.marker === "BUY" ? scaleY(c.l) + 7 : scaleY(c.h) - 7}
                      r="3"
                      fill={c.marker === "BUY" ? "#10B981" : c.marker === "TP" ? "#6366F1" : "#F43F5E"}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Simulated Metrics Strip */}
        <div className="grid grid-cols-3 gap-2.5 font-mono">
          <div className="rounded-lg border border-white/6 bg-white/[0.02] p-2.5">
            <div className="text-[10px] text-zinc-500 uppercase">OOS Sharpe</div>
            <div className="mt-0.5 text-sm font-semibold text-emerald-400 tabular-nums">
              1.84
            </div>
          </div>
          <div className="rounded-lg border border-white/6 bg-white/[0.02] p-2.5">
            <div className="text-[10px] text-zinc-500 uppercase">Profit Factor</div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-100 tabular-nums">
              1.68
            </div>
          </div>
          <div className="rounded-lg border border-white/6 bg-white/[0.02] p-2.5">
            <div className="text-[10px] text-zinc-500 uppercase">Max Drawdown</div>
            <div className="mt-0.5 text-sm font-semibold text-indigo-300 tabular-nums">
              -3.12%
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-zinc-500">
          <span>SimBroker: $0.00 comm • 1.8 bps spread</span>
          <span className="text-emerald-400/90">Next-bar open fills</span>
        </div>
      </motion.div>
    </div>
  );
}

export default function LandingPage() {
  const reducedMotion = Boolean(useReducedMotion());
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthOffline, setHealthOffline] = useState(false);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthOffline(false);
        }
      })
      .catch(() => {
        if (active) {
          setHealthOffline(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const fadeUp = (delay: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 18 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="relative min-h-screen bg-[#09090B] text-zinc-100">
      {/* Background grid & radial glows */}
      <div className="pointer-events-none fixed inset-0 bg-quant-grid opacity-80" />
      <div className="pointer-events-none fixed top-0 left-1/2 h-[540px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.13),rgba(99,102,241,0.08)_45%,transparent_70%)] blur-3xl" />

      {/* Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#09090B]/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-inner shadow-emerald-500/20">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="font-mono text-sm font-semibold tracking-tight text-white">
              Quant<span className="text-emerald-400">Bench</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-zinc-400 md:flex">
            <a href="#features" className="transition-colors hover:text-white">
              Features
            </a>
            <a href="#execution" className="transition-colors hover:text-white">
              Execution
            </a>
            <a href="#architecture" className="transition-colors hover:text-white">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/workbench"
              className="group relative inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.22)] transition-all hover:border-emerald-400/70 hover:bg-emerald-500/25 hover:text-white sm:text-sm"
            >
              <span>Launch Workbench</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-4 pt-16 pb-20 sm:px-6 md:pt-24 md:pb-28 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <motion.div
                {...fadeUp(0)}
                className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Local-First CFD Quant Testing Workbench</span>
              </motion.div>

              <motion.h1
                {...fadeUp(0.08)}
                className="text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]"
              >
                Test CFD edges with{" "}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-200 to-indigo-400 bg-clip-text text-transparent">
                  zero lookahead
                </span>{" "}
                and Groq AI.
              </motion.h1>

              <motion.p
                {...fadeUp(0.16)}
                className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg"
              >
                A local-first research terminal combining DuckDB &amp; Parquet bar storage,
                low-commission CFD execution math, purged 2-year walk-forward splits, and
                AST-verified Groq strategy drafting with 3-model 429 failover.
              </motion.p>

              <motion.div
                {...fadeUp(0.24)}
                className="mt-8 flex flex-wrap items-center gap-3.5"
              >
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_32px_rgba(16,185,129,0.35)] transition-all hover:bg-emerald-400 active:scale-[0.99]"
                >
                  <Terminal className="h-4 w-4" />
                  <span>Launch Workbench</span>
                </Link>
                <Link
                  href="/workbench?studio=ai"
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/12 px-5 py-3 text-sm font-semibold text-indigo-200 transition-all hover:border-indigo-400/60 hover:bg-indigo-500/20 hover:text-white active:scale-[0.99]"
                >
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                  <span>Draft Strategy</span>
                </Link>
              </motion.div>

              <motion.div
                {...fadeUp(0.32)}
                className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-zinc-500"
              >
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Python 3.11+ • Polars • DuckDB
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  MCP Stdio + Typer CLI
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-indigo-400" />
                  No Cloud Keys Required Offline
                </span>
              </motion.div>
            </div>

            <div className="lg:col-span-6">
              <TerminalPreviewCard reducedMotion={reducedMotion} />
            </div>
          </div>
        </section>

        {/* Bento Feature Grid */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <div className="mb-12 max-w-2xl">
            <p className="font-mono text-xs font-semibold tracking-widest text-emerald-400 uppercase">
              Core Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Built for disciplined retail &amp; prop quant research.
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {/* Card 1: 6-CFD Universe */}
            <motion.div
              whileHover={reducedMotion ? undefined : { y: -4 }}
              transition={{ duration: 0.2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/8 bg-[#111116]/90 p-6 transition-all hover:border-emerald-500/40 hover:shadow-[0_0_32px_rgba(16,185,129,0.1)] md:col-span-3"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                  <Globe className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-zinc-500">UTC + IANA DST</span>
              </div>
              <h3 className="text-lg font-semibold text-white">6-Symbol CFD Universe</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Normalized UTC 1m bars across FX, metals, equity indices, and 24/7 crypto with
                per-symbol tick sizes, quote currencies, and session calendars.
              </p>
              <div className="mt-5 grid grid-cols-3 gap-2">
                {UNIVERSE_TICKERS.map((t) => (
                  <div
                    key={t.sym}
                    className="rounded-lg border border-white/6 bg-white/[0.025] px-2.5 py-2 font-mono"
                  >
                    <div className="text-xs font-semibold text-zinc-100">{t.sym}</div>
                    <div className="mt-0.5 text-[10px] text-zinc-500">
                      {t.tag} • {t.spread}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Card 2: 2-Year Parquet Engine */}
            <motion.div
              whileHover={reducedMotion ? undefined : { y: -4 }}
              transition={{ duration: 0.2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/8 bg-[#111116]/90 p-6 transition-all hover:border-indigo-500/40 hover:shadow-[0_0_32px_rgba(99,102,241,0.12)] md:col-span-3"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                  <Database className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-zinc-500">Polars + DuckDB</span>
              </div>
              <h3 className="text-lg font-semibold text-white">2-Year Partitioned Parquet Cache</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Stores canonical 1m bars under <code className="text-zinc-200">data/parquet/&#123;symbol&#125;/&#123;tf&#125;/</code> with
                timestamp deduplication, incremental missing-range fetch, and local 5m/15m/1h
                resampling that never invents bars across weekend or holiday gaps.
              </p>
              <div className="mt-5 rounded-xl border border-white/6 bg-[#09090B] p-3 font-mono text-xs text-zinc-400">
                <div className="text-emerald-400">$ qw ingest-data --symbol XAUUSD --dry-run</div>
                <div className="mt-1 text-zinc-500">
                  cached=true • derived=[5m, 15m, 1h] • sha256 verified
                </div>
              </div>
            </motion.div>

            {/* Card 3: Low-Commission CFD SimBroker */}
            <motion.div
              id="execution"
              whileHover={reducedMotion ? undefined : { y: -4 }}
              transition={{ duration: 0.2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/8 bg-[#111116]/90 p-6 transition-all hover:border-emerald-500/40 hover:shadow-[0_0_32px_rgba(16,185,129,0.1)] md:col-span-2"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <Cpu className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Low-Commission SimBroker</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Default <span className="font-mono text-emerald-300">$0.00</span> spread-only CFD
                execution or configurable <span className="font-mono text-zinc-200">$0-$3/lot</span>{" "}
                &amp; <span className="font-mono text-zinc-200">0-0.5 bps</span> fee models.
                Exit-time JPY/CHF USD conversion, stop-before-target ambiguity handling, and daily
                drawdown lockout.
              </p>
            </motion.div>

            {/* Card 4: Groq AI Strategy Builder */}
            <motion.div
              whileHover={reducedMotion ? undefined : { y: -4 }}
              transition={{ duration: 0.2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/8 bg-[#111116]/90 p-6 transition-all hover:border-indigo-500/40 hover:shadow-[0_0_32px_rgba(99,102,241,0.12)] md:col-span-2"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                <Bot className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Groq AI Strategy Builder</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Switch across <code className="text-zinc-200">gpt-oss-120b</code>,{" "}
                <code className="text-zinc-200">qwen3.8-27b</code>, and{" "}
                <code className="text-zinc-200">gpt-oss-20b</code> with automatic 429 failover,
                live daily quota tracking, AST allowlist checks, and isolated pytest smoke tests.
              </p>
            </motion.div>

            {/* Card 5: Walk-Forward Validator */}
            <motion.div
              whileHover={reducedMotion ? undefined : { y: -4 }}
              transition={{ duration: 0.2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/8 bg-[#111116]/90 p-6 transition-all hover:border-emerald-500/40 hover:shadow-[0_0_32px_rgba(16,185,129,0.1)] md:col-span-2"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <GitBranch className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Purged Walk-Forward Engine</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Rolling 12-month train / 3-month test / 3-month step across 2 years (4 OOS folds),
                purging overlapping train trades with configurable 1-day embargo and git SHA + data
                hash reproducibility.
              </p>
            </motion.div>
          </div>
        </section>

        {/* Pipeline Strip */}
        <section
          id="architecture"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-widest text-indigo-400 uppercase">
                End-to-End Architecture
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                One service layer across Web, CLI &amp; MCP.
              </h2>
            </div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-1.5 font-mono text-xs text-zinc-400">
              <Layers className="h-3.5 w-3.5 text-emerald-400" />
              <span>ingest_data • run_backtest • run_walk_forward • list_runs</span>
            </div>
          </div>

          <div className="relative grid gap-4 md:grid-cols-4">
            {/* Connecting horizontal accent line on desktop */}
            <div className="pointer-events-none absolute top-11 right-8 left-8 hidden h-px bg-gradient-to-r from-emerald-500/40 via-indigo-500/40 to-emerald-500/40 md:block" />

            {PIPELINE_STEPS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.05 }}
                  transition={{ duration: 0.4, delay: idx * 0.06 }}
                  className="relative rounded-2xl border border-white/8 bg-[#111116]/95 p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-b ${item.glow} ${item.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-zinc-600">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{item.title}</h3>
                  <div className="mt-0.5 font-mono text-[11px] text-emerald-400/90">
                    {item.subtitle}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                    {item.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Minimal Footer with Real Health Endpoint Status Badge */}
      <footer className="relative z-10 border-t border-white/8 bg-[#09090B]/90">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 text-xs text-zinc-500">
            <span className="font-mono font-semibold text-zinc-300">QuantBench</span>
            <span>•</span>
            <span>Local-First CFD Quant Workbench (MVP)</span>
          </div>

          <div
            data-testid="health-status-badge"
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 font-mono text-xs text-zinc-300"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                healthOffline
                  ? "bg-amber-400"
                  : health?.engine === "ready"
                  ? "bg-emerald-400 shadow-[0_0_8px_#10B981]"
                  : "bg-zinc-500"
              }`}
            />
            {healthOffline ? (
              <span>Local API Offline • Start uvicorn on :8000</span>
            ) : health ? (
              <span>
                Local Engine Ready &bull;{" "}
                {health.groq_configured
                  ? "Groq API Ready"
                  : "Groq API Ready (Add Key in .env)"}
              </span>
            ) : (
              <span>Checking Local Engine…</span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
