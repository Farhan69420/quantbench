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
  ArrowUp,
  ArrowUpRight,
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
import LiquidBackdrop from "./LiquidBackdrop";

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
  { sym: "XAUUSD", tag: "Metals", spread: "1.8 bps", tint: "bg-amber-200/90 text-zinc-950" },
  { sym: "GBPJPY", tag: "FX", spread: "1.5 bps", tint: "bg-violet-300/90 text-zinc-950" },
  { sym: "USDCHF", tag: "FX", spread: "1.2 bps", tint: "bg-sky-300/90 text-zinc-950" },
  { sym: "NQ", tag: "Futures", spread: "0.8 bps", tint: "bg-emerald-300/90 text-zinc-950" },
  { sym: "S&P", tag: "Index", spread: "0.6 bps", tint: "bg-white/90 text-zinc-950" },
  { sym: "BTCUSD", tag: "24/7", spread: "4.0 bps", tint: "bg-fuchsia-300/90 text-zinc-950" },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Ingest",
    subtitle: "2-Year UTC Parquet",
    desc: "Incremental Massive API fetch or deterministic offline dry-run. 1m canonical bars resampled locally to 5m, 15m, and 1h with zero gap fabrication.",
    icon: Database,
    accent: "text-emerald-300",
    pill: "bg-emerald-300/15 border-emerald-300/30",
  },
  {
    step: "02",
    title: "Draft",
    subtitle: "Groq Strategy Agent",
    desc: "Switch across gpt-oss-120b, qwen3.8-27b, and gpt-oss-20b with automatic 429 failover, AST import allowlist, and isolated pytest checks.",
    icon: Bot,
    accent: "text-violet-300",
    pill: "bg-violet-300/15 border-violet-300/30",
  },
  {
    step: "03",
    title: "Backtest",
    subtitle: "CFD SimBroker Replay",
    desc: "Bar-by-bar event replay with strict next-bar fills, single-counted half-spread + optional $0–$3/lot commission, exit-time FX conversion, and daily lockout.",
    icon: Activity,
    accent: "text-sky-300",
    pill: "bg-sky-300/15 border-sky-300/30",
  },
  {
    step: "04",
    title: "Walk-Forward",
    subtitle: "Purged OOS Validation",
    desc: "4 rolling folds across 2 years (12m train / 3m test / 3m step) with overlapping-trade purge, 1-day embargo, and separate out-of-sample equity reporting.",
    icon: ShieldCheck,
    accent: "text-amber-200",
    pill: "bg-amber-200/15 border-amber-200/30",
  },
];

function LiquidTerminalPreviewCard({ reducedMotion }: { reducedMotion: boolean }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 180, damping: 24 });
  const smoothY = useSpring(mouseY, { stiffness: 180, damping: 24 });

  const rotateX = useTransform(smoothY, [-0.5, 0.5], reducedMotion ? [0, 0] : [8, -8]);
  const rotateY = useTransform(smoothX, [-0.5, 0.5], reducedMotion ? [0, 0] : [-10, 10]);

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
      {/* Liquid refraction halo */}
      <div
        className="pointer-events-none absolute -inset-6 rounded-[36px] opacity-75 blur-3xl"
        style={{
          background:
            "radial-gradient(circle at 30% 25%, rgba(196,181,253,0.3), rgba(125,211,252,0.16) 45%, rgba(110,231,183,0.14) 75%, transparent)",
        }}
      />

      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        initial={reducedMotion ? false : { opacity: 0, y: 24, rotateX: 6, rotateY: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className="liquid-glass relative overflow-hidden rounded-[30px] p-5 transition-colors duration-300 hover:border-violet-300/40"
      >
        {/* Top Liquid Bar */}
        <div className="mb-4 flex items-center justify-between border-b border-white/8 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-950">
              XAUUSD
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
              15m &bull; orb_15m
            </span>
          </div>
          <span className="rounded-full border border-amber-300/35 bg-amber-300/12 px-2.5 py-0.5 font-mono text-[10px] font-medium text-amber-200 uppercase">
            Sample Data
          </span>
        </div>

        {/* Big Fitonist-style KPI Row */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] text-zinc-400">Simulated Equity (Sample)</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-3xl font-semibold tracking-tight text-white tabular-nums">
                $114,280
              </span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-300 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-950">
                <ArrowUpRight className="h-3 w-3" />
                +14.2%
              </span>
            </div>
          </div>

          <div className="flex gap-2 font-mono">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="text-[9px] text-zinc-500 uppercase">OOS Sharpe</div>
              <div className="text-sm font-semibold text-violet-200 tabular-nums">1.84</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="text-[9px] text-zinc-500 uppercase">Max DD</div>
              <div className="text-sm font-semibold text-amber-200 tabular-nums">-3.12%</div>
            </div>
          </div>
        </div>

        {/* Dual-Curve Lavender/Gold + Candlestick SVG */}
        <div className="relative mb-4 rounded-2xl border border-white/8 bg-black/45 p-3">
          <svg
            viewBox="0 0 320 112"
            className="h-32 w-full"
            role="img"
            aria-label="Sample liquid glass candlestick and equity chart preview"
          >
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
            {/* Lavender Equity Line */}
            <polyline
              fill="none"
              stroke="#C4B5FD"
              strokeWidth="2"
              points="10,92 30,86 50,80 70,72 90,76 110,64 130,58 150,55 170,60 190,50 210,44 230,41 250,36 270,29 290,22 310,16"
            />
            {/* Warm Gold Benchmark Line */}
            <polyline
              fill="none"
              stroke="#FDE68A"
              strokeOpacity="0.7"
              strokeWidth="1.4"
              points="10,95 30,93 50,89 70,84 90,85 110,79 130,74 150,72 170,74 190,69 210,65 230,62 250,57 270,53 290,48 310,44"
            />
            {SAMPLE_CANDLES.map((c, idx) => {
              const x = 10 + idx * 20;
              const scaleY = (v: number) => 108 - v;
              const top = Math.min(scaleY(c.o), scaleY(c.c));
              const bodyH = Math.max(3, Math.abs(scaleY(c.o) - scaleY(c.c)));
              const color = c.up ? "#6EE7B7" : "#FB7185";
              return (
                <g key={idx}>
                  <line
                    x1={x}
                    y1={scaleY(c.h)}
                    x2={x}
                    y2={scaleY(c.l)}
                    stroke={color}
                    strokeWidth="1.3"
                  />
                  <rect
                    x={x - 4}
                    y={top}
                    width="8"
                    height={bodyH}
                    rx="2"
                    fill={color}
                    fillOpacity="0.88"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Mini Iridescent Groq Strategy Agent Prompt Preview */}
        <div className="iridescent-frame">
          <div className="iridescent-inner flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-violet-300">
                <Sparkles className="h-3 w-3" />
                <span>openai/gpt-oss-120b &bull; 94/100 left today</span>
              </div>
              <div className="mt-0.5 truncate text-xs text-zinc-200">
                Generate 15m XAUUSD ORB with 1.5x ATR stop &amp; 2R target…
              </div>
            </div>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-950">
              <ArrowUp className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
          </div>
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
    <div className="relative min-h-screen text-zinc-100">
      {/* Shared 3D Perspective Grid + Liquid Aurora + Interactive Cursor Spotlight */}
      <LiquidBackdrop intensity="hero" />

      {/* Sticky Floating Liquid-Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#060609]/60 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-white">
              quant<span className="text-violet-300">bench</span>
            </span>
          </Link>

          <nav className="liquid-pill hidden items-center gap-1 rounded-full p-1 text-xs md:flex">
            <a
              href="#features"
              className="rounded-full px-4 py-1.5 font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              Features
            </a>
            <a
              href="#execution"
              className="rounded-full px-4 py-1.5 font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              Execution
            </a>
            <a
              href="#architecture"
              className="rounded-full px-4 py-1.5 font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              Architecture
            </a>
          </nav>

          <Link
            href="/workbench"
            className="group inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 shadow-[0_0_28px_rgba(255,255,255,0.22)] transition-all hover:bg-zinc-200 sm:text-sm"
          >
            <span>Launch Workbench</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-4 pt-16 pb-20 sm:px-6 md:pt-24 md:pb-28 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <motion.div
                {...fadeUp(0)}
                className="liquid-pill mb-5 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-200"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_8px_#6EE7B7]" />
                <span>Local-First CFD Quant Workbench</span>
              </motion.div>

              <motion.h1
                {...fadeUp(0.08)}
                className="text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.06]"
              >
                Test CFD edges with{" "}
                <span className="bg-gradient-to-r from-violet-300 via-sky-200 to-emerald-300 bg-clip-text text-transparent">
                  zero lookahead
                </span>{" "}
                and Groq AI.
              </motion.h1>

              <motion.p
                {...fadeUp(0.16)}
                className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg"
              >
                A liquid-glass quant terminal combining DuckDB &amp; Parquet bar storage,
                low-commission CFD execution math, purged 2-year walk-forward splits, and an
                integrated 3-model Groq Strategy Agent with automatic 429 failover.
              </motion.p>

              <motion.div
                {...fadeUp(0.24)}
                className="mt-8 flex flex-wrap items-center gap-3.5"
              >
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_32px_rgba(255,255,255,0.25)] transition-all hover:bg-zinc-200 active:scale-[0.98]"
                >
                  <Terminal className="h-4 w-4" />
                  <span>Launch Workbench</span>
                </Link>
                <Link
                  href="/workbench?studio=ai"
                  className="liquid-pill inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-white transition-all hover:border-violet-300/50 hover:bg-violet-400/15 active:scale-[0.98]"
                >
                  <Sparkles className="h-4 w-4 text-violet-300" />
                  <span>Draft Strategy</span>
                </Link>
              </motion.div>

              <motion.div
                {...fadeUp(0.32)}
                className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-zinc-400"
              >
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                  DuckDB + Polars Parquet
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-violet-300" />
                  MCP Stdio + Typer CLI
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-200" />
                  AST + Pytest Safety Gate
                </span>
              </motion.div>
            </div>

            <div className="lg:col-span-6">
              <LiquidTerminalPreviewCard reducedMotion={reducedMotion} />
            </div>
          </div>
        </section>

        {/* Liquid Glass Bento Feature Grid */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <div className="mb-12 max-w-2xl">
            <p className="font-mono text-xs font-semibold tracking-widest text-violet-300 uppercase">
              Core Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Built for disciplined retail &amp; prop quant research.
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {/* Card 1: 6-CFD Universe */}
            <div className="liquid-glass liquid-glass-hover rounded-[28px] p-6 md:col-span-3">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-300/30 bg-emerald-300/12 text-emerald-200">
                  <Globe className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[10px] text-zinc-400">
                  UTC + IANA DST
                </span>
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
                    className="rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-2.5 font-mono transition hover:border-white/20"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-white">{t.sym}</span>
                      <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${t.tint}`}>
                        {t.tag}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-zinc-500">{t.spread}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 2: 2-Year Parquet Engine */}
            <div className="liquid-glass liquid-glass-hover rounded-[28px] p-6 md:col-span-3">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-300/12 text-violet-200">
                  <Database className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[10px] text-zinc-400">
                  Polars + DuckDB
                </span>
              </div>
              <h3 className="text-lg font-semibold text-white">2-Year Partitioned Parquet Cache</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Stores canonical 1m bars under{" "}
                <code className="text-zinc-200">data/parquet/&#123;symbol&#125;/&#123;tf&#125;/</code> with
                timestamp deduplication, incremental missing-range fetch, and local 5m/15m/1h
                resampling that never invents bars across weekend or holiday gaps.
              </p>
              <div className="mt-5 rounded-2xl border border-white/10 bg-black/50 p-3.5 font-mono text-xs text-zinc-400">
                <div className="text-emerald-300">$ qw ingest-data --symbol XAUUSD --dry-run</div>
                <div className="mt-1 text-zinc-500">
                  cached=true &bull; derived=[5m, 15m, 1h] &bull; sha256 verified
                </div>
              </div>
            </div>

            {/* Card 3: Low-Commission SimBroker */}
            <div
              id="execution"
              className="liquid-glass liquid-glass-hover rounded-[28px] p-6 md:col-span-2"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-300/30 bg-emerald-300/12 text-emerald-200">
                <Cpu className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Low-Commission SimBroker</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Default <span className="font-mono text-emerald-300">$0.00</span> spread-only CFD
                execution or configurable <span className="font-mono text-zinc-200">$0–$3/lot</span>{" "}
                &amp; <span className="font-mono text-zinc-200">0–0.5 bps</span> fee models.
                Exit-time JPY/CHF USD conversion, stop-before-target ambiguity handling, and daily
                drawdown lockout.
              </p>
            </div>

            {/* Card 4: Groq AI Strategy Builder */}
            <div className="liquid-glass liquid-glass-hover rounded-[28px] p-6 md:col-span-2">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-300/12 text-violet-200">
                <Bot className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Groq AI Strategy Agent</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Switch across <code className="text-zinc-200">gpt-oss-120b</code>,{" "}
                <code className="text-zinc-200">qwen3.8-27b</code>, and{" "}
                <code className="text-zinc-200">gpt-oss-20b</code> with automatic 429 failover,
                live daily quota tracking, AST allowlist checks, and isolated pytest smoke tests.
              </p>
            </div>

            {/* Card 5: Purged Walk-Forward Engine */}
            <div className="liquid-glass liquid-glass-hover rounded-[28px] p-6 md:col-span-2">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-200/30 bg-amber-200/12 text-amber-200">
                <GitBranch className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-white">Purged Walk-Forward Engine</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Rolling 12-month train / 3-month test / 3-month step across 2 years (4 OOS folds),
                purging overlapping train trades with configurable 1-day embargo and git SHA + data
                hash reproducibility.
              </p>
            </div>
          </div>
        </section>

        {/* Pipeline Strip */}
        <section
          id="architecture"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-widest text-sky-300 uppercase">
                End-to-End Architecture
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                One service layer across Web, CLI &amp; MCP.
              </h2>
            </div>
            <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs text-zinc-300">
              <Layers className="h-3.5 w-3.5 text-violet-300" />
              <span>ingest_data &bull; run_backtest &bull; run_walk_forward &bull; list_runs</span>
            </div>
          </div>

          <div className="relative grid gap-4 md:grid-cols-4">
            <div className="pointer-events-none absolute top-11 right-8 left-8 hidden h-px bg-gradient-to-r from-emerald-300/40 via-violet-300/40 to-amber-200/40 md:block" />

            {PIPELINE_STEPS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.05 }}
                  transition={{ duration: 0.4, delay: idx * 0.06 }}
                  className="liquid-glass liquid-glass-hover relative rounded-[26px] p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${item.pill} ${item.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-zinc-500">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{item.title}</h3>
                  <div className="mt-0.5 font-mono text-[11px] text-violet-300">
                    {item.subtitle}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">{item.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Minimal Liquid-Glass Footer with Real Health Endpoint Status Badge */}
      <footer className="relative z-10 border-t border-white/8 bg-[#060609]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 text-xs text-zinc-500">
            <span className="font-semibold text-zinc-200">quantbench</span>
            <span>&bull;</span>
            <span>Local-First CFD Quant Workbench</span>
          </div>

          <div
            data-testid="health-status-badge"
            className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-xs text-zinc-200"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                healthOffline
                  ? "bg-amber-300"
                  : health?.engine === "ready"
                  ? "bg-emerald-300 shadow-[0_0_8px_#6EE7B7]"
                  : "bg-zinc-500"
              }`}
            />
            {healthOffline ? (
              <span>Local API Offline &bull; Start uvicorn on :8000</span>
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
