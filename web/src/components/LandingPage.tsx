"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Layers, Moon, Sun } from "lucide-react";
import LiveMarketFieldCanvas from "./landing/LiveMarketFieldCanvas";
import CobaltCursorOverlay from "./landing/CobaltCursorOverlay";
import HeroReplayChart from "./landing/HeroReplayChart";
import { MonteCarloPathsCanvas, WalkForwardScrollStrip } from "./landing/TrustVisuals";

const THEME_STORAGE_KEY = "quantbench_landing_theme";
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const THREE_STEPS = [
  {
    title: "Describe the rules in plain English",
    body: "Write out your entry setup, session window, stop-loss placement, and reward target the way you trade it. QuantBench converts the rules into structured Python code and checks it before anything runs.",
  },
  {
    title: "Backtest with spread and slippage included",
    body: "Replay historical candles bar by bar with next-bar execution, configurable spread in basis points, slippage, optional commission per lot, leverage limits, and daily drawdown lockouts.",
  },
  {
    title: "Stress-test before paying a challenge fee",
    body: "Split your history into purged train and unseen test windows, then resample the trade sequence against challenge drawdown rules to see how often a bad streak breaks the account.",
  },
];

const TRUST_POINTS = [
  {
    title: "Next-bar fills, no bar-close cheating",
    body: "Signals evaluated on bar close fill on the next bar open with spread and slippage applied. Stop-loss and take-profit exits are checked against intrabar highs and lows.",
  },
  {
    title: "Explicit trading costs on every fill",
    body: "Default CFD modeling deducts spread and slippage on every round trip, with optional flat commission per lot or basis-point fee and overnight swap toggles per symbol.",
  },
  {
    title: "Clear about what backtests cannot prove",
    body: "Historical candles cannot capture real-time liquidity gaps, news slippage spikes, or broker-specific spread widening. Simulated pass odds are resampled from past trades, not predictions of future results.",
  },
];

const MARKETS = [
  {
    symbol: "XAUUSD",
    name: "Gold vs US Dollar",
    feed: "Cached historical spot-gold bars (5m to 1D)",
    costNote: "1.8 bps default spread · configurable",
  },
  {
    symbol: "GBPJPY",
    name: "British Pound vs Japanese Yen",
    feed: "Cached historical FX bars (5m to 1D)",
    costNote: "2.2 bps default spread · configurable",
  },
  {
    symbol: "USDCHF",
    name: "US Dollar vs Swiss Franc",
    feed: "Cached historical FX bars (5m to 1D)",
    costNote: "1.4 bps default spread · configurable",
  },
  {
    symbol: "NQ",
    name: "Nasdaq-100 Index",
    feed: "Uses QQQ proxy data · cached historical bars",
    costNote: "Proxy ETF pricing, not direct CME futures",
  },
  {
    symbol: "S&P",
    name: "S&P 500 Index",
    feed: "Uses SPY proxy data · cached historical bars",
    costNote: "Proxy ETF pricing, not direct CME futures",
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin vs US Dollar",
    feed: "Cached historical 24/7 crypto bars (5m to 1D)",
    costNote: "4.5 bps default spread · configurable",
  },
];

const ARCHITECTURE_ITEMS = [
  {
    label: "Model routing & 429 failover",
    detail:
      "Routes strategy drafting across three Groq free-tier models in order: openai/gpt-oss-120b, qwen/qwen3.8-27b, and openai/gpt-oss-20b. Short per-minute rate limits retry once; daily caps fail over automatically to the next model.",
  },
  {
    label: "AST safety checks & smoke tests",
    detail:
      "Every generated strategy module is parsed with Python AST validation to block subprocess calls, network requests, and arbitrary file writes, then runs an automated smoke test before registration.",
  },
  {
    label: "Storage & reproducible runs",
    detail:
      "Cached historical candles live in partitioned Parquet files queried through DuckDB. Each run stores metadata, data hash, equity curve, trade ledger, and summary metrics together.",
  },
  {
    label: "CLI and MCP tool surface",
    detail:
      "Run the same engine from the terminal (qw) or connect an agent client via MCP tools: ingest_data, run_backtest, run_walk_forward, and list_runs.",
  },
];

const FAQS = [
  {
    q: "How much does QuantBench cost?",
    a: "Opening the sample demo run requires no account, no payment, and no API key. To draft custom strategies with the AI builder inside the full workbench, you bring your own free-tier Groq key.",
  },
  {
    q: "Where do my strategy prompts go?",
    a: "When you use the AI strategy builder in the workbench, your prompt and active backtest context are sent to Groq's API using the key you provide. The public sample demo does not send prompts anywhere.",
  },
  {
    q: "What market data is used?",
    a: "The interactive replay on this page and the sample workbench demo use deterministic synthetic candles and trades so anyone can test safely. Full backtests use cached historical bars up to 2 years back, with QQQ proxy data for NQ and SPY proxy data for S&P.",
  },
  {
    q: "Is this financial advice or affiliated with FTMO?",
    a: "No. QuantBench is a testing tool, not financial advice, and has no affiliation with FTMO or any proprietary trading firm. Example challenge rules and Monte Carlo pass odds are simulations from past or synthetic trades, not predictions.",
  },
];

export default function LandingPage() {
  const prefersReducedMotion = useReducedMotion();
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const revealInitial = prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 };
  const revealAnimate = { opacity: 1, y: 0 };

  return (
    <div
      data-theme={theme}
      className="landing-root relative min-h-screen overflow-x-clip"
    >
      {/* Decorative full-page live market field canvas behind content (enlarged candles) */}
      <LiveMarketFieldCanvas theme={theme} />

      {/* Cobalt trailing ring, click ripples, and empty-space markers */}
      <CobaltCursorOverlay theme={theme} />

      {/* 1. Floating Pill Liquid-Glass Navbar */}
      <header className="sticky top-0 z-30 px-3 pt-3.5 sm:px-6">
        <div className="landing-glass-nav mx-auto flex h-[54px] max-w-[980px] items-center justify-between gap-2 rounded-full px-3 sm:gap-3 sm:px-5">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-[var(--l-ink)]"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--l-accent)] text-white"
              aria-hidden="true"
            >
              <Layers className="h-3.5 w-3.5" />
            </span>
            <span className="font-archivo text-[16px] font-extrabold tracking-tight sm:text-[17px]">
              QuantBench
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-[14px] font-medium text-[var(--l-ink-70)] lg:flex"
          >
            <a href="#how-it-works" className="transition-colors hover:text-[var(--l-ink)]">
              How it works
            </a>
            <a href="#trust" className="transition-colors hover:text-[var(--l-ink)]">
              Why trust it
            </a>
            <a href="#markets" className="transition-colors hover:text-[var(--l-ink)]">
              Markets
            </a>
            <a href="#architecture" className="transition-colors hover:text-[var(--l-ink)]">
              Architecture
            </a>
            <a href="#faq" className="transition-colors hover:text-[var(--l-ink)]">
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              data-testid="theme-toggle"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--l-glass-border)] text-[var(--l-ink-80)] transition-colors hover:border-[var(--l-glass-border-hover)] hover:text-[var(--l-ink)]"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <Link
              href="/auth"
              className="shrink-0 whitespace-nowrap px-1 text-[14px] font-medium text-[var(--l-ink-80)] transition-colors hover:text-[var(--l-ink)]"
            >
              Log in
            </Link>

            <Link
              href="/workbench?demo=1"
              className="landing-nav-pill-cta inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold sm:px-4"
            >
              <span className="hidden sm:inline">Start free</span>
              <span className="sm:hidden">Sample</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1160px] px-5 sm:px-8">
        {/* 2 & 3. Centered Editorial Hero + Centerpiece Replay Chart (fully visible at 1440x900) */}
        <section className="pt-6 pb-14 sm:pt-7 sm:pb-16">
          <motion.div
            initial={revealInitial}
            animate={revealAnimate}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil mx-auto max-w-[820px] rounded-2xl px-3 py-2 text-center"
          >
            <h1 className="font-archivo text-[34px] leading-[1.06] font-extrabold tracking-[-0.03em] text-[var(--l-ink)] sm:text-[48px] lg:text-[54px]">
              Test your strategy before
              <br className="hidden sm:inline" /> you risk the challenge fee.
            </h1>
            <p className="mx-auto mt-3.5 max-w-[600px] text-[15px] leading-[1.55] text-[var(--l-ink-70)] sm:text-[17px]">
              Describe it in plain English, backtest it with costs, check it on unseen data, and see whether it breaks drawdown limits.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-5">
              <Link
                href="/workbench?demo=1"
                className="landing-hero-pill-cta group inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-[15px] font-semibold"
              >
                <span>Try a sample backtest</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
              <a
                href="#how-it-works"
                className="text-[15px] font-medium text-[var(--l-ink-80)] transition-colors hover:text-[var(--l-ink)]"
              >
                How the testing works
              </a>
            </div>
          </motion.div>

          {/* Centerpiece Replay Chart */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            animate={revealAnimate}
            transition={{ duration: 0.5, delay: 0.1, ease: EASE_OUT }}
            className="mt-6"
          >
            <HeroReplayChart theme={theme} />
          </motion.div>
        </section>

        {/* 4. Three Steps */}
        <section
          id="how-it-works"
          className="scroll-mt-20 border-t border-[var(--l-rule)] py-14 sm:py-16"
        >
          <motion.div
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil max-w-[640px] rounded-lg"
          >
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[var(--l-ink)] sm:text-[32px]">
              Three steps from idea to drawdown check
            </h2>
            <p className="mt-2.5 text-[15px] text-[var(--l-ink-80)]">
              Keep every rule explicit so you know whether the strategy failed because of the edge, the costs, or the position sizing.
            </p>
          </motion.div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {THREE_STEPS.map((step, index) => (
              <motion.div
                key={step.title}
                data-no-marker="true"
                initial={revealInitial}
                whileInView={revealAnimate}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: index * 0.08, ease: EASE_OUT }}
                className="landing-glass landing-card-hover group rounded-xl p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="font-plex-mono text-[14px] font-semibold tabular-nums text-[var(--l-accent)]">
                    Step {index + 1}
                  </span>
                  <span className="h-[2px] w-6 rounded-full bg-[var(--l-accent)]/35 transition-all duration-300 group-hover:w-12 group-hover:bg-[var(--l-accent)]" />
                </div>
                <h3 className="font-archivo mt-3 text-[19px] leading-[1.25] font-bold text-[var(--l-ink)]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-[15px] leading-[1.58] text-[var(--l-ink-80)]">
                  {step.body}
                </p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* 5. Why Trust It (Next-bar fills, costs, limitations + Walk-Forward + Monte Carlo) */}
        <section
          id="trust"
          className="scroll-mt-20 border-t border-[var(--l-rule)] py-14 sm:py-16"
        >
          <motion.div
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil max-w-[680px] rounded-lg"
          >
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[var(--l-ink)] sm:text-[32px]">
              Why you can inspect every fill and every limitation
            </h2>
            <p className="mt-2.5 text-[15px] text-[var(--l-ink-80)]">
              A backtest only helps if it tries to break your strategy before the market does.
            </p>
          </motion.div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {TRUST_POINTS.map((point, index) => (
              <motion.div
                key={point.title}
                data-no-marker="true"
                initial={revealInitial}
                whileInView={revealAnimate}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: index * 0.08, ease: EASE_OUT }}
                className="landing-glass-soft landing-card-hover rounded-xl p-5"
              >
                <h3 className="font-archivo text-[17px] leading-[1.25] font-bold text-[var(--l-ink)]">
                  {point.title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.58] text-[var(--l-ink-80)]">
                  {point.body}
                </p>
              </motion.div>
            ))}
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <motion.div
              initial={revealInitial}
              whileInView={revealAnimate}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.48, ease: EASE_OUT }}
            >
              <WalkForwardScrollStrip theme={theme} />
            </motion.div>
            <motion.div
              initial={revealInitial}
              whileInView={revealAnimate}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.48, delay: 0.1, ease: EASE_OUT }}
            >
              <MonteCarloPathsCanvas theme={theme} />
            </motion.div>
          </div>
        </section>

        {/* 6. Markets (Six symbols; explicit QQQ/SPY proxy labels; never call cached history "live") */}
        <section
          id="markets"
          className="scroll-mt-20 border-t border-[var(--l-rule)] py-14 sm:py-16"
        >
          <motion.div
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil max-w-[680px] rounded-lg"
          >
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[var(--l-ink)] sm:text-[32px]">
              Six cached historical markets
            </h2>
            <p className="mt-2.5 text-[15px] text-[var(--l-ink-80)]">
              Normalized UTC candles from 5-minute to daily bars stored in cached historical files. Index symbols use liquid ETF proxies rather than direct futures feeds.
            </p>
          </motion.div>

          <motion.div
            data-no-marker="true"
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.48, ease: EASE_OUT }}
            className="landing-glass mt-7 overflow-hidden rounded-xl"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--l-rule)] text-[13px] font-semibold text-[var(--l-ink-70)]">
                    <th className="px-5 py-3.5">Symbol</th>
                    <th className="px-5 py-3.5">Instrument</th>
                    <th className="px-5 py-3.5">Historical data source</th>
                    <th className="px-5 py-3.5">Cost &amp; feed note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--l-rule-soft)] text-[14px]">
                  {MARKETS.map((m) => (
                    <tr
                      key={m.symbol}
                      className="group transition-colors duration-200 hover:bg-[var(--l-row-hover)]"
                    >
                      <td className="font-plex-mono px-5 py-3.5 font-semibold text-[var(--l-ink)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--l-accent)]">
                        {m.symbol}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-[var(--l-ink)]">{m.name}</td>
                      <td className="px-5 py-3.5 text-[var(--l-ink-80)]">{m.feed}</td>
                      <td className="px-5 py-3.5 text-[var(--l-ink-70)]">{m.costNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        </section>

        {/* 7. Architecture (Model names, AST checks, failover, CLI, MCP) */}
        <section
          id="architecture"
          className="scroll-mt-20 border-t border-[var(--l-rule)] py-14 sm:py-16"
        >
          <motion.div
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil max-w-[680px] rounded-lg"
          >
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[var(--l-ink)] sm:text-[32px]">
              Under the hood
            </h2>
            <p className="mt-2.5 text-[15px] text-[var(--l-ink-80)]">
              The same deterministic Python backtest engine powers the web workbench, the command-line runner, and MCP tool calls.
            </p>
          </motion.div>

          <motion.div
            data-no-marker="true"
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.48, ease: EASE_OUT }}
            className="landing-glass mt-7 divide-y divide-[var(--l-rule-soft)] overflow-hidden rounded-xl"
          >
            {ARCHITECTURE_ITEMS.map((item) => (
              <div
                key={item.label}
                className="group relative grid gap-2 px-5 py-5 transition-colors duration-200 hover:bg-[var(--l-row-hover)] sm:grid-cols-[240px_1fr] sm:gap-6 sm:px-6"
              >
                <span className="absolute top-0 bottom-0 left-0 w-[3px] origin-center scale-y-0 bg-[var(--l-accent)] transition-transform duration-200 group-hover:scale-y-100" />
                <div className="font-archivo text-[15px] font-bold text-[var(--l-ink)] transition-colors duration-200 group-hover:text-[var(--l-accent)]">
                  {item.label}
                </div>
                <p className="text-[14px] leading-[1.6] text-[var(--l-ink-80)]">{item.detail}</p>
              </div>
            ))}
          </motion.div>
        </section>

        {/* 8. FAQ and Final CTA */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-[var(--l-rule)] py-14 sm:py-16"
        >
          <motion.div
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="landing-reading-veil max-w-[640px] rounded-lg"
          >
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[var(--l-ink)] sm:text-[32px]">
              Questions before you test
            </h2>
          </motion.div>

          <div className="mt-7 grid gap-4 md:grid-cols-2">
            {FAQS.map((item, index) => (
              <motion.div
                key={item.q}
                data-no-marker="true"
                initial={revealInitial}
                whileInView={revealAnimate}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.42, delay: index * 0.06, ease: EASE_OUT }}
                className="landing-glass landing-card-hover rounded-xl px-5 py-5 sm:px-6"
              >
                <h3 className="font-archivo text-[16px] font-bold text-[var(--l-ink)]">
                  {item.q}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[var(--l-ink-80)]">
                  {item.a}
                </p>
              </motion.div>
            ))}
          </div>

          {/* Final CTA block */}
          <motion.div
            data-no-marker="true"
            initial={revealInitial}
            whileInView={revealAnimate}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.48, ease: EASE_OUT }}
            className="landing-glass landing-card-hover mt-10 flex flex-col items-start justify-between gap-5 rounded-xl px-6 py-7 sm:flex-row sm:items-center sm:px-8"
          >
            <div className="max-w-[560px]">
              <h2 className="font-archivo text-[22px] leading-[1.2] font-bold text-[var(--l-ink)] sm:text-[26px]">
                Open a saved synthetic backtest in one click.
              </h2>
              <p className="mt-1.5 text-[15px] text-[var(--l-ink-80)]">
                No sign-in and no API key required for the sample workbench run.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/auth"
                className="landing-btn-secondary inline-flex shrink-0 items-center rounded-lg px-4 py-3 text-[15px] font-medium"
              >
                Sign in
              </Link>
              <Link
                href="/workbench?demo=1"
                className="landing-btn-primary group inline-flex shrink-0 items-center gap-2 rounded-lg px-5 py-3 text-[15px] font-semibold"
              >
                <span>Try a sample backtest</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </motion.div>
        </section>
      </main>

      <footer
        className="relative z-10 border-t border-[var(--l-rule)] backdrop-blur-md"
        style={{ backgroundColor: "var(--l-footer-bg)" }}
      >
        <div className="mx-auto flex max-w-[1160px] flex-col justify-between gap-3 px-5 py-6 text-[13px] text-[var(--l-ink-70)] sm:flex-row sm:items-center sm:px-8">
          <div>
            QuantBench · Strategy testing tool only, not financial advice. No affiliation with FTMO.
          </div>
          <div className="flex items-center gap-5">
            <Link href="/auth" className="hover:text-[var(--l-ink)]">
              Sign in
            </Link>
            <Link href="/workbench?demo=1" className="text-[var(--l-accent)] hover:underline">
              Sample backtest
            </Link>
            <a href="#markets" className="hover:text-[var(--l-ink)]">
              Data disclosures
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
