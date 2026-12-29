"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Bot,
  GitBranch,
  History,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RefreshCw,
  Sliders,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  fetchConfig,
  fetchHealth,
  fetchRunDetail,
  fetchRuns,
  runBacktestApi,
  runWalkForwardApi,
} from "@/lib/api";
import type {
  HealthResponse,
  RunDetail,
  RunListItem,
  Timeframe,
  WorkbenchConfig,
} from "@/lib/types";
import OllamaStrategyStudio from "./OllamaStrategyStudio";
import WorkbenchCharts from "./WorkbenchCharts";

const SYMBOLS = ["XAUUSD", "GBPJPY", "USDCHF", "NQ", "S&P", "BTCUSD"] as const;
const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h"];

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(v);
}

export default function WorkbenchView() {
  const searchParams = useSearchParams();
  const reducedMotion = Boolean(useReducedMotion());
  const [config, setConfig] = useState<WorkbenchConfig | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<RunDetail | null>(null);

  // Workbench Controls
  const [symbol, setSymbol] = useState<string>("XAUUSD");
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [strategyName, setStrategyName] = useState<string>("ema_crossover");
  const [lookbackDays, setLookbackDays] = useState<number>(60);
  const [dryRun, setDryRun] = useState<boolean>(true);

  // CFD Broker Cost Controls
  const [spreadBps, setSpreadBps] = useState<number>(1.8);
  const [slippageBps, setSlippageBps] = useState<number>(0.3);
  const [commissionPerLot, setCommissionPerLot] = useState<number>(0.0);
  const [commissionBps, setCommissionBps] = useState<number>(0.0);
  const [swapEnabled, setSwapEnabled] = useState<boolean>(false);
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(1.0);
  const [dailyLockoutPct, setDailyLockoutPct] = useState<number>(4.0);
  const [sessionFilter, setSessionFilter] = useState<boolean>(true);

  // UI States
  const [bootLoading, setBootLoading] = useState<boolean>(true);
  const [runningAction, setRunningAction] = useState<"backtest" | "walk_forward" | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Docked AI Studio open by default on wide screens, plus slide-over overlay for mobile/focus
  const [studioDocked, setStudioDocked] = useState<boolean>(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [tradeFilter, setTradeFilter] = useState<"all" | "long" | "short">("all");

  useEffect(() => {
    if (searchParams.get("drawer") === "ollama") {
      setStudioDocked(true);
      if (typeof window !== "undefined" && window.innerWidth < 1280) {
        setMobileDrawerOpen(true);
      }
    }
  }, [searchParams]);

  const loadRunDetail = useCallback(async (runId: string) => {
    setDetailLoading(true);
    setErrorMsg(null);
    try {
      const detail = await fetchRunDetail(runId);
      setRunDetail(detail);
      setSelectedRunId(runId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load run details.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshInitial = useCallback(async () => {
    setBootLoading(true);
    setErrorMsg(null);
    try {
      const [cfg, hlth, runList] = await Promise.all([
        fetchConfig(),
        fetchHealth(),
        fetchRuns(),
      ]);
      setConfig(cfg);
      setHealth(hlth);
      setRuns(runList.runs);
      const firstRun = runList.runs[0];
      if (firstRun) {
        await loadRunDetail(firstRun.run_id);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message}. Ensure the FastAPI backend is running on port 8000.`
          : "Cannot reach QuantBench FastAPI backend."
      );
    } finally {
      setBootLoading(false);
    }
  }, [loadRunDetail]);

  useEffect(() => {
    void refreshInitial();
  }, [refreshInitial]);

  // Sync per-symbol CFD broker defaults whenever user switches symbol
  const handleSymbolChange = (nextSym: string) => {
    setSymbol(nextSym);
    const symCfg = config?.broker.symbols[nextSym];
    if (symCfg) {
      setSpreadBps(symCfg.spread_bps);
      setSlippageBps(symCfg.slippage_bps);
      setCommissionPerLot(symCfg.commission_per_lot_usd);
      setCommissionBps(symCfg.commission_bps);
      setSwapEnabled(symCfg.swap_enabled);
    }
  };

  const buildBrokerOverride = useCallback(
    () => ({
      spread_bps: spreadBps,
      slippage_bps: slippageBps,
      commission_per_lot_usd: commissionPerLot,
      commission_bps: commissionBps,
      swap_enabled: swapEnabled,
      risk_per_trade_pct: riskPerTradePct,
      daily_drawdown_lockout_pct: dailyLockoutPct,
      session_filter_enabled: sessionFilter,
    }),
    [
      spreadBps,
      slippageBps,
      commissionPerLot,
      commissionBps,
      swapEnabled,
      riskPerTradePct,
      dailyLockoutPct,
      sessionFilter,
    ]
  );

  const runBacktestWithStrategy = useCallback(
    async (overrideStrategy?: string) => {
      setRunningAction("backtest");
      setErrorMsg(null);
      try {
        const res = await runBacktestApi({
          symbol,
          timeframe,
          strategy_name: overrideStrategy ?? strategyName,
          lookback_days: lookbackDays,
          dry_run: dryRun,
          broker_override: buildBrokerOverride(),
        });
        const updated = await fetchRuns();
        setRuns(updated.runs);
        await loadRunDetail(res.run_id);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backtest failed.");
      } finally {
        setRunningAction(null);
      }
    },
    [symbol, timeframe, strategyName, lookbackDays, dryRun, buildBrokerOverride, loadRunDetail]
  );

  const handleRunWalkForward = async () => {
    setRunningAction("walk_forward");
    setErrorMsg(null);
    try {
      const isTwoYear = lookbackDays >= 700;
      const wfLookback = isTwoYear ? 730 : Math.max(lookbackDays, 120);
      const trainDays = isTwoYear ? 365 : Math.floor(wfLookback * 0.55);
      const testDays = isTwoYear ? 91 : Math.max(14, Math.floor(wfLookback * 0.15));
      const res = await runWalkForwardApi({
        symbol,
        timeframe: timeframe === "1m" ? "15m" : timeframe,
        strategy_name: strategyName,
        lookback_days: wfLookback,
        train_days: trainDays,
        test_days: testDays,
        step_days: testDays,
        embargo_days: 1,
        dry_run: dryRun,
        broker_override: buildBrokerOverride(),
      });
      const updated = await fetchRuns();
      setRuns(updated.runs);
      await loadRunDetail(res.run_id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Walk-forward validation failed.");
    } finally {
      setRunningAction(null);
    }
  };

  const handleStrategyRegistered = async (name: string, runImmediately?: boolean) => {
    const cfg = await fetchConfig();
    setConfig(cfg);
    setStrategyName(name);
    if (runImmediately) {
      setMobileDrawerOpen(false);
      await runBacktestWithStrategy(name);
    }
  };

  const filteredTrades = useMemo(() => {
    if (!runDetail) return [];
    if (tradeFilter === "all") return runDetail.trades;
    return runDetail.trades.filter((t) => t.side === tradeFilter);
  }, [runDetail, tradeFilter]);

  const currentSymbolMeta = config?.broker.symbols[symbol];
  const studioContext = {
    symbol,
    timeframe,
    strategyName,
    spreadBps,
    commissionPerLot,
    riskPerTradePct,
    dailyLockoutPct,
    activeRun: runDetail,
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Top Workbench Bar */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5 text-xs text-zinc-400 transition hover:border-white/20 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Overview</span>
            </Link>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div className="font-mono text-sm font-semibold text-white">
                Quant<span className="text-emerald-400">Bench</span>{" "}
                <span className="text-zinc-500">/ Workbench</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {health && (
              <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.02] px-3 py-1 font-mono text-[11px] text-zinc-400 md:inline-flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health.ollama_connected ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                <span>
                  Engine Ready &bull;{" "}
                  {health.ollama_connected
                    ? `Ollama (${health.ollama_models[0] || health.ollama_model})`
                    : "Ollama Offline"}
                </span>
              </div>
            )}

            {/* Desktop Dock Toggle */}
            <button
              type="button"
              onClick={() => setStudioDocked((v) => !v)}
              className={`hidden items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition xl:inline-flex ${
                studioDocked
                  ? "border-indigo-400/55 bg-indigo-500/20 text-indigo-100 shadow-[0_0_20px_rgba(99,102,241,0.2)]"
                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-indigo-400/50 hover:text-white"
              }`}
            >
              {studioDocked ? (
                <PanelRightClose className="h-3.5 w-3.5 text-indigo-300" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5 text-indigo-400" />
              )}
              <span>Ollama AI Studio</span>
            </button>

            {/* Tablet / Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-400/45 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 xl:hidden"
            >
              <Bot className="h-3.5 w-3.5 text-indigo-400" />
              <span>AI Studio</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive 3-Pane Dashboard Grid */}
      <div className="mx-auto grid max-w-[1800px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left Control Rail */}
        <aside className="min-w-0 space-y-4 lg:col-span-3 xl:col-span-2">
          {/* Market & Strategy Card */}
          <div className="rounded-2xl border border-white/8 bg-[#111116] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Sliders className="h-3.5 w-3.5 text-emerald-400" />
                <span>Market &amp; Strategy</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshInitial()}
                title="Refresh config and runs"
                className="rounded-md p-1 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                  CFD Symbol
                </label>
                <div className="grid grid-cols-3 gap-1.5 xl:grid-cols-2">
                  {SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => handleSymbolChange(sym)}
                      className={`rounded-lg border px-2 py-1.5 font-mono text-xs font-medium transition ${
                        symbol === sym
                          ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                          : "border-white/8 bg-white/[0.02] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
                {currentSymbolMeta && (
                  <p className="mt-1.5 font-mono text-[10px] text-zinc-500">
                    {currentSymbolMeta.quote_currency} &bull; ORB{" "}
                    {currentSymbolMeta.orb_session_open}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                    Timeframe
                  </label>
                  <select
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                    className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-emerald-400/60"
                  >
                    {TIMEFRAMES.map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                    Lookback
                  </label>
                  <select
                    value={lookbackDays}
                    onChange={(e) => setLookbackDays(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-emerald-400/60"
                  >
                    <option value={30}>30d</option>
                    <option value={60}>60d</option>
                    <option value={180}>180d</option>
                    <option value={730}>2Y (730d)</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-mono text-[10px] text-zinc-400 uppercase">Strategy</label>
                  <button
                    type="button"
                    onClick={() => {
                      setStudioDocked(true);
                      if (typeof window !== "undefined" && window.innerWidth < 1280) {
                        setMobileDrawerOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-indigo-400 hover:text-indigo-300"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>AI Draft</span>
                  </button>
                </div>
                <select
                  value={strategyName}
                  onChange={(e) => setStrategyName(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-emerald-400/60"
                >
                  {(
                    config?.strategies ?? [
                      {
                        name: "ema_crossover",
                        description: "",
                        default_params: {},
                        source: "builtin",
                      },
                      { name: "orb_15m", description: "", default_params: {}, source: "builtin" },
                    ]
                  ).map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} {s.source === "ollama_generated" ? "(AI)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* CFD Execution & Risk Controls */}
          <div className="rounded-2xl border border-white/8 bg-[#111116] p-4">
            <div className="mb-3 font-mono text-[11px] font-semibold text-zinc-300 uppercase">
              CFD Costs &amp; Risk
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Spread bps</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={spreadBps}
                  onChange={(e) => setSpreadBps(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Slip bps</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={slippageBps}
                  onChange={(e) => setSlippageBps(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">$/lot</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="20"
                  value={commissionPerLot}
                  onChange={(e) => setCommissionPerLot(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Comm bps</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="5"
                  value={commissionBps}
                  onChange={(e) => setCommissionBps(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Risk %</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="2"
                  value={riskPerTradePct}
                  onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Lockout %</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="25"
                  value={dailyLockoutPct}
                  onChange={(e) => setDailyLockoutPct(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-emerald-400/60"
                />
              </div>
            </div>

            <div className="mt-3 space-y-2 border-t border-white/8 pt-3 text-[11px] text-zinc-300">
              <label className="flex cursor-pointer items-center justify-between">
                <span>Overnight Swap</span>
                <input
                  type="checkbox"
                  checked={swapEnabled}
                  onChange={(e) => setSwapEnabled(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>IANA Session Filter</span>
                <input
                  type="checkbox"
                  checked={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Synthetic Dry-Run</span>
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="h-3.5 w-3.5 accent-amber-400"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={runningAction !== null}
                onClick={() => void runBacktestWithStrategy()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-semibold text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.28)] transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {runningAction === "backtest" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{runningAction === "backtest" ? "Running…" : "Run Backtest"}</span>
              </button>

              <button
                type="button"
                disabled={runningAction !== null}
                onClick={() => void handleRunWalkForward()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-2.5 text-xs font-semibold text-indigo-200 transition hover:border-indigo-400/70 hover:bg-indigo-500/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {runningAction === "walk_forward" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5" />
                )}
                <span>{runningAction === "walk_forward" ? "Validating…" : "Walk-Forward"}</span>
              </button>
            </div>
          </div>

          {/* Persisted Runs Selector */}
          <div className="rounded-2xl border border-white/8 bg-[#111116] p-4">
            <div className="mb-2.5 flex items-center gap-2 font-mono text-[11px] font-semibold text-zinc-300 uppercase">
              <History className="h-3.5 w-3.5 text-indigo-400" />
              <span>Saved Runs ({runs.length})</span>
            </div>

            {runs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 p-3 text-center text-xs text-zinc-500">
                No runs saved yet.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {runs.map((r) => {
                  const active = r.run_id === selectedRunId;
                  return (
                    <button
                      key={r.run_id}
                      type="button"
                      onClick={() => void loadRunDetail(r.run_id)}
                      className={`w-full rounded-xl border p-2 text-left transition ${
                        active
                          ? "border-emerald-400/50 bg-emerald-500/10"
                          : "border-white/6 bg-white/[0.02] hover:border-white/15"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-white">
                          {r.symbol} &bull; {r.timeframe}
                        </span>
                        <span
                          className={
                            r.metrics.total_return_pct >= 0
                              ? "text-emerald-400 tabular-nums"
                              : "text-rose-400 tabular-nums"
                          }
                        >
                          {r.metrics.total_return_pct >= 0 ? "+" : ""}
                          {r.metrics.total_return_pct.toFixed(2)}%
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                        <span className="truncate">{r.strategy_name}</span>
                        <span>SR {r.metrics.sharpe_ratio.toFixed(2)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Center Analytics & Charts Workspace */}
        <main
          className={`min-w-0 space-y-4 lg:col-span-9 ${
            studioDocked ? "xl:col-span-7" : "xl:col-span-10"
          }`}
        >
          {errorMsg && (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div>
                <div className="font-semibold text-rose-300">Workbench Notice</div>
                <p className="mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {bootLoading || detailLoading ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-white/8 bg-[#111116] text-zinc-400">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
              <p className="mt-3 font-mono text-xs">Loading workbench data &amp; Parquet bars…</p>
            </div>
          ) : !runDetail ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#111116]/70 p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <Activity className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">
                Ready for your first CFD replay
              </h2>
              <p className="mt-2 max-w-md text-sm text-zinc-400">
                Configure a symbol and SimBroker cost model on the left, or draft a custom strategy
                with Ollama Studio on the right.
              </p>
              <button
                type="button"
                onClick={() => void runBacktestWithStrategy()}
                disabled={runningAction !== null}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Play className="h-4 w-4" />
                <span>
                  Run {symbol} {timeframe} Backtest
                </span>
              </button>
            </div>
          ) : (
            <>
              {/* Run Header Metadata Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-[#111116] px-4 py-3 font-mono text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="break-all font-semibold text-white">{runDetail.run_id}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] uppercase ${
                      runDetail.metadata.run_type === "walk_forward"
                        ? "bg-indigo-500/20 text-indigo-300"
                        : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {runDetail.metadata.run_type === "walk_forward"
                      ? "Walk-Forward (OOS Only)"
                      : "Backtest"}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] uppercase ${
                      runDetail.metadata.data_source === "massive_live"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    Source: {runDetail.metadata.data_source}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-500">
                  SHA: {runDetail.metadata.git_sha} &bull; Hash:{" "}
                  {runDetail.metadata.data_hash.slice(0, 10)}
                </div>
              </div>

              {/* KPI Metric Cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-2xl border border-white/8 bg-[#111116] p-3.5">
                  <div className="font-mono text-[10px] text-zinc-500 uppercase">Net Return</div>
                  <div
                    className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                      runDetail.metrics.total_return_pct >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {runDetail.metrics.total_return_pct >= 0 ? "+" : ""}
                    {runDetail.metrics.total_return_pct.toFixed(2)}%
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-zinc-400 tabular-nums">
                    {formatCurrency(runDetail.metrics.final_equity_usd)}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-[#111116] p-3.5">
                  <div className="font-mono text-[10px] text-zinc-500 uppercase">Sharpe</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                    {runDetail.metrics.sharpe_ratio.toFixed(2)}
                  </div>
                  <div className="mt-1 text-[10px] leading-tight text-zinc-500">
                    {runDetail.metrics.sharpe_annualization_note}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-[#111116] p-3.5">
                  <div className="font-mono text-[10px] text-zinc-500 uppercase">
                    Profit Factor
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                    {runDetail.metrics.profit_factor.toFixed(2)}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-zinc-400 tabular-nums">
                    Win: {runDetail.metrics.win_rate_pct.toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-[#111116] p-3.5">
                  <div className="font-mono text-[10px] text-zinc-500 uppercase">Max DD</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-rose-400 tabular-nums">
                    -{runDetail.metrics.max_drawdown_pct.toFixed(2)}%
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-zinc-500">
                    Lockouts: {runDetail.metrics.daily_lockout_triggers}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-[#111116] p-3.5">
                  <div className="font-mono text-[10px] text-zinc-500 uppercase">Trades</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                    {runDetail.metrics.trade_count}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-zinc-500 tabular-nums">
                    Spd {formatCurrency(runDetail.metrics.total_spread_cost_usd)}
                  </div>
                </div>
              </div>

              {/* Charts */}
              <WorkbenchCharts
                symbol={runDetail.metadata.symbol}
                timeframe={runDetail.metadata.timeframe}
                bars={runDetail.bars}
                barsDownsampled={runDetail.bars_downsampled}
                originalBarCount={runDetail.original_bar_count}
                equityCurve={runDetail.equity_curve}
                trades={runDetail.trades}
                dataSource={runDetail.metadata.data_source}
              />

              {/* Walk-Forward Fold Breakdown */}
              {runDetail.metrics.folds && runDetail.metrics.folds.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-indigo-500/25 bg-[#111116]">
                  <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
                    <div className="font-mono text-xs font-semibold text-indigo-300 uppercase">
                      Purged &amp; Embargoed Walk-Forward Folds ({runDetail.metrics.folds.length})
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500">
                      Out-of-sample metrics reported separately
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-white/8 bg-white/[0.02] text-[10px] text-zinc-500 uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Fold</th>
                          <th className="px-4 py-2.5">Train (Purged)</th>
                          <th className="px-4 py-2.5">OOS Test</th>
                          <th className="px-4 py-2.5">Purged</th>
                          <th className="px-4 py-2.5">Train SR</th>
                          <th className="px-4 py-2.5">OOS SR</th>
                          <th className="px-4 py-2.5">OOS Return</th>
                          <th className="px-4 py-2.5">Trades</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 tabular-nums">
                        {runDetail.metrics.folds.map((f) => (
                          <tr key={f.fold_index} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-2.5 font-semibold text-indigo-300">
                              #{f.fold_index + 1}
                            </td>
                            <td className="px-4 py-2.5 text-zinc-400">
                              {f.train_start_utc.slice(0, 10)} &rarr; {f.train_end_utc.slice(0, 10)}
                            </td>
                            <td className="px-4 py-2.5 text-zinc-200">
                              {f.test_start_utc.slice(0, 10)} &rarr; {f.test_end_utc.slice(0, 10)}
                            </td>
                            <td className="px-4 py-2.5 text-amber-300">{f.purged_train_trades}</td>
                            <td className="px-4 py-2.5 text-zinc-400">
                              {f.train_metrics.sharpe_ratio.toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-white">
                              {f.oos_metrics.sharpe_ratio.toFixed(2)}
                            </td>
                            <td
                              className={`px-4 py-2.5 font-semibold ${
                                f.oos_metrics.total_return_pct >= 0
                                  ? "text-emerald-400"
                                  : "text-rose-400"
                              }`}
                            >
                              {f.oos_metrics.total_return_pct >= 0 ? "+" : ""}
                              {f.oos_metrics.total_return_pct.toFixed(2)}%
                            </td>
                            <td className="px-4 py-2.5 text-zinc-300">
                              {f.oos_metrics.trade_count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Trade Journal Table */}
              <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#111116]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-4 py-3">
                  <div className="font-mono text-xs font-semibold text-white uppercase">
                    Trade Journal ({filteredTrades.length})
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    {(["all", "long", "short"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setTradeFilter(f)}
                        className={`rounded-md px-2.5 py-1 uppercase transition ${
                          tradeFilter === f
                            ? "bg-white/10 text-white"
                            : "text-zinc-500 hover:text-zinc-300"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTrades.length === 0 ? (
                  <div className="p-8 text-center font-mono text-xs text-zinc-500">
                    No trades recorded for this filter.
                  </div>
                ) : (
                  <div className="max-h-96 overflow-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="sticky top-0 border-b border-white/8 bg-[#14141A] text-[10px] text-zinc-500 uppercase">
                        <tr>
                          <th className="px-3.5 py-2.5">ID</th>
                          <th className="px-3.5 py-2.5">Side</th>
                          <th className="px-3.5 py-2.5">Lots</th>
                          <th className="px-3.5 py-2.5">Entry (UTC)</th>
                          <th className="px-3.5 py-2.5">Exit (UTC)</th>
                          <th className="px-3.5 py-2.5">Entry Fill</th>
                          <th className="px-3.5 py-2.5">Exit Fill</th>
                          <th className="px-3.5 py-2.5">Costs</th>
                          <th className="px-3.5 py-2.5">Net P&amp;L</th>
                          <th className="px-3.5 py-2.5">Exit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 tabular-nums">
                        {filteredTrades.map((t) => (
                          <tr key={t.trade_id} className="hover:bg-white/[0.02]">
                            <td className="px-3.5 py-2 text-zinc-400">{t.trade_id}</td>
                            <td className="px-3.5 py-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                                  t.side === "long"
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-rose-500/15 text-rose-300"
                                }`}
                              >
                                {t.side}
                              </span>
                            </td>
                            <td className="px-3.5 py-2 text-zinc-200">{t.lots.toFixed(2)}</td>
                            <td className="px-3.5 py-2 text-zinc-400">
                              {t.entry_time_utc.replace("T", " ").slice(0, 16)}
                            </td>
                            <td className="px-3.5 py-2 text-zinc-400">
                              {t.exit_time_utc.replace("T", " ").slice(0, 16)}
                            </td>
                            <td className="px-3.5 py-2 text-zinc-200">
                              {t.entry_price.toFixed(4)}
                            </td>
                            <td className="px-3.5 py-2 text-zinc-200">{t.exit_price.toFixed(4)}</td>
                            <td className="px-3.5 py-2 text-zinc-400">
                              {formatCurrency(
                                t.spread_cost_usd + t.slippage_cost_usd + t.commission_usd
                              )}
                            </td>
                            <td
                              className={`px-3.5 py-2 font-semibold ${
                                t.net_pnl_usd >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {t.net_pnl_usd >= 0 ? "+" : ""}
                              {formatCurrency(t.net_pnl_usd)}
                            </td>
                            <td className="px-3.5 py-2 text-zinc-400">{t.exit_reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {/* Right Docked Integrated Ollama Strategy Studio (Desktop XL+) */}
        {studioDocked && (
          <div className="hidden min-w-0 xl:col-span-3 xl:block">
            <OllamaStrategyStudio
              variant="docked"
              ollamaConnected={Boolean(health?.ollama_connected)}
              defaultModel={health?.ollama_model || "qwen2.5-coder:7b"}
              installedModels={health?.ollama_models || []}
              context={studioContext}
              onRegistered={handleStrategyRegistered}
              onClose={() => setStudioDocked(false)}
            />
          </div>
        )}
      </div>

      {/* Responsive Slide-Over Drawer for Mobile / Tablet (<1280px) */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <>
            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm xl:hidden"
            />
            <motion.div
              initial={reducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={reducedMotion ? undefined : { x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="fixed top-0 right-0 z-50 h-full w-full max-w-md xl:hidden"
            >
              <OllamaStrategyStudio
                variant="drawer"
                ollamaConnected={Boolean(health?.ollama_connected)}
                defaultModel={health?.ollama_model || "qwen2.5-coder:7b"}
                installedModels={health?.ollama_models || []}
                context={studioContext}
                onRegistered={handleStrategyRegistered}
                onClose={() => setMobileDrawerOpen(false)}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
