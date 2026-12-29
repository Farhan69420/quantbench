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
  Award,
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
import {
  AnimatedAward,
  AnimatedBot,
  AnimatedCpu,
  AnimatedGitBranch,
  AnimatedGlobe,
} from "@/components/animate-ui/icons";

const SAMPLE_CANDLES = [
  { o: 58, h: 66, l: 54, c: 63, up: true },
  { o: 63, h: 68, l: 59, c: 61, up: false },
  { o: 61, h: 72, l: 60, c: 70, up: true },
  { o: 70, h: 77, l: 68, c: 75, up: true },
  { o: 75, h: 79, l: 71, c: 73, up: false },
  { o: 73, h: 83, l: 72, c: 81, up: true },
  { o: 81, h: 88, l: 79, c: 86, up: true },
  { o: 86, h: 89, l: 80, c: 82, up: false },
  { o: 82, h: 85, l: 76, c: 78, up: false },
  { o: 78, h: 81, l: 70, c: 72, up: false },
  { o: 72, h: 74, l: 64, c: 66, up: false },
  { o: 66, h: 71, l: 62, c: 69, up: true },
  { o: 69, h: 78, l: 68, c: 76, up: true },
  { o: 76, h: 84, l: 74, c: 82, up: true },
  { o: 82, h: 92, l: 80, c: 90, up: true },
  { o: 90, h: 95, l: 87, c: 93, up: true },
];

const UNIVERSE_TICKERS = [
  { sym: "XAUUSD", tag: "1:100", spread: "1.8 bps", tint: "bg-amber-200/90 text-zinc-950" },
  { sym: "GBPJPY", tag: "1:100", spread: "1.5 bps", tint: "bg-violet-300/90 text-zinc-950" },
  { sym: "USDCHF", tag: "1:100", spread: "1.2 bps", tint: "bg-sky-300/90 text-zinc-950" },
  { sym: "NQ", tag: "1:50", spread: "0.8 bps", tint: "bg-emerald-300/90 text-zinc-950" },
  { sym: "S&P", tag: "1:50", spread: "0.6 bps", tint: "bg-white/90 text-zinc-950" },
  { sym: "BTCUSD", tag: "1:10", spread: "4.0 bps", tint: "bg-fuchsia-300/90 text-zinc-950" },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Ingest",
    subtitle: "2-Year Massive 5m–1D",
    desc: "Live 2-year Massive 5m Parquet storage locally resampled to 15m, 1H, 4H, and Daily with zero fabricated gap bars.",
    icon: Database,
    accent: "text-emerald-300",
    pill: "bg-emerald-300/15 border-emerald-300/30",
  },
  {
    step: "02",
    title: "Draft",
    subtitle: "Groq 3-Model Agent",
    desc: "Switch across gpt-oss-120b, qwen3.8-27b, and gpt-oss-20b with automatic 429 failover, AST allowlist, and pytest checks.",
    icon: Bot,
    accent: "text-violet-300",
    pill: "bg-violet-300/15 border-violet-300/30",
  },
  {
    step: "03",
    title: "Backtest",
    subtitle: "Leveraged SimBroker",
    desc: "Configurable CFD leverage (1:10–1:500), spread-only or low commission, exit-time FX conversion, and daily/overall lockouts.",
    icon: Activity,
    accent: "text-sky-300",
    pill: "bg-sky-300/15 border-sky-300/30",
  },
  {
    step: "04",
    title: "Prop Firm",
    subtitle: "Monte Carlo & Walk-Forward",
    desc: "4-fold purged walk-forward plus 2,000-path Monte Carlo simulation predicting exact pass probability for FTMO & funded challenges.",
    icon: Award,
    accent: "text-fuchsia-300",
    pill: "bg-fuchsia-300/15 border-fuchsia-300/30",
  },
];

function CosmicTerminalPreview({ reducedMotion }: { reducedMotion: boolean }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 180, damping: 24 });
  const smoothY = useSpring(mouseY, { stiffness: 180, damping: 24 });

  const rotateX = useTransform(smoothY, [-0.5, 0.5], reducedMotion ? [0, 0] : [6, -6]);
  const rotateY = useTransform(smoothX, [-0.5, 0.5], reducedMotion ? [0, 0] : [-8, 8]);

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
      className="relative mx-auto w-full max-w-5xl [perspective:1400px]"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div
        className="pointer-events-none absolute -inset-8 rounded-[42px] opacity-80 blur-3xl"
        style={{
          background:
            "radial-gradient(ellipse at 50% 35%, rgba(139,92,246,0.34), rgba(99,102,241,0.16) 45%, transparent 72%)",
        }}
      />

      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        initial={reducedMotion ? false : { opacity: 0, y: 28, rotateX: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className="liquid-glass relative overflow-hidden rounded-[32px] p-5 sm:p-6"
      >
        {/* Top Terminal Bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-3 py-0.5 font-mono text-[10px] font-bold text-zinc-950">
              XAUUSD
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
              5m &bull; 15m &bull; 1H &bull; 4H &bull; 1D
            </span>
            <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
              1:100 CFD Leverage
            </span>
          </div>
          <span className="rounded-full border border-amber-300/35 bg-amber-300/12 px-2.5 py-0.5 font-mono text-[10px] font-medium text-amber-200 uppercase">
            Sample Data
          </span>
        </div>

        {/* Fintech Dashboard Preview Grid (Customy-inspired Semi-Circle Gauge + Wide Equity/Candles) */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Prop Firm Pass Gauge + KPIs */}
          <div className="flex flex-col justify-between rounded-2xl border border-white/8 bg-black/45 p-4 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>FTMO 2-Step Pass Odds</span>
                <span className="rounded-full bg-emerald-300 px-2 py-0.5 font-mono text-[9px] font-bold text-zinc-950">
                  STRONG EDGE
                </span>
              </div>
              <div className="mt-3 flex flex-col items-center">
                <svg viewBox="0 0 180 100" className="h-28 w-44" role="img" aria-label="Sample prop firm pass gauge">
                  <defs>
                    <linearGradient id="heroPropArc" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#6366F1" />
                      <stop offset="55%" stopColor="#A855F7" />
                      <stop offset="100%" stopColor="#F0ABFC" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 18 88 A 72 72 0 0 1 162 88"
                    fill="none"
                    stroke="rgba(255,255,255,0.09)"
                    strokeWidth="13"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 18 88 A 72 72 0 0 1 162 88"
                    fill="none"
                    stroke="url(#heroPropArc)"
                    strokeWidth="13"
                    strokeLinecap="round"
                    strokeDasharray="226"
                    strokeDashoffset="58"
                  />
                </svg>
                <div className="-mt-11 text-center">
                  <div className="font-mono text-2xl font-bold text-white tabular-nums">74.2%</div>
                  <div className="font-mono text-[10px] text-zinc-400">2,000 Monte Carlo Paths</div>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 font-mono">
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
                <div className="text-[9px] text-zinc-500 uppercase">Simulated Equity</div>
                <div className="mt-0.5 text-sm font-semibold text-white">$114,280</div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
                <div className="text-[9px] text-zinc-500 uppercase">OOS Sharpe</div>
                <div className="mt-0.5 text-sm font-semibold text-violet-200">1.84</div>
              </div>
            </div>
          </div>

          {/* Right: Expanded Candles + Equity + Mini Iridescent Agent */}
          <div className="space-y-3.5 lg:col-span-8">
            <div className="rounded-2xl border border-white/8 bg-black/45 p-3.5">
              <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
                <span className="text-zinc-300">XAUUSD • Live 2Y Parquet Replay</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-300 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                  <ArrowUpRight className="h-3 w-3" />
                  +14.28%
                </span>
              </div>
              <svg
                viewBox="0 0 360 112"
                className="h-32 w-full"
                role="img"
                aria-label="Sample candlestick and equity curve"
              >
                {[24, 54, 84].map((y) => (
                  <line
                    key={y}
                    x1="0"
                    y1={y}
                    x2="360"
                    y2={y}
                    stroke="rgba(255,255,255,0.05)"
                    strokeDasharray="3 3"
                  />
                ))}
                <polyline
                  fill="none"
                  stroke="#C4B5FD"
                  strokeWidth="2.2"
                  points="10,92 34,85 58,78 82,71 106,74 130,62 154,56 178,52 202,57 226,47 250,41 274,38 298,32 322,24 346,16"
                />
                {SAMPLE_CANDLES.map((c, idx) => {
                  const x = 14 + idx * 22;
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
                        x={x - 4.5}
                        y={top}
                        width="9"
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

            <div className="iridescent-frame">
              <div className="iridescent-inner flex items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] text-violet-300">
                    <Sparkles className="h-3 w-3" />
                    <span>openai/gpt-oss-120b &bull; Auto-Failover Active</span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-zinc-200">
                    Draft a 15m XAUUSD Opening Range Breakout sized for FTMO 5% daily drawdown…
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-950">
                  <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                </span>
              </div>
            </div>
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
      <LiquidBackdrop intensity="hero" />

      {/* Sticky Cosmic Liquid-Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#04030A]/60 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-violet-300/35 bg-gradient-to-br from-violet-500/25 to-indigo-500/15 text-violet-200 shadow-[0_0_20px_rgba(139,92,246,0.35)]">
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
            className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-500 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.45)] transition-all hover:brightness-110 sm:text-sm"
          >
            <span>Launch Workbench</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </header>

      <main className="relative z-10">
        {/* Centered Cosmic Fintech Hero (Customy Inspired) */}
        <section className="mx-auto max-w-7xl px-4 pt-16 pb-16 sm:px-6 md:pt-24 md:pb-24 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <motion.div
              {...fadeUp(0)}
              className="liquid-pill mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-violet-100"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_8px_#6EE7B7]" />
              <span>Local-First Institutional CFD Quant Workbench</span>
            </motion.div>

            <motion.h1
              {...fadeUp(0.08)}
              className="text-4xl font-bold tracking-tight text-white uppercase sm:text-6xl lg:text-[68px] lg:leading-[1.02]"
            >
              Next-Gen AI For{" "}
              <span className="bg-gradient-to-r from-white via-violet-200 to-fuchsia-300 bg-clip-text text-transparent">
                CFD Quant Testing
              </span>
            </motion.h1>

            <motion.p
              {...fadeUp(0.16)}
              className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-300/85 sm:text-lg"
            >
              Test 5m–Daily strategies across 2 years of live Massive Parquet bars with configurable
              CFD leverage, low-commission SimBroker execution, purged walk-forward splits, and a
              Monte Carlo prop-firm challenge predictor.
            </motion.p>

            <motion.div
              {...fadeUp(0.24)}
              className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
            >
              <Link
                href="/workbench"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-500 px-7 py-3 text-sm font-semibold text-white shadow-[0_0_36px_rgba(139,92,246,0.5)] transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <Terminal className="h-4 w-4" />
                <span>Launch Workbench</span>
              </Link>
              <Link
                href="/workbench?studio=ai"
                className="liquid-pill inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white transition-all hover:border-violet-300/50 hover:bg-violet-400/15 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4 text-violet-300" />
                <span>Draft Strategy</span>
              </Link>
            </motion.div>

            <motion.div
              {...fadeUp(0.3)}
              className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-xs text-zinc-400"
            >
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                5m / 15m / 1H / 4H / 1D
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-violet-300" />
                CFD Leverage 1:10–1:500
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-fuchsia-300" />
                Prop Firm Monte Carlo
              </span>
            </motion.div>
          </div>

          <div className="mt-14">
            <CosmicTerminalPreview reducedMotion={reducedMotion} />
          </div>
        </section>

        {/* Liquid Glass Fintech Bento Feature Grid */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <div className="mb-12 text-center">
            <p className="font-mono text-xs font-semibold tracking-widest text-violet-300 uppercase">
              Power Features
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Precision fintech tools for systematic CFD traders.
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {/* Card 1: 6-CFD Universe — Dark Indigo-Glass Card */}
            <div className="bento-pearl liquid-glass-hover rounded-[28px] p-6 md:col-span-3">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-indigo-300/30 bg-indigo-400/15 text-indigo-200">
                  <AnimatedGlobe size={20} />
                </div>
                <span className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 font-mono text-[10px] text-zinc-300">
                  5m–1D • 2Y Live
                </span>
              </div>
              <h3 className="text-lg font-semibold text-white">6-Symbol Live CFD Universe</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300/80">
                2-year Massive historical coverage across Gold, FX crosses, Nasdaq/S&amp;P proxies,
                and 24/7 Bitcoin—with per-symbol leverage, tick sizes, and DST-aware sessions.
              </p>
              <div className="mt-5 grid grid-cols-3 gap-2">
                {UNIVERSE_TICKERS.map((t) => (
                  <div
                    key={t.sym}
                    className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 font-mono transition hover:border-violet-300/40"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-white">{t.sym}</span>
                      <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${t.tint}`}>
                        {t.tag}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-zinc-400">{t.spread}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 2: Prop Firm Challenge Predictor — Dark Amethyst-Glass Card */}
            <div className="bento-lavender liquid-glass-hover rounded-[28px] p-6 md:col-span-3">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-violet-300/35 bg-violet-400/20 text-violet-200">
                  <AnimatedAward size={20} />
                </div>
                <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1 font-mono text-[10px] text-violet-200">
                  2,000-Path Monte Carlo
                </span>
              </div>
              <h3 className="text-lg font-semibold text-white">Prop Firm Pass-Odds Predictor</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300/80">
                Configure FTMO 2-Step, 1-Step Trailing, or custom daily &amp; overall drawdown rules
                and run 2,000 bootstrapped paths over your backtest trades to predict pass odds and
                optimal risk-per-trade sizing.
              </p>
              <div className="mt-5 grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                  <div className="text-[10px] text-zinc-400 uppercase">Static / Trail</div>
                  <div className="mt-1 font-semibold text-violet-200">Both Modes</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                  <div className="text-[10px] text-zinc-400 uppercase">Sensitivity</div>
                  <div className="mt-1 font-semibold text-emerald-300">0.5%–2.0%</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                  <div className="text-[10px] text-zinc-400 uppercase">Breach Split</div>
                  <div className="mt-1 font-semibold text-rose-300">Daily vs Total</div>
                </div>
              </div>
            </div>

            {/* Card 3: Leveraged CFD SimBroker — Dark Emerald-Glass Card */}
            <div
              id="execution"
              className="bento-mint liquid-glass-hover rounded-[28px] p-6 md:col-span-2"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-300/35 bg-emerald-400/20 text-emerald-200">
                <AnimatedCpu size={20} />
              </div>
              <h3 className="text-lg font-semibold text-white">Leveraged CFD SimBroker</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300/80">
                Configurable <span className="font-mono text-emerald-200">1:10–1:500</span> margin
                enforcement, spread-only <span className="font-mono text-emerald-300">$0.00</span>{" "}
                or low-commission fills, exit-time JPY/CHF conversion, max daily trades, and overall
                drawdown circuit breakers.
              </p>
            </div>

            {/* Card 4: Groq AI Strategy Agent — Dark Sapphire-Glass Card */}
            <div className="bento-sky liquid-glass-hover rounded-[28px] p-6 md:col-span-2">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-sky-300/35 bg-sky-400/20 text-sky-200">
                <AnimatedBot size={20} />
              </div>
              <h3 className="text-lg font-semibold text-white">Groq 3-Model AI Agent</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300/80">
                Conversational strategy builder across{" "}
                <code className="text-sky-200">gpt-oss-120b</code>,{" "}
                <code className="text-sky-200">qwen3.8-27b</code>, and{" "}
                <code className="text-sky-200">gpt-oss-20b</code> with 429 failover, AST checks,
                auto-repair, and one-click backtesting.
              </p>
            </div>

            {/* Card 5: Purged Walk-Forward Engine — Dark Crimson-Glass Card */}
            <div className="bento-peach liquid-glass-hover rounded-[28px] p-6 md:col-span-2">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-300/35 bg-rose-400/20 text-rose-200">
                <AnimatedGitBranch size={20} />
              </div>
              <h3 className="text-lg font-semibold text-white">Purged Walk-Forward Engine</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300/80">
                Rolling 12m train / 3m test / 3m step across 2 years (4 OOS folds), purging
                overlapping train trades with 1-day embargo and SHA-256 dataset reproducibility.
              </p>
            </div>
          </div>
        </section>

        {/* Pipeline Strip */}
        <section
          id="architecture"
          className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20 lg:px-8"
        >
          <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-widest text-violet-300 uppercase">
                End-to-End Architecture
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                One engine across Web, CLI &amp; MCP.
              </h2>
            </div>
            <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs text-zinc-300">
              <Layers className="h-3.5 w-3.5 text-violet-300" />
              <span>ingest_data &bull; run_backtest &bull; run_walk_forward &bull; list_runs</span>
            </div>
          </div>

          <div className="relative grid gap-4 md:grid-cols-4">
            <div className="pointer-events-none absolute top-11 right-8 left-8 hidden h-px bg-gradient-to-r from-emerald-300/40 via-violet-300/50 to-fuchsia-300/40 md:block" />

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

        {/* Cosmic Violet Horizon Portal CTA (Customy Reference Bottom Signature) */}
        <section className="relative mx-auto max-w-5xl overflow-hidden px-4 py-16 text-center sm:px-6">
          <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
            <div
              className="h-56 w-[520px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(ellipse at center, rgba(167,139,250,0.45) 0%, rgba(109,40,217,0.2) 50%, transparent 72%)",
              }}
            />
          </div>
          <div className="liquid-glass relative overflow-hidden rounded-[32px] px-6 py-12 sm:px-12">
            <div className="pointer-events-none absolute inset-x-12 -top-1 h-[2px] bg-gradient-to-r from-transparent via-violet-200 to-transparent opacity-80" />
            <p className="font-mono text-[11px] tracking-widest text-violet-300 uppercase">
              Start Testing Locally
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Ready to validate your edge before risking funded fees?
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-sm text-zinc-400">
              Open the workbench to run 5m–1D replays across 2 years of cached Massive data, tune
              leverage, and simulate your prop firm pass probability.
            </p>
            <div className="mt-6 flex justify-center">
              <Link
                href="/workbench"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-500 px-7 py-3 text-sm font-semibold text-white shadow-[0_0_36px_rgba(139,92,246,0.5)] transition hover:brightness-110"
              >
                <span>Open QuantBench Workbench</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Cosmic Liquid-Glass Footer */}
      <footer className="relative z-10 border-t border-white/8 bg-[#04030A]/75 backdrop-blur-xl">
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
