"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";
import {
  AnimatedAward,
  AnimatedBot,
  AnimatedCpu,
  AnimatedGitBranch,
  AnimatedGlobe,
  AnimatedLayers,
  AnimatedSparkles,
  AnimatedTrendingUp,
} from "@/components/animate-ui/icons";
import LiquidBackdrop from "./LiquidBackdrop";
import { Scroll3DStage, Tilt3DCard } from "./Tilt3DCard";

const SAMPLE_CANDLES = [
  { o: 36, h: 48, l: 31, c: 44, up: true },
  { o: 44, h: 52, l: 40, c: 42, up: false },
  { o: 42, h: 57, l: 39, c: 55, up: true },
  { o: 55, h: 66, l: 50, c: 63, up: true },
  { o: 63, h: 68, l: 53, c: 56, up: false },
  { o: 56, h: 72, l: 55, c: 69, up: true },
  { o: 69, h: 78, l: 64, c: 76, up: true },
  { o: 76, h: 83, l: 70, c: 72, up: false },
  { o: 72, h: 88, l: 70, c: 85, up: true },
  { o: 85, h: 94, l: 80, c: 91, up: true },
  { o: 91, h: 96, l: 84, c: 87, up: false },
  { o: 87, h: 102, l: 85, c: 99, up: true },
  { o: 99, h: 107, l: 94, c: 104, up: true },
  { o: 104, h: 112, l: 100, c: 110, up: true },
];

const UNIVERSE_MONOLITHS = [
  {
    sym: "XAUUSD",
    name: "Spot Gold CFD",
    feed: "Massive Live",
    bars5m: "139,796",
    spread: "1.8 bps",
    leverage: "1:100",
    bento: "bento-lavender",
    glare: "rgba(167, 139, 250, 0.28)",
    stroke: "#C4B5FD",
    path: "M4 34 L22 30 L40 32 L58 22 L76 25 L94 14 L112 16 L130 8",
    badgeCls: "border-emerald-300/35 bg-emerald-400/15 text-emerald-200",
  },
  {
    sym: "GBPJPY",
    name: "Sterling / Yen",
    feed: "Massive Live",
    bars5m: "136,538",
    spread: "1.6 bps",
    leverage: "1:100",
    bento: "bento-sky",
    glare: "rgba(59, 158, 255, 0.28)",
    stroke: "#7DD3FC",
    path: "M4 28 L22 24 L40 29 L58 18 L76 20 L94 12 L112 15 L130 9",
    badgeCls: "border-emerald-300/35 bg-emerald-400/15 text-emerald-200",
  },
  {
    sym: "USDCHF",
    name: "Dollar / Swissie",
    feed: "Massive Live",
    bars5m: "146,083",
    spread: "1.4 bps",
    leverage: "1:100",
    bento: "bento-mint",
    glare: "rgba(52, 211, 153, 0.28)",
    stroke: "#6EE7B7",
    path: "M4 20 L22 24 L40 19 L58 26 L76 22 L94 16 L112 18 L130 12",
    badgeCls: "border-emerald-300/35 bg-emerald-400/15 text-emerald-200",
  },
  {
    sym: "NQ",
    name: "Nasdaq-100 (QQQ)",
    feed: "QQQ Proxy",
    bars5m: "96,235",
    spread: "1.2 bps",
    leverage: "1:50",
    bento: "bento-pearl",
    glare: "rgba(129, 140, 248, 0.28)",
    stroke: "#A5B4FC",
    path: "M4 36 L22 31 L40 27 L58 29 L76 19 L94 15 L112 11 L130 6",
    badgeCls: "border-violet-300/35 bg-violet-400/15 text-violet-200",
  },
  {
    sym: "S&P",
    name: "S&P 500 (SPY)",
    feed: "SPY Proxy",
    bars5m: "95,939",
    spread: "1.0 bps",
    leverage: "1:50",
    bento: "bento-lavender",
    glare: "rgba(192, 132, 252, 0.26)",
    stroke: "#DDD6FE",
    path: "M4 34 L22 30 L40 28 L58 23 L76 21 L94 16 L112 13 L130 8",
    badgeCls: "border-violet-300/35 bg-violet-400/15 text-violet-200",
  },
  {
    sym: "BTCUSD",
    name: "Bitcoin 24/7 CFD",
    feed: "Massive Live",
    bars5m: "208,593",
    spread: "3.5 bps",
    leverage: "1:20",
    bento: "bento-peach",
    glare: "rgba(251, 113, 133, 0.28)",
    stroke: "#FDA4AF",
    path: "M4 32 L22 35 L40 24 L58 28 L76 15 L94 20 L112 10 L130 7",
    badgeCls: "border-emerald-300/35 bg-emerald-400/15 text-emerald-200",
  },
];

const PRESENTATION_ACTS = [
  { id: "act-stage", num: "01", label: "3D Stage" },
  { id: "features", num: "02", label: "Engine Deck" },
  { id: "execution", num: "03", label: "6-CFD Matrix" },
  { id: "architecture", num: "04", label: "Pipeline" },
  { id: "act-portal", num: "05", label: "Launch Portal" },
] as const;

const PIPELINE_STEPS = [
  {
    num: "01",
    title: "Ingest",
    subtitle: "2Y Massive Parquet",
    desc: "Incremental 5m OHLCV cache normalized to UTC, automatically resampled to 15m, 1H, 4H, and 1D with zero duplicate bars.",
    bento: "bento-sky",
    glare: "rgba(59, 158, 255, 0.25)",
    accent: "text-sky-300",
    icon: Database,
  },
  {
    num: "02",
    title: "Architect",
    subtitle: "Conversational Groq Agent",
    desc: "Discuss rules naturally, auto-generate BaseStrategy Python, verify AST allowlist + isolated pytest smoke, and self-repair.",
    bento: "bento-lavender",
    glare: "rgba(167, 139, 250, 0.25)",
    accent: "text-violet-300",
    icon: Sparkles,
  },
  {
    num: "03",
    title: "Replay",
    subtitle: "Leveraged CFD SimBroker",
    desc: "Strict bar-(N+1) open fills with 1:10–1:500 leverage margin caps, spread-only $0.00 default commission, and daily lockouts.",
    bento: "bento-mint",
    glare: "rgba(52, 211, 153, 0.25)",
    accent: "text-emerald-300",
    icon: Play,
  },
  {
    num: "04",
    title: "Validate",
    subtitle: "Walk-Forward & Prop MC",
    desc: "Purged 12m/3m rolling OOS splits plus 2,000-path Prop Firm Monte Carlo pass-probability modeling with SHA-256 provenance.",
    bento: "bento-peach",
    glare: "rgba(251, 113, 133, 0.25)",
    accent: "text-rose-300",
    icon: ShieldCheck,
  },
];

/**
 * Scroll-Unfolding + Pointer-Gyroscope 3D Interactive Hero Terminal with Floating Z-Depth Satellites.
 */
function Hero3DStage({ reducedMotion }: { reducedMotion: boolean }) {
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Scroll-driven unfold: starts tilted back 22deg in 3D space -> straightens cleanly to 0deg
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start end", "center center"],
  });
  const smoothScroll = useSpring(scrollYProgress, { stiffness: 110, damping: 24 });
  const scrollRotX = useTransform(smoothScroll, [0, 1], [20, 0]);
  const scrollScale = useTransform(smoothScroll, [0, 1], [0.92, 1]);
  const satY1 = useTransform(smoothScroll, [0, 1], [36, -10]);
  const satY2 = useTransform(smoothScroll, [0, 1], [52, -16]);

  // Interactive pointer 3D gyroscope tilt
  const ptrX = useMotionValue(0);
  const ptrY = useMotionValue(0);
  const tiltX = useSpring(ptrX, { stiffness: 180, damping: 24 });
  const tiltY = useSpring(ptrY, { stiffness: 180, damping: 24 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    ptrY.set(nx * 11);
    ptrX.set(-ny * 8);
  };

  const handleMouseLeave = () => {
    ptrX.set(0);
    ptrY.set(0);
  };

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: "1600px" }}
      className="relative mx-auto w-full max-w-6xl overflow-x-clip pt-6 pb-8 lg:pt-24"
    >
      {/* Receding 3D Perspective Floor Grid directly underneath the floating terminal */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 -bottom-16 h-64 overflow-hidden opacity-75"
      >
        <div className="portal-horizon-grid h-full w-full" />
      </div>

      {/* Outer Scroll-Unfolding Plane */}
      <motion.div
        style={
          reducedMotion
            ? undefined
            : {
                rotateX: scrollRotX,
                scale: scrollScale,
                transformStyle: "preserve-3d",
              }
        }
      >
        {/* Inner Pointer-Gyroscope 3D Plane */}
        <motion.div
          style={
            reducedMotion
              ? undefined
              : {
                  rotateX: tiltX,
                  rotateY: tiltY,
                  transformStyle: "preserve-3d",
                }
          }
          className="relative mx-auto w-full"
        >
          {/* Floating Z-Depth Satellite 1: Top-Left Prop Firm Pass Odds (cleanly above terminal bezel) */}
          <motion.div
            style={
              reducedMotion
                ? undefined
                : {
                    y: satY1,
                    transform: "translateZ(72px)",
                  }
            }
            className="bento-lavender pointer-events-none absolute -top-24 left-3 z-30 hidden w-60 rounded-[22px] p-3.5 shadow-[0_24px_50px_-14px_rgba(0,0,0,0.85)] lg:block"
          >
            <div className="flex items-center justify-between font-mono text-[10px] text-violet-200/80 uppercase">
              <span>Prop Pass Odds</span>
              <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[9px] text-emerald-200">
                FTMO 2-Step
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-white tabular-nums">74.2%</span>
              <span className="font-mono text-[10px] text-emerald-300">2,000 MC paths</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-[74%] rounded-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-emerald-300" />
            </div>
          </motion.div>

          {/* Floating Z-Depth Satellite 2: Top-Right Groq Auto-Failover Badge (cleanly above terminal bezel) */}
          <motion.div
            style={
              reducedMotion
                ? undefined
                : {
                    y: satY2,
                    transform: "translateZ(88px)",
                  }
            }
            className="bento-sky pointer-events-none absolute -top-24 right-3 z-30 hidden w-64 rounded-[22px] p-3.5 shadow-[0_24px_50px_-14px_rgba(0,0,0,0.85)] lg:block"
          >
            <div className="flex items-center gap-2 font-mono text-[10px] text-sky-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span>GROQ 3-MODEL AGENT</span>
            </div>
            <div className="mt-1.5 font-mono text-xs font-semibold text-white">
              gpt-oss-120b &bull; AST PASSED
            </div>
            <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-zinc-300">
              <span className="rounded-md border border-emerald-300/30 bg-emerald-400/15 px-1.5 py-0.5 text-emerald-200">
                Pytest OK
              </span>
              <span className="text-zinc-400">Auto-backtest ON</span>
            </div>
          </motion.div>

          {/* Floating Z-Depth Satellite 3: Bottom-Right 2Y Massive Cache Badge (+65px Z-depth) */}
          <motion.div
            style={
              reducedMotion
                ? undefined
                : {
                    transform: "translateZ(65px)",
                  }
            }
            className="bento-mint pointer-events-none absolute right-5 -bottom-5 z-30 hidden rounded-[20px] px-4 py-2.5 shadow-[0_24px_50px_-14px_rgba(0,0,0,0.85)] md:block"
          >
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="font-semibold text-white">823,184 Live 5m Bars</span>
              <span className="text-emerald-200/80">5m &rarr; 15m &rarr; 1H &rarr; 4H &rarr; 1D</span>
            </div>
          </motion.div>

          {/* Main Liquid-Glass 3D Terminal Frame */}
          <div className="liquid-glass relative overflow-hidden rounded-[30px] border-white/15 p-5 shadow-[0_40px_100px_-24px_rgba(0,0,0,0.92)] sm:p-6">
            {/* Terminal Chrome Strip */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5 font-mono text-[11px]">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400/75" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-300/75" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/85" />
                <span className="ml-2 font-semibold text-white">XAUUSD &bull; 15M</span>
                <span className="rounded-full border border-emerald-300/35 bg-emerald-400/12 px-2 py-0.5 text-[10px] text-emerald-200">
                  MASSIVE LIVE 2Y
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px]">
                {["5m", "15m", "1H", "4H", "1D"].map((tf) => (
                  <span
                    key={tf}
                    className={`rounded-full px-2.5 py-0.5 ${
                      tf === "15m"
                        ? "bg-white font-semibold text-zinc-950"
                        : "bg-white/[0.05] text-zinc-400"
                    }`}
                  >
                    {tf}
                  </span>
                ))}
              </div>
            </div>

            {/* Inside 3D Terminal: Left KPI Column + Right Candlestick & Long Projector + Aurora Agent */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="grid grid-cols-2 gap-3 lg:col-span-4 lg:grid-cols-1">
                <div className="bento-lavender rounded-[22px] p-4">
                  <div className="text-[11px] font-medium text-violet-200/80">Simulated Equity</div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
                    $118,420.50
                  </div>
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-300/35 bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                    <ArrowUpRight className="h-3 w-3" />
                    +18.42% net
                  </div>
                </div>

                <div className="bento-mint rounded-[22px] p-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-emerald-200/80">
                    <span>OOS Sharpe &amp; PF</span>
                    <span className="font-mono text-[10px] text-emerald-300">1:100 CFD</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 font-mono">
                    <div>
                      <div className="text-[10px] text-zinc-400">SHARPE</div>
                      <div className="text-lg font-bold text-white">1.94</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-400">PROFIT F.</div>
                      <div className="text-lg font-bold text-emerald-300">1.68</div>
                    </div>
                  </div>
                </div>

                <div className="bento-peach col-span-2 rounded-[22px] p-3.5 lg:col-span-1">
                  <div className="flex items-center justify-between font-mono text-[10px] text-rose-200/80">
                    <span>MAX DRAWDOWN</span>
                    <span>DAILY LOCKOUT 4%</span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between font-mono">
                    <span className="text-lg font-bold text-rose-300">-4.18%</span>
                    <span className="text-[10px] text-zinc-400">Comm $0.00 • Spd 1.8 bps</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3.5 lg:col-span-8">
                {/* Candlestick + TradingView Long Position R:R 2.00 Projector Mock */}
                <div className="relative overflow-hidden rounded-[22px] border border-white/10 bg-black/45 p-4">
                  <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-zinc-300">
                      XAUUSD &bull; TradingView Replay &amp; Position Projector
                    </span>
                    <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      LONG R:R 2.15
                    </span>
                  </div>

                  <svg
                    viewBox="0 0 420 140"
                    className="h-44 w-full"
                    role="img"
                    aria-label="3D QuantBench candlestick and position projector preview"
                  >
                    {[28, 64, 100, 128].map((y) => (
                      <line
                        key={y}
                        x1="0"
                        y1={y}
                        x2="420"
                        y2={y}
                        stroke="rgba(255,255,255,0.05)"
                        strokeDasharray="3 3"
                      />
                    ))}

                    {/* TradingView Long Position Projector Overlay Box */}
                    <rect
                      x="220"
                      y="18"
                      width="178"
                      height="46"
                      rx="4"
                      fill="rgba(16, 185, 129, 0.2)"
                      stroke="rgba(52, 211, 153, 0.75)"
                    />
                    <rect
                      x="220"
                      y="64"
                      width="178"
                      height="24"
                      rx="4"
                      fill="rgba(244, 63, 94, 0.2)"
                      stroke="rgba(251, 113, 133, 0.75)"
                    />
                    <line
                      x1="220"
                      y1="64"
                      x2="398"
                      y2="64"
                      stroke="#FFFFFF"
                      strokeDasharray="4 3"
                      strokeWidth="1.2"
                    />
                    <text x="228" y="32" fill="#6EE7B7" fontSize="9" fontFamily="monospace">
                      TP +2.15R (+1.84%)
                    </text>
                    <text x="228" y="80" fill="#FDA4AF" fontSize="9" fontFamily="monospace">
                      SL -1.00R (-0.85%)
                    </text>

                    {/* Smooth Equity Trend Line */}
                    <polyline
                      fill="none"
                      stroke="#A78BFA"
                      strokeWidth="2"
                      points="18,112 46,104 74,98 102,88 130,92 158,76 186,69 214,66 242,56 270,48 298,52 326,38 354,30 382,22"
                    />

                    {/* Candlesticks */}
                    {SAMPLE_CANDLES.map((c, idx) => {
                      const x = 18 + idx * 28;
                      const scaleY = (v: number) => 136 - v;
                      const top = Math.min(scaleY(c.o), scaleY(c.c));
                      const bodyH = Math.max(4, Math.abs(scaleY(c.o) - scaleY(c.c)));
                      const color = c.up ? "#34D399" : "#FB7185";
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
                            x={x - 5}
                            y={top}
                            width="10"
                            height={bodyH}
                            rx="2"
                            fill={color}
                            fillOpacity="0.9"
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Live Rotating Aurora Strategy Agent Bar */}
                <div className="aurora-command-shell">
                  <div className="aurora-command-inner flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] text-violet-300">
                        <Sparkles className="h-3 w-3" />
                        <span>QuantBench Agent &bull; Auto-Repair &amp; Auto-Backtest</span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-zinc-200">
                        &ldquo;Build a London ORB on XAUUSD 15m with 1.5x ATR stop, 2R target, and
                        backtest 2 years…&rdquo;
                      </div>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 via-orange-500 to-rose-500 text-white shadow-[0_0_20px_rgba(249,115,22,0.5)]">
                      <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}

export default function LandingPage() {
  const reducedMotion = Boolean(useReducedMotion());
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthOffline, setHealthOffline] = useState(false);

  const { scrollYProgress } = useScroll();
  const topProgress = useSpring(scrollYProgress, { stiffness: 140, damping: 28 });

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
          initial: { opacity: 0, y: 20 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="relative min-h-screen overflow-x-clip text-zinc-100">
      <LiquidBackdrop intensity="hero" />

      {/* Continuous Scroll Presentation Progress Rail */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: topProgress, transformOrigin: "left" }}
        className="fixed top-0 right-0 left-0 z-50 h-[2.5px] bg-gradient-to-r from-orange-400 via-violet-400 to-sky-400"
      />

      {/* Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#121212]/70 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-300/35 bg-violet-500/20 text-violet-200 shadow-[0_0_20px_rgba(139,92,246,0.3)]">
              <AnimatedTrendingUp size={16} />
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

          <div className="flex items-center gap-2.5">
            <Link
              href="/auth"
              className="rounded-full border border-white/12 bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-violet-300/40 hover:bg-white/[0.08] hover:text-white sm:text-sm"
            >
              Sign In
            </Link>
            <Link
              href="/workbench"
              className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-500 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.42)] transition-all hover:brightness-110 sm:text-sm"
            >
              <span>Launch Workbench</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Floating Right-Edge 5-Act Keynote Chapter Rail (Desktop XL) */}
      <aside
        aria-label="Presentation chapters"
        className="fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 flex-col gap-2 rounded-full border border-white/10 bg-black/45 p-2 backdrop-blur-xl xl:flex"
      >
        {PRESENTATION_ACTS.map((act) => (
          <a
            key={act.id}
            href={`#${act.id}`}
            title={`${act.num} — ${act.label}`}
            className="group flex items-center justify-center rounded-full px-2 py-1 font-mono text-[10px] text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            {act.num}
          </a>
        ))}
      </aside>

      <main className="relative z-10">
        {/* ================= ACT 01: 3D SPATIAL HERO STAGE ================= */}
        <section
          id="act-stage"
          className="mx-auto max-w-7xl px-4 pt-14 pb-20 sm:px-6 sm:pt-20 lg:px-8"
        >
          <div className="mx-auto max-w-4xl text-center">
            <motion.div
              {...fadeUp(0)}
              className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-[11px] text-violet-200"
            >
              <AnimatedSparkles size={13} className="text-violet-300" />
              <span>ACT 01 &bull; LOCAL-FIRST 3D QUANT WORKBENCH</span>
            </motion.div>

            <motion.h1
              {...fadeUp(0.06)}
              className="mt-6 text-4xl font-semibold tracking-tight text-white sm:text-6xl lg:text-[66px] lg:leading-[1.04]"
            >
              Design. Replay.{" "}
              <span className="bg-gradient-to-r from-violet-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">
                Prove Your Edge
              </span>{" "}
              in 3D Speed.
            </motion.h1>

            <motion.p
              {...fadeUp(0.12)}
              className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-300/85 sm:text-lg"
            >
              A local-first CFD testing studio powered by 2 years of live Massive 5m–1D Parquet
              data, a conversational Groq 3-model AI strategy architect, TradingView drawing &amp;
              position projectors, and 2,000-path Prop Firm Monte Carlo simulation.
            </motion.p>

            <motion.div
              {...fadeUp(0.18)}
              className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
            >
              <Link
                href="/workbench"
                className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-500 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_0_34px_rgba(139,92,246,0.5)] transition hover:scale-[1.02] hover:brightness-110"
              >
                <span>Launch Workbench</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/workbench?studio=ai"
                className="liquid-pill inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-semibold text-white transition hover:border-violet-300/45 hover:bg-white/[0.1]"
              >
                <AnimatedBot size={16} className="text-violet-300" />
                <span>Draft Strategy</span>
              </Link>
            </motion.div>

            <motion.div
              {...fadeUp(0.24)}
              className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-xs text-zinc-400"
            >
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                Zero-Lookahead Bar Replay
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-violet-300" />
                1:10–1:500 CFD Leverage
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-300" />
                Interactive Drawing &amp; R:R Projectors
              </span>
            </motion.div>
          </div>

          <div className="mt-14">
            <Hero3DStage reducedMotion={reducedMotion} />
          </div>
        </section>

        {/* ================= ACT 02: 3D KEYNOTE ENGINE DECK ================= */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8"
        >
          <div className="mb-14 text-center">
            <p className="font-mono text-xs font-semibold tracking-widest text-violet-300 uppercase">
              Act 02 &bull; Core Quant Stack
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
              Four institutional engines in one local app.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-zinc-400 sm:text-base">
              Hover any glass monolith to tilt it in 3D space—each subsystem runs deterministically
              against your local DuckDB &amp; Parquet warehouse.
            </p>
          </div>

          <Scroll3DStage startRotateX={18} startScale={0.94} startY={50}>
            <div className="grid gap-5 md:grid-cols-6">
              {/* Monolith 1: Conversational Groq AI Agent */}
              <Tilt3DCard
                wrapperClassName="md:col-span-3"
                className="bento-sky h-full rounded-[28px] p-7"
                glareColor="rgba(59, 158, 255, 0.25)"
              >
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-300/35 bg-sky-400/20 text-sky-200">
                    <AnimatedBot size={22} />
                  </div>
                  <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-3 py-1 font-mono text-[10px] text-sky-200">
                    Auto-Repair &amp; 429 Failover
                  </span>
                </div>
                <h3 className="text-xl font-semibold text-white">
                  Conversational Groq 3-Model Agent
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300/85">
                  Talk through your setup like a quant partner across{" "}
                  <code className="text-sky-200">gpt-oss-120b</code>,{" "}
                  <code className="text-sky-200">qwen3.8-27b</code>, and{" "}
                  <code className="text-sky-200">gpt-oss-20b</code>. When you approve the rules, it
                  generates Python, passes AST + pytest smoke checks, and auto-backtests 2 years.
                </p>
                <div className="mt-5 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Safety Gate</div>
                    <div className="mt-1 font-semibold text-emerald-300">AST Allowlist</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Verification</div>
                    <div className="mt-1 font-semibold text-sky-200">Pytest Smoke</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Reliability</div>
                    <div className="mt-1 font-semibold text-violet-200">Self-Repair</div>
                  </div>
                </div>
              </Tilt3DCard>

              {/* Monolith 2: Prop Firm Challenge Predictor */}
              <Tilt3DCard
                wrapperClassName="md:col-span-3"
                className="bento-lavender h-full rounded-[28px] p-7"
                glareColor="rgba(167, 139, 250, 0.28)"
              >
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-300/35 bg-violet-400/20 text-violet-200">
                    <AnimatedAward size={22} />
                  </div>
                  <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1 font-mono text-[10px] text-violet-200">
                    2,000-Path Monte Carlo
                  </span>
                </div>
                <h3 className="text-xl font-semibold text-white">Prop Firm Pass-Odds Predictor</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300/85">
                  Load FTMO 2-Step, 1-Step Trailing, $50k Eval, or custom daily &amp; overall loss
                  caps. Bootstraps 2,000 simulated evaluation paths from your empirical trade
                  returns to quantify pass probability and optimal risk-per-trade sizing.
                </p>
                <div className="mt-5 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Floor Logic</div>
                    <div className="mt-1 font-semibold text-violet-200">Static &amp; Trail</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Risk Sweep</div>
                    <div className="mt-1 font-semibold text-emerald-300">0.5% – 2.0%</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[9px] text-zinc-400 uppercase">Breach Split</div>
                    <div className="mt-1 font-semibold text-rose-300">Daily vs Total</div>
                  </div>
                </div>
              </Tilt3DCard>

              {/* Monolith 3: Leveraged CFD SimBroker */}
              <Tilt3DCard
                wrapperClassName="md:col-span-3"
                className="bento-mint h-full rounded-[28px] p-7"
                glareColor="rgba(52, 211, 153, 0.25)"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-300/35 bg-emerald-400/20 text-emerald-200">
                    <AnimatedCpu size={22} />
                  </div>
                  <span className="font-mono text-[11px] text-emerald-300">1:10 → 1:500 CFD</span>
                </div>
                <h3 className="text-xl font-semibold text-white">Realistic CFD SimBroker</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300/85">
                  Configurable leverage margin caps, spread-only{" "}
                  <span className="font-mono text-emerald-200">$0.00</span> or low flat commissions,
                  slippage, exit-time JPY/CHF conversion, max daily trades, and automatic drawdown
                  lockouts.
                </p>
              </Tilt3DCard>

              {/* Monolith 4: Purged Walk-Forward Validation */}
              <Tilt3DCard
                wrapperClassName="md:col-span-3"
                className="bento-peach h-full rounded-[28px] p-7"
                glareColor="rgba(251, 113, 133, 0.25)"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-300/35 bg-rose-400/20 text-rose-200">
                    <AnimatedGitBranch size={22} />
                  </div>
                  <span className="font-mono text-[11px] text-rose-200">4 Rolling OOS Folds</span>
                </div>
                <h3 className="text-xl font-semibold text-white">Purged Walk-Forward Engine</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300/85">
                  12-month train / 3-month test rolling folds across your 2-year cache with trade
                  purging, embargo windows, and reproducible git-SHA + SHA-256 dataset artifacts.
                </p>
              </Tilt3DCard>
            </div>
          </Scroll3DStage>
        </section>

        {/* ================= ACT 03: 3D CFD UNIVERSE MONOLITH MATRIX ================= */}
        <section
          id="execution"
          className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8"
        >
          <div className="mb-14 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-widest text-emerald-300 uppercase">
                Act 03 &bull; 2-Year Live Parquet Matrix
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                Six instruments, cached locally from 5m to 1D.
              </h2>
            </div>
            <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs text-zinc-200">
              <AnimatedGlobe size={15} className="text-emerald-300" />
              <span>Jan 2025 – Dec 2026 &bull; 823,184 5m bars</span>
            </div>
          </div>

          <Scroll3DStage startRotateX={22} startScale={0.93} startY={56}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {UNIVERSE_MONOLITHS.map((m) => (
                <Tilt3DCard
                  key={m.sym}
                  maxTilt={11}
                  glareColor={m.glare}
                  className={`${m.bento} rounded-[26px] p-5`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-lg font-bold tracking-tight text-white">
                        {m.sym}
                      </div>
                      <div className="text-xs text-zinc-300/80">{m.name}</div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${m.badgeCls}`}
                    >
                      {m.feed}
                    </span>
                  </div>

                  {/* Mini Sparkline Trajectory */}
                  <div className="my-4 rounded-2xl border border-white/8 bg-black/35 px-3 py-2">
                    <svg viewBox="0 0 134 42" className="h-11 w-full" aria-hidden="true">
                      <path
                        d={m.path}
                        fill="none"
                        stroke={m.stroke}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                    <div>
                      <div className="text-[9px] text-zinc-400 uppercase">5m Bars</div>
                      <div className="mt-0.5 font-semibold text-white tabular-nums">{m.bars5m}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-zinc-400 uppercase">Spread</div>
                      <div className="mt-0.5 font-semibold text-zinc-200">{m.spread}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-zinc-400 uppercase">Leverage</div>
                      <div className="mt-0.5 font-semibold text-violet-200">{m.leverage}</div>
                    </div>
                  </div>
                </Tilt3DCard>
              ))}
            </div>
          </Scroll3DStage>
        </section>

        {/* ================= ACT 04: 3D DEPTH EXECUTION PIPELINE ================= */}
        <section
          id="architecture"
          className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8"
        >
          <div className="mb-14 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-widest text-sky-300 uppercase">
                Act 04 &bull; End-to-End Architecture
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                One engine across Web, CLI &amp; MCP.
              </h2>
            </div>
            <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs text-zinc-300">
              <AnimatedLayers size={15} className="text-violet-300" />
              <span>ingest_data &bull; run_backtest &bull; run_walk_forward &bull; list_runs</span>
            </div>
          </div>

          <Scroll3DStage startRotateX={16} startScale={0.95} startY={44}>
            <div className="relative grid gap-4 md:grid-cols-4">
              {/* Connecting Neon Data Rail across all 4 depth slabs */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-11 right-8 left-8 hidden h-px bg-gradient-to-r from-sky-400/50 via-violet-400/60 to-rose-400/50 md:block"
              />

              {PIPELINE_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <Tilt3DCard
                    key={item.num}
                    maxTilt={10}
                    glareColor={item.glare}
                    className={`${item.bento} relative rounded-[26px] p-5`}
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-black/35">
                        <Icon className={`h-5 w-5 ${item.accent}`} />
                      </span>
                      <span className="font-mono text-xs font-bold text-white/45">{item.num}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                    <div className={`mt-0.5 font-mono text-[11px] ${item.accent}`}>
                      {item.subtitle}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-300/80">{item.desc}</p>
                  </Tilt3DCard>
                );
              })}
            </div>
          </Scroll3DStage>
        </section>

        {/* ================= ACT 05: 3D HORIZON PORTAL FINALE ================= */}
        <section
          id="act-portal"
          className="relative mx-auto max-w-6xl px-4 pt-12 pb-24 sm:px-6 lg:px-8"
        >
          <Scroll3DStage startRotateX={20} startScale={0.92} startY={54}>
            <div className="aurora-command-shell">
              <div className="aurora-command-inner relative overflow-hidden px-6 py-14 text-center sm:px-12 sm:py-16">
                {/* Receding 3D Perspective Grid behind the finale CTA */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-44 overflow-hidden opacity-60"
                >
                  <div className="portal-horizon-grid h-full w-full" />
                </div>

                <div className="relative z-10 mx-auto max-w-2xl">
                  <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1 font-mono text-[11px] text-violet-200">
                    <AnimatedSparkles size={13} className="text-violet-300" />
                    <span>ACT 05 &bull; READY FOR LIVE REPLAY</span>
                  </div>
                  <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                    Step into your local quant desk.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-300/85 sm:text-base">
                    Zero broker lock-in. Zero cloud latency. Converse with the Strategy Agent, draw
                    Long/Short projectors on 2 years of live Massive bars, and stress-test Prop Firm
                    pass odds in seconds.
                  </p>
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                    <Link
                      href="/workbench"
                      className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-zinc-950 shadow-[0_0_32px_rgba(255,255,255,0.28)] transition hover:scale-[1.02] hover:bg-violet-100"
                    >
                      <span>Launch Workbench</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <Link
                      href="/workbench?studio=ai"
                      className="liquid-pill inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-semibold text-white transition hover:border-violet-300/50 hover:bg-white/[0.1]"
                    >
                      <AnimatedBot size={16} className="text-violet-300" />
                      <span>Open Strategy Agent</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </Scroll3DStage>
        </section>
      </main>

      {/* Minimal Status Footer */}
      <footer className="relative z-10 border-t border-white/8 bg-[#121212]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <AnimatedLayers size={14} className="text-violet-300" />
            <span>QuantBench &bull; Local-First CFD Research &amp; Backtesting</span>
          </div>

          <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-[11px] text-zinc-200">
            <span
              className={`h-2 w-2 rounded-full ${
                healthOffline
                  ? "bg-amber-400"
                  : health?.groq_configured
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : "bg-sky-400"
              }`}
            />
            <span>
              {healthOffline
                ? "Local Engine Offline"
                : health?.groq_configured
                ? "Local Engine Ready • Groq API Ready"
                : "Local Engine Ready • Add GROQ_API_KEY"}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
