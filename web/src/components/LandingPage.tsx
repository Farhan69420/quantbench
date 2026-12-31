"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import LiveMarketFieldCanvas from "./landing/LiveMarketFieldCanvas";
import CobaltCursorOverlay from "./landing/CobaltCursorOverlay";
import HeroReplayChart from "./landing/HeroReplayChart";
import { MonteCarloPathsCanvas, WalkForwardScrollStrip } from "./landing/TrustVisuals";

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
  return (
    <div className="landing-root relative min-h-screen overflow-x-clip">
      {/* Decorative full-page live market field canvas behind content */}
      <LiveMarketFieldCanvas />

      {/* Cobalt trailing ring, click ripples, and empty-space markers */}
      <CobaltCursorOverlay />

      {/* 1. Sticky Liquid-Glass Navbar (logo, section links, one solid cobalt button, no Sign In) */}
      <header className="landing-glass-nav sticky top-0 z-30">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            className="font-archivo text-[18px] font-extrabold tracking-tight text-[#14213D]"
          >
            QuantBench
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-[14px] font-medium text-[#14213D]/78 md:flex"
          >
            <a href="#how-it-works" className="transition-colors hover:text-[#2447D8]">
              How it works
            </a>
            <a href="#trust" className="transition-colors hover:text-[#2447D8]">
              Why trust it
            </a>
            <a href="#markets" className="transition-colors hover:text-[#2447D8]">
              Markets
            </a>
            <a href="#architecture" className="transition-colors hover:text-[#2447D8]">
              Architecture
            </a>
            <a href="#faq" className="transition-colors hover:text-[#2447D8]">
              FAQ
            </a>
          </nav>

          <Link
            href="/workbench?demo=1"
            className="landing-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[14px] font-semibold"
          >
            <span>Try a sample backtest</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1160px] px-5 sm:px-8">
        {/* 2 & 3. Hero + Centerpiece Replay Chart (fully visible at 1440x900) */}
        <section className="pt-6 pb-14 sm:pt-7 sm:pb-16">
          <div className="landing-reading-veil max-w-[780px] rounded-xl px-1 py-1 sm:px-0">
            <h1 className="font-archivo text-[32px] leading-[1.08] font-extrabold tracking-[-0.025em] text-[#14213D] sm:text-[42px] lg:text-[46px]">
              Test your strategy before you risk the challenge fee.
            </h1>
            <p className="mt-3 max-w-[660px] text-[16px] leading-[1.5] text-[#14213D]/80 sm:text-[17px]">
              Describe it in plain English, backtest it with costs, check it on unseen data, and see whether it breaks drawdown limits.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-5">
              <Link
                href="/workbench?demo=1"
                className="landing-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[15px] font-semibold"
              >
                <span>Try a sample backtest</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="text-[15px] font-medium text-[#2447D8] underline decoration-[#2447D8]/35 underline-offset-4 transition-colors hover:decoration-[#2447D8]"
              >
                How the testing works
              </a>
            </div>
          </div>

          {/* Centerpiece Replay Chart */}
          <div className="mt-6">
            <HeroReplayChart />
          </div>
        </section>

        {/* 4. Three Steps */}
        <section
          id="how-it-works"
          className="scroll-mt-20 border-t border-[#14213D]/12 py-14 sm:py-16"
        >
          <div className="landing-reading-veil max-w-[640px] rounded-lg">
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[#14213D] sm:text-[32px]">
              Three steps from idea to drawdown check
            </h2>
            <p className="mt-2.5 text-[15px] text-[#14213D]/76">
              Keep every rule explicit so you know whether the strategy failed because of the edge, the costs, or the position sizing.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {THREE_STEPS.map((step, index) => (
              <div
                key={step.title}
                data-no-marker="true"
                className="landing-glass rounded-xl p-6"
              >
                <div className="font-plex-mono text-[14px] font-semibold tabular-nums text-[#2447D8]">
                  Step {index + 1}
                </div>
                <h3 className="font-archivo mt-2 text-[19px] leading-[1.25] font-bold text-[#14213D]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-[15px] leading-[1.58] text-[#14213D]/78">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Why Trust It (Next-bar fills, costs, limitations + Walk-Forward + Monte Carlo) */}
        <section
          id="trust"
          className="scroll-mt-20 border-t border-[#14213D]/12 py-14 sm:py-16"
        >
          <div className="landing-reading-veil max-w-[680px] rounded-lg">
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[#14213D] sm:text-[32px]">
              Why you can inspect every fill and every limitation
            </h2>
            <p className="mt-2.5 text-[15px] text-[#14213D]/76">
              A backtest only helps if it tries to break your strategy before the market does.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {TRUST_POINTS.map((point) => (
              <div
                key={point.title}
                data-no-marker="true"
                className="landing-glass-soft rounded-xl p-5"
              >
                <h3 className="font-archivo text-[17px] leading-[1.25] font-bold text-[#14213D]">
                  {point.title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.58] text-[#14213D]/78">
                  {point.body}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <WalkForwardScrollStrip />
            <MonteCarloPathsCanvas />
          </div>
        </section>

        {/* 6. Markets (Six symbols; explicit QQQ/SPY proxy labels; never call cached history "live") */}
        <section
          id="markets"
          className="scroll-mt-20 border-t border-[#14213D]/12 py-14 sm:py-16"
        >
          <div className="landing-reading-veil max-w-[680px] rounded-lg">
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[#14213D] sm:text-[32px]">
              Six cached historical markets
            </h2>
            <p className="mt-2.5 text-[15px] text-[#14213D]/76">
              Normalized UTC candles from 5-minute to daily bars stored in cached historical files. Index symbols use liquid ETF proxies rather than direct futures feeds.
            </p>
          </div>

          <div
            data-no-marker="true"
            className="landing-glass mt-7 overflow-hidden rounded-xl"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#14213D]/12 text-[13px] font-semibold text-[#14213D]/68">
                    <th className="px-5 py-3.5">Symbol</th>
                    <th className="px-5 py-3.5">Instrument</th>
                    <th className="px-5 py-3.5">Historical data source</th>
                    <th className="px-5 py-3.5">Cost &amp; feed note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14213D]/10 text-[14px]">
                  {MARKETS.map((m) => (
                    <tr key={m.symbol} className="transition-colors hover:bg-white/45">
                      <td className="font-plex-mono px-5 py-3.5 font-semibold text-[#14213D]">
                        {m.symbol}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-[#14213D]">{m.name}</td>
                      <td className="px-5 py-3.5 text-[#14213D]/80">{m.feed}</td>
                      <td className="px-5 py-3.5 text-[#14213D]/70">{m.costNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 7. Architecture (Model names, AST checks, failover, CLI, MCP) */}
        <section
          id="architecture"
          className="scroll-mt-20 border-t border-[#14213D]/12 py-14 sm:py-16"
        >
          <div className="landing-reading-veil max-w-[680px] rounded-lg">
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[#14213D] sm:text-[32px]">
              Under the hood
            </h2>
            <p className="mt-2.5 text-[15px] text-[#14213D]/76">
              The same deterministic Python backtest engine powers the web workbench, the command-line runner, and MCP tool calls.
            </p>
          </div>

          <div
            data-no-marker="true"
            className="landing-glass mt-7 divide-y divide-[#14213D]/10 rounded-xl"
          >
            {ARCHITECTURE_ITEMS.map((item) => (
              <div
                key={item.label}
                className="grid gap-2 px-5 py-5 sm:grid-cols-[240px_1fr] sm:gap-6 sm:px-6"
              >
                <div className="font-archivo text-[15px] font-bold text-[#14213D]">
                  {item.label}
                </div>
                <p className="text-[14px] leading-[1.6] text-[#14213D]/80">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 8. FAQ and Final CTA */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-[#14213D]/12 py-14 sm:py-16"
        >
          <div className="landing-reading-veil max-w-[640px] rounded-lg">
            <h2 className="font-archivo text-[28px] leading-[1.14] font-bold tracking-[-0.02em] text-[#14213D] sm:text-[32px]">
              Questions before you test
            </h2>
          </div>

          <div
            data-no-marker="true"
            className="landing-glass mt-7 divide-y divide-[#14213D]/10 rounded-xl"
          >
            {FAQS.map((item) => (
              <div key={item.q} className="px-5 py-5 sm:px-6">
                <h3 className="font-archivo text-[16px] font-bold text-[#14213D]">
                  {item.q}
                </h3>
                <p className="mt-2 max-w-[780px] text-[14px] leading-[1.6] text-[#14213D]/78">
                  {item.a}
                </p>
              </div>
            ))}
          </div>

          {/* Final CTA block */}
          <div
            data-no-marker="true"
            className="landing-glass mt-10 flex flex-col items-start justify-between gap-5 rounded-xl px-6 py-7 sm:flex-row sm:items-center sm:px-8"
          >
            <div className="max-w-[560px]">
              <h2 className="font-archivo text-[22px] leading-[1.2] font-bold text-[#14213D] sm:text-[26px]">
                Open a saved synthetic backtest in one click.
              </h2>
              <p className="mt-1.5 text-[15px] text-[#14213D]/76">
                No sign-in and no API key required for the sample workbench run.
              </p>
            </div>
            <Link
              href="/workbench?demo=1"
              className="landing-btn-primary inline-flex shrink-0 items-center gap-2 rounded-lg px-5 py-3 text-[15px] font-semibold"
            >
              <span>Try a sample backtest</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-[#14213D]/12 bg-[#F7F9FC]/78 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1160px] flex-col justify-between gap-3 px-5 py-6 text-[13px] text-[#14213D]/68 sm:flex-row sm:items-center sm:px-8">
          <div>
            QuantBench · Strategy testing tool only, not financial advice. No affiliation with FTMO.
          </div>
          <div className="flex items-center gap-5">
            <Link href="/workbench?demo=1" className="text-[#2447D8] hover:underline">
              Sample backtest
            </Link>
            <a href="#markets" className="hover:text-[#14213D]">
              Data disclosures
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
