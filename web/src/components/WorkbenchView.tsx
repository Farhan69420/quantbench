"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  GitBranch,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import {
  AnimatedActivity,
  AnimatedAward,
  AnimatedHistory,
  AnimatedLayers,
  AnimatedShield,
  AnimatedSliders,
  AnimatedTrendingUp,
} from "@/components/animate-ui/icons";
import {
  fetchAiModels,
  fetchConfig,
  fetchHealth,
  fetchRunDetail,
  fetchRuns,
  runBacktestApi,
  runWalkForwardApi,
} from "@/lib/api";
import { DEMO_RUN_ID, buildDemoWorkbenchData } from "@/lib/demoSampleRun";
import type {
  GroqModelStatus,
  HealthResponse,
  RunDetail,
  RunListItem,
  Timeframe,
  WorkbenchConfig,
} from "@/lib/types";
import AuthGateScreen from "./AuthGateScreen";
import { useAuth } from "./AuthProvider";
import GroqStrategyStudio from "./GroqStrategyStudio";
import LiquidBackdrop from "./LiquidBackdrop";
import PropFirmChallengeCard from "./PropFirmChallengeCard";
import WorkbenchCharts from "./WorkbenchCharts";
import WorkbenchSidebar, { type WorkbenchSection } from "./WorkbenchSidebar";

const SYMBOLS = ["XAUUSD", "GBPJPY", "USDCHF", "NQ", "S&P", "BTCUSD"] as const;
const TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];
const LEVERAGE_OPTIONS = [10, 20, 30, 50, 100, 200, 500] as const;

type NavSection = WorkbenchSection;

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(v);
}

export default function WorkbenchView() {
  const { user, loading: authLoading, signOut } = useAuth();
  const searchParams = useSearchParams();
  const isDemoMode = searchParams.get("demo") === "1";
  const [activeNav, setActiveNav] = useState<NavSection>(isDemoMode ? "charts" : "agent");
  const [config, setConfig] = useState<WorkbenchConfig | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [aiModels, setAiModels] = useState<GroqModelStatus[]>([]);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<RunDetail | null>(null);

  // Market & Strategy Controls (5m base -> 15m -> 1h -> 4h -> 1d; full 2-year live Massive default)
  const [symbol, setSymbol] = useState<string>("XAUUSD");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [chartTimeframe, setChartTimeframe] = useState<Timeframe>("5m");
  const [chartFullHistory, setChartFullHistory] = useState<boolean>(true);
  const [switchingChartTf, setSwitchingChartTf] = useState<boolean>(false);
  const [strategyName, setStrategyName] = useState<string>("ema_crossover");
  const [lookbackDays, setLookbackDays] = useState<number>(725);
  const [dryRun, setDryRun] = useState<boolean>(false);

  // CFD Broker Cost, Leverage & Institutional Risk Parameters
  const [leverage, setLeverage] = useState<number>(100);
  const [spreadBps, setSpreadBps] = useState<number>(1.8);
  const [slippageBps, setSlippageBps] = useState<number>(0.3);
  const [commissionPerLot, setCommissionPerLot] = useState<number>(0.0);
  const [commissionBps, setCommissionBps] = useState<number>(0.0);
  const [swapEnabled, setSwapEnabled] = useState<boolean>(false);
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(1.0);
  const [dailyLockoutPct, setDailyLockoutPct] = useState<number>(4.0);
  const [maxOverallDdPct, setMaxOverallDdPct] = useState<string>("10");
  const [trailingDrawdown, setTrailingDrawdown] = useState<boolean>(false);
  const [dailyBasis, setDailyBasis] = useState<"equity" | "balance">("equity");
  const [maxLotSize, setMaxLotSize] = useState<string>("");
  const [maxDailyTrades, setMaxDailyTrades] = useState<string>("");
  const [sessionFilter, setSessionFilter] = useState<boolean>(true);

  // UI States
  const [bootLoading, setBootLoading] = useState<boolean>(true);
  const [runningAction, setRunningAction] = useState<"backtest" | "walk_forward" | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiBuilderExpanded, setAiBuilderExpanded] = useState<boolean>(true);
  const [userHasGroqKey, setUserHasGroqKey] = useState<boolean>(false);
  const [pineToAiPrompt, setPineToAiPrompt] = useState<{ id: number; text: string } | null>(null);
  const [tradeFilter, setTradeFilter] = useState<"all" | "long" | "short">("all");

  const jumpToSection = (section: NavSection) => {
    setActiveNav(section);
    if (section === "agent") setAiBuilderExpanded(true);
    const idMap: Record<NavSection, string> = {
      overview: "workbench-kpis",
      charts: "workbench-charts",
      agent: "ai-strategy-builder",
      propfirm: "workbench-propfirm",
      journal: "workbench-journal",
      execution: "workbench-execution",
    };
    const el = document.getElementById(idMap[section]);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    if (searchParams.get("studio") === "ai" || searchParams.get("drawer") === "ollama") {
      setAiBuilderExpanded(true);
      setActiveNav("agent");
    }
  }, [searchParams]);

  const loadRunDetail = useCallback(
    async (runId: string, requestedChartTf?: Timeframe, fullHist?: boolean) => {
      if (isDemoMode && runId === DEMO_RUN_ID) {
        const demo = buildDemoWorkbenchData();
        setRunDetail(demo.runDetail);
        setSelectedRunId(DEMO_RUN_ID);
        setChartTimeframe("15m");
        return;
      }
      const useFullHistory = fullHist ?? chartFullHistory;
      if (requestedChartTf || fullHist !== undefined) {
        setSwitchingChartTf(true);
      } else {
        setDetailLoading(true);
      }
      setErrorMsg(null);
      try {
        const detail = await fetchRunDetail(runId, requestedChartTf, useFullHistory);
        setRunDetail(detail);
        setSelectedRunId(runId);
        const activeTf = (detail.chart_timeframe || detail.metadata.timeframe) as Timeframe;
        setChartTimeframe(activeTf);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load run details.");
      } finally {
        setDetailLoading(false);
        setSwitchingChartTf(false);
      }
    },
    [chartFullHistory, isDemoMode]
  );

  const refreshInitial = useCallback(async () => {
    if (isDemoMode) {
      const demo = buildDemoWorkbenchData();
      setConfig(demo.config);
      setHealth(demo.health);
      setRuns(demo.runs);
      setSelectedRunId(DEMO_RUN_ID);
      setRunDetail(demo.runDetail);
      setSymbol("XAUUSD");
      setTimeframe("15m");
      setChartTimeframe("15m");
      setStrategyName("orb_15m");
      setDryRun(true);
      setAiBuilderExpanded(false);
      setErrorMsg(null);
      setBootLoading(false);
      return;
    }
    setBootLoading(true);
    setErrorMsg(null);
    try {
      const [cfg, hlth, runList, modelsRes] = await Promise.all([
        fetchConfig(),
        fetchHealth(),
        fetchRuns(),
        fetchAiModels(),
      ]);
      setConfig(cfg);
      setHealth(hlth);
      setRuns(runList.runs);
      setAiModels(modelsRes.models);
      setDryRun(!hlth.massive_key_configured);
      // Prefer the newest live Massive run over older synthetic test runs
      const firstRun =
        runList.runs.find((r) => r.data_source.startsWith("massive_")) ?? runList.runs[0];
      if (firstRun) {
        await loadRunDetail(firstRun.run_id, undefined, true);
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
  }, [isDemoMode, loadRunDetail]);

  useEffect(() => {
    if (isDemoMode) {
      void refreshInitial();
      return;
    }
    if (!authLoading && user) {
      void refreshInitial();
    }
  }, [isDemoMode, authLoading, user, refreshInitial]);

  const handleSymbolChange = (nextSym: string) => {
    setSymbol(nextSym);
    if (health?.massive_key_configured) {
      setDryRun(false);
    }
    const symCfg = config?.broker.symbols[nextSym];
    if (symCfg) {
      setLeverage(symCfg.leverage || 100);
      setSpreadBps(symCfg.spread_bps);
      setSlippageBps(symCfg.slippage_bps);
      setCommissionPerLot(symCfg.commission_per_lot_usd);
      setCommissionBps(symCfg.commission_bps);
      setSwapEnabled(symCfg.swap_enabled);
    }
  };

  const buildBrokerOverride = useCallback(
    () => ({
      leverage,
      spread_bps: spreadBps,
      slippage_bps: slippageBps,
      commission_per_lot_usd: commissionPerLot,
      commission_bps: commissionBps,
      swap_enabled: swapEnabled,
      risk_per_trade_pct: riskPerTradePct,
      daily_drawdown_lockout_pct: dailyLockoutPct,
      max_overall_drawdown_pct: maxOverallDdPct.trim() ? Number(maxOverallDdPct) : null,
      trailing_drawdown: trailingDrawdown,
      daily_drawdown_basis: dailyBasis,
      max_lot_size: maxLotSize.trim() ? Number(maxLotSize) : null,
      max_daily_trades: maxDailyTrades.trim() ? Number(maxDailyTrades) : null,
      session_filter_enabled: sessionFilter,
    }),
    [
      leverage,
      spreadBps,
      slippageBps,
      commissionPerLot,
      commissionBps,
      swapEnabled,
      riskPerTradePct,
      dailyLockoutPct,
      maxOverallDdPct,
      trailingDrawdown,
      dailyBasis,
      maxLotSize,
      maxDailyTrades,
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
      const wfLookback = isTwoYear ? 725 : Math.max(lookbackDays, 120);
      const trainDays = isTwoYear ? 365 : Math.floor(wfLookback * 0.55);
      const testDays = isTwoYear ? 91 : Math.max(14, Math.floor(wfLookback * 0.15));
      const res = await runWalkForwardApi({
        symbol,
        timeframe,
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

  const handleChartTimeframeSwitch = (nextTf: Timeframe) => {
    setChartTimeframe(nextTf);
    setTimeframe(nextTf);
    if (selectedRunId) {
      void loadRunDetail(selectedRunId, nextTf, chartFullHistory);
    }
  };

  const handleToggleChartFullHistory = (nextFull: boolean) => {
    setChartFullHistory(nextFull);
    if (selectedRunId) {
      void loadRunDetail(selectedRunId, chartTimeframe, nextFull);
    }
  };

  const handleStrategyRegistered = async (name: string, runImmediately?: boolean) => {
    const cfg = await fetchConfig();
    setConfig(cfg);
    setStrategyName(name);
    if (runImmediately) {
      await runBacktestWithStrategy(name);
    }
  };

  const handleAgentBacktestComplete = async (payload: {
    runId: string;
    strategyName: string;
    symbol: string;
    timeframe: Timeframe;
  }) => {
    const [cfg, updatedRuns] = await Promise.all([fetchConfig(), fetchRuns()]);
    setConfig(cfg);
    setRuns(updatedRuns.runs);
    setStrategyName(payload.strategyName);
    setSymbol(payload.symbol);
    setTimeframe(payload.timeframe);
    await loadRunDetail(payload.runId, payload.timeframe, chartFullHistory);
  };

  const handleSendPineToAi = useCallback(
    (pineCode: string, scriptName: string) => {
      setAiBuilderExpanded(true);
      setActiveNav("agent");
      setPineToAiPrompt({
        id: Date.now(),
        text: `Convert this Pine Script v5 strategy ("${scriptName}") into a verified Python BaseStrategy and backtest it on ${symbol} ${chartTimeframe}:\n\n\`\`\`pinescript\n${pineCode.trim()}\n\`\`\``,
      });
      const el = document.getElementById("ai-strategy-builder");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [symbol, chartTimeframe]
  );

  const filteredTrades = useMemo(() => {
    if (!runDetail) return [];
    if (tradeFilter === "all") return runDetail.trades;
    return runDetail.trades.filter((t) => t.side === tradeFilter);
  }, [runDetail, tradeFilter]);

  const currentSymbolMeta = config?.broker.symbols[symbol];
  const studioContext = {
    symbol,
    timeframe,
    lookbackDays,
    dryRun,
    leverage,
    strategyName,
    spreadBps,
    commissionPerLot,
    riskPerTradePct,
    dailyLockoutPct,
    brokerOverride: buildBrokerOverride(),
    activeRun: runDetail,
  };

  if (!isDemoMode && authLoading) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center text-zinc-300">
        <LiquidBackdrop intensity="dashboard" />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-violet-300" />
          <span className="font-mono text-xs text-zinc-400">Verifying session…</span>
        </div>
      </div>
    );
  }

  if (!isDemoMode && !user) {
    return <AuthGateScreen />;
  }

  return (
    <div id="workbench-top" className="relative min-h-screen text-zinc-100">
      <LiquidBackdrop intensity="dashboard" />

      {/* Sidebar + Main Workspace Shell (No Top Navbar on Workbench) */}
      <div className="relative z-10 mx-auto flex max-w-[1860px] flex-col gap-5 px-3 py-4 sm:px-5 lg:flex-row lg:items-start">
        <WorkbenchSidebar
          activeSection={activeNav}
          onSelectSection={jumpToSection}
          symbols={SYMBOLS}
          activeSymbol={symbol}
          onSelectSymbol={handleSymbolChange}
          groqConfigured={userHasGroqKey || Boolean(!health?.byok_mode && health?.groq_configured)}
          onRefresh={() => void refreshInitial()}
          runCount={runs.length}
          user={user}
          onSignOut={() => void signOut()}
        />

        <div className="min-w-0 flex-1 space-y-5">
          {isDemoMode && (
            <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 px-4 py-3 text-sm text-zinc-100">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-white">Sample demo run</span>
                <span className="text-zinc-300">
                  Synthetic XAUUSD 15m bars and saved sample trades — no sign-in or API key required.
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setAiBuilderExpanded((v) => !v)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-zinc-200 transition hover:bg-white/10"
                >
                  {aiBuilderExpanded ? "Hide AI builder" : "Open AI builder (BYOK)"}
                </button>
                <Link
                  href="/"
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-zinc-200 transition hover:bg-white/10"
                >
                  Back to overview
                </Link>
              </div>
            </div>
          )}
          {/* Highlighted Top Hero: Conversational Animated-Border AI Strategy Architect */}
          {(!isDemoMode || aiBuilderExpanded) && (
            <GroqStrategyStudio
              groqConfigured={Boolean(health?.groq_configured)}
              byokMode={Boolean(health?.byok_mode)}
              defaultModel={health?.groq_default_model || "openai/gpt-oss-120b"}
              models={aiModels}
              onModelsUpdated={setAiModels}
              onUserKeyChange={setUserHasGroqKey}
              context={studioContext}
              onRegistered={handleStrategyRegistered}
              onAgentBacktestComplete={handleAgentBacktestComplete}
              expanded={aiBuilderExpanded}
              onToggleExpanded={() => setAiBuilderExpanded((v) => !v)}
              externalPrompt={pineToAiPrompt}
            />
          )}

          {/* Full-Width Commanding Telemetry & Chart Canvas (Bar Replay + Indicators + Pine Editor) */}
          {errorMsg && (
            <div className="flex items-start gap-3 rounded-[24px] border border-rose-400/35 bg-rose-500/12 p-4 text-xs text-rose-100 backdrop-blur-xl">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <div>
                <div className="font-semibold text-rose-200">Workbench Notice</div>
                <p className="mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {bootLoading || detailLoading ? (
            <div className="liquid-glass flex min-h-[580px] flex-col items-center justify-center rounded-[28px] text-zinc-400">
              <Loader2 className="h-7 w-7 animate-spin text-violet-300" />
              <p className="mt-3 font-mono text-xs">Loading Parquet bars &amp; telemetry…</p>
            </div>
          ) : !runDetail ? (
            <div className="liquid-glass flex min-h-[460px] flex-col items-center justify-center rounded-[28px] p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-400/15 text-violet-200">
                <Activity className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">
                Ready for your first live CFD replay
              </h2>
              <p className="mt-2 max-w-md text-sm text-zinc-400">
                Choose your CFD leverage, timeframe (5m–1D), and risk parameters below, then
                run a live backtest across your 2-year Massive Parquet dataset.
              </p>
              <button
                type="button"
                onClick={() => void runBacktestWithStrategy()}
                disabled={runningAction !== null}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.45)] transition hover:brightness-110"
              >
                <Play className="h-4 w-4 fill-white" />
                <span>
                  Run {symbol} {timeframe.toUpperCase()} Backtest
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Commanding Full-Width 640px Chart + Bar Replay + EMA/VWAP/BB + Drawing Tools + Pine Editor */}
              <WorkbenchCharts
                symbol={runDetail.metadata.symbol}
                timeframe={chartTimeframe}
                onChangeTimeframe={handleChartTimeframeSwitch}
                fullHistory={chartFullHistory}
                onToggleFullHistory={handleToggleChartFullHistory}
                switchingTimeframe={switchingChartTf}
                bars={runDetail.bars}
                barsDownsampled={runDetail.bars_downsampled}
                originalBarCount={runDetail.original_bar_count}
                equityCurve={runDetail.equity_curve}
                trades={runDetail.trades}
                dataSource={runDetail.metadata.data_source}
                initialBalanceUsd={runDetail.metrics.initial_balance_usd}
                riskPerTradePct={riskPerTradePct}
                spreadBps={spreadBps}
                onSendPineToAi={handleSendPineToAi}
              />

              {/* Hero Bento KPI Strip (Dark Translucent Colorful Liquid-Glass Cards) */}
              <div id="workbench-kpis" className="liquid-glass rounded-[28px] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-xs font-semibold text-white">
                      {runDetail.run_id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        runDetail.metadata.run_type === "walk_forward"
                          ? "bg-violet-300 text-zinc-950"
                          : "bg-white/10 text-zinc-200"
                      }`}
                    >
                      {runDetail.metadata.run_type === "walk_forward"
                        ? "Walk-Forward OOS"
                        : "Backtest"}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase ${
                        runDetail.metadata.data_source.startsWith("massive_")
                          ? "border-emerald-300/35 bg-emerald-400/12 text-emerald-200"
                          : "border-amber-300/30 bg-amber-300/10 text-amber-200"
                      }`}
                    >
                      {runDetail.metadata.data_source}
                    </span>
                    <span className="rounded-full border border-violet-300/25 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
                      1:{runDetail.metrics.leverage_used ?? leverage} Leverage
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500">
                    Peak Margin {(runDetail.metrics.peak_margin_used_pct ?? 0).toFixed(1)}% &bull;
                    SHA {runDetail.metadata.git_sha}
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
                  <div className="bento-lavender liquid-glass-hover rounded-[22px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-violet-200/80">Final Equity</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-violet-300/30 bg-violet-400/15 text-violet-200">
                        <AnimatedTrendingUp size={14} />
                      </span>
                    </div>
                    <div className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">
                      {formatCurrency(runDetail.metrics.final_equity_usd)}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          runDetail.metrics.total_return_pct >= 0
                            ? "bg-emerald-400/20 text-emerald-200 border border-emerald-300/30"
                            : "bg-rose-500/20 text-rose-200 border border-rose-400/30"
                        }`}
                      >
                        <ArrowUpRight className="h-3 w-3" />
                        {runDetail.metrics.total_return_pct >= 0 ? "+" : ""}
                        {runDetail.metrics.total_return_pct.toFixed(2)}%
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">Net Return</span>
                    </div>
                  </div>

                  <div className="bento-pearl liquid-glass-hover rounded-[22px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-indigo-200/80">Sharpe Ratio</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-indigo-300/30 bg-indigo-400/15 text-indigo-200">
                        <AnimatedActivity size={14} />
                      </span>
                    </div>
                    <div className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">
                      {runDetail.metrics.sharpe_ratio.toFixed(2)}
                    </div>
                    <p className="mt-2 text-[10px] leading-snug text-zinc-400">
                      {runDetail.metrics.sharpe_annualization_note}
                    </p>
                  </div>

                  <div className="bento-mint liquid-glass-hover rounded-[22px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-emerald-200/80">Profit Factor</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-emerald-300/30 bg-emerald-400/15 text-emerald-200">
                        <AnimatedAward size={14} />
                      </span>
                    </div>
                    <div className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">
                      {runDetail.metrics.profit_factor.toFixed(2)}
                    </div>
                    <div className="mt-2 inline-flex rounded-full border border-emerald-300/25 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] text-emerald-200 tabular-nums">
                      Win {runDetail.metrics.win_rate_pct.toFixed(1)}%
                    </div>
                  </div>

                  <div className="bento-peach liquid-glass-hover rounded-[22px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-rose-200/80">Max Drawdown</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-rose-300/30 bg-rose-400/15 text-rose-200">
                        <AnimatedShield size={14} />
                      </span>
                    </div>
                    <div className="mt-2 text-2xl font-semibold tracking-tight text-rose-300 tabular-nums">
                      -{runDetail.metrics.max_drawdown_pct.toFixed(2)}%
                    </div>
                    <div className="mt-2 font-mono text-[10px] text-rose-200/65">
                      Daily Max -{(runDetail.metrics.max_daily_loss_pct_observed ?? 0).toFixed(2)}%
                      &bull; Lockouts {runDetail.metrics.daily_lockout_triggers}
                    </div>
                  </div>

                  <div className="bento-sky liquid-glass-hover rounded-[22px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-sky-200/80">Executed Trades</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/15 text-sky-200">
                        <AnimatedLayers size={14} />
                      </span>
                    </div>
                    <div className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">
                      {runDetail.metrics.trade_count}
                    </div>
                    <div className="mt-2 font-mono text-[10px] text-sky-200/65 tabular-nums">
                      Spd {formatCurrency(runDetail.metrics.total_spread_cost_usd)} &bull; Comm{" "}
                      {formatCurrency(runDetail.metrics.total_commission_usd)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Lower 12-Col Bento Layout: Execution & Saved Runs (Left) + Prop Firm Lab & Trade Journal (Right) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Fintech Execution & Risk Control Rail */}
            <aside id="workbench-execution" className="min-w-0 space-y-4 lg:col-span-4">
              {/* Market & Strategy Bento Card */}
              <div className="liquid-glass rounded-[28px] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-300/30 bg-violet-500/15 text-violet-200">
                      <AnimatedSliders size={15} />
                    </span>
                    <span>Market &amp; Execution</span>
                  </div>
                  <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-200">
                    6 Live Feeds
                  </span>
                </div>

            <div className="space-y-4">
              {/* Symbol Pills */}
              <div>
                <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-zinc-400 uppercase">
                  <span>CFD Universe</span>
                  {currentSymbolMeta && (
                    <span className="text-violet-300">
                      {currentSymbolMeta.quote_currency} &bull; 1:{leverage}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => handleSymbolChange(sym)}
                      className={`rounded-full border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-all ${
                        symbol === sym
                          ? "border-white bg-white text-zinc-950 shadow-[0_0_20px_rgba(255,255,255,0.22)]"
                          : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-violet-300/40 hover:text-white"
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5-Timeframe Segmented Control (5m / 15m / 1H / 4H / 1D) */}
              <div>
                <div className="mb-2 font-mono text-[10px] text-zinc-400 uppercase">
                  Strategy Timeframe
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-full border border-white/10 bg-black/45 p-1">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => setTimeframe(tf.id)}
                      className={`rounded-full py-1 font-mono text-[10px] font-semibold transition ${
                        timeframe === tf.id
                          ? "bg-white text-zinc-950 shadow-sm"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lookback & Strategy */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] text-zinc-400 uppercase">
                    Lookback
                  </label>
                  <select
                    value={lookbackDays}
                    onChange={(e) => setLookbackDays(Number(e.target.value))}
                    className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-violet-300/50"
                  >
                    <option value={725} className="bg-[#0D0A18]">2Y Full (725d)</option>
                    <option value={365} className="bg-[#0D0A18]">1 Year (365d)</option>
                    <option value={180} className="bg-[#0D0A18]">180 Days</option>
                    <option value={90} className="bg-[#0D0A18]">90 Days</option>
                    <option value={30} className="bg-[#0D0A18]">30 Days</option>
                  </select>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="font-mono text-[10px] text-zinc-400 uppercase">Strategy</label>
                    <button
                      type="button"
                      onClick={() => jumpToSection("agent")}
                      className="inline-flex items-center gap-0.5 font-mono text-[10px] text-violet-300 hover:text-violet-200"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      <span>AI</span>
                    </button>
                  </div>
                  <select
                    value={strategyName}
                    onChange={(e) => setStrategyName(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-violet-300/50"
                  >
                    {(() => {
                      const allStrats = config?.strategies ?? [
                        {
                          name: "ema_crossover",
                          description: "",
                          default_params: {},
                          source: "builtin" as const,
                        },
                        {
                          name: "orb_15m",
                          description: "",
                          default_params: {},
                          source: "builtin" as const,
                        },
                      ];
                      const customStrats = allStrats.filter((s) => s.source !== "builtin");
                      const builtinStrats = allStrats.filter((s) => s.source === "builtin");
                      return (
                        <>
                          {customStrats.length > 0 && (
                            <optgroup label="★ Saved Custom Strategies" className="bg-[#0D0A18]">
                              {customStrats.map((s) => (
                                <option key={s.name} value={s.name} className="bg-[#0D0A18]">
                                  ★ {s.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Built-in Strategies" className="bg-[#0D0A18]">
                            {builtinStrats.map((s) => (
                              <option key={s.name} value={s.name} className="bg-[#0D0A18]">
                                {s.name}
                              </option>
                            ))}
                          </optgroup>
                        </>
                      );
                    })()}
                  </select>
                </div>
              </div>

              {/* Saved Custom Strategies Quick-Select Shelf */}
              {(() => {
                const customStrats = (config?.strategies ?? []).filter(
                  (s) => s.source !== "builtin"
                );
                if (customStrats.length === 0) return null;
                return (
                  <div className="rounded-2xl border border-violet-300/20 bg-violet-500/[0.06] p-3">
                    <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-violet-200 uppercase">
                      <span>My Saved Strategies</span>
                      <span className="rounded-full bg-violet-400/20 px-2 py-0.5 text-[9px]">
                        {customStrats.length} Stored
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {customStrats.map((s) => {
                        const active = strategyName === s.name;
                        return (
                          <button
                            key={s.name}
                            type="button"
                            title={s.description || s.name}
                            onClick={() => setStrategyName(s.name)}
                            className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition ${
                              active
                                ? "border-emerald-300/60 bg-emerald-400/20 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.28)]"
                                : "border-white/12 bg-black/40 text-zinc-300 hover:border-violet-300/45 hover:text-white"
                            }`}
                          >
                            ★ {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* CFD Leverage, SimBroker Costs & Institutional Risk Card */}
          <div className="liquid-glass rounded-[28px] p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-500/15 text-sky-200">
                  <AnimatedShield size={15} />
                </span>
                <span>Leverage &amp; Risk</span>
              </div>
              <span className="rounded-full bg-violet-400/20 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
                1:{leverage} CFD
              </span>
            </div>

            {/* CFD Leverage Selector Pills */}
            <div className="mb-3.5">
              <label className="mb-1.5 block font-mono text-[10px] text-zinc-400 uppercase">
                CFD Leverage
              </label>
              <div className="grid grid-cols-4 gap-1">
                {LEVERAGE_OPTIONS.slice(0, 4).map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => setLeverage(lev)}
                    className={`rounded-full border py-1 font-mono text-[10px] font-semibold transition ${
                      leverage === lev
                        ? "border-violet-300 bg-violet-500/30 text-white"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                    }`}
                  >
                    1:{lev}
                  </button>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {LEVERAGE_OPTIONS.slice(4).map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => setLeverage(lev)}
                    className={`rounded-full border py-1 font-mono text-[10px] font-semibold transition ${
                      leverage === lev
                        ? "border-violet-300 bg-violet-500/30 text-white"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                    }`}
                  >
                    1:{lev}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Spread (bps)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={spreadBps}
                  onChange={(e) => setSpreadBps(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Slip (bps)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={slippageBps}
                  onChange={(e) => setSlippageBps(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Comm ($/lot)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="20"
                  value={commissionPerLot}
                  onChange={(e) => setCommissionPerLot(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Comm (bps)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="5"
                  value={commissionBps}
                  onChange={(e) => setCommissionBps(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Risk / Trade %</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="2"
                  value={riskPerTradePct}
                  onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Daily Lockout %</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="25"
                  value={dailyLockoutPct}
                  onChange={(e) => setDailyLockoutPct(Number(e.target.value))}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Max Overall DD %</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="80"
                  placeholder="Off"
                  value={maxOverallDdPct}
                  onChange={(e) => setMaxOverallDdPct(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Max Trades / Day</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Unlimited"
                  value={maxDailyTrades}
                  onChange={(e) => setMaxDailyTrades(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Max Lot Cap</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.01"
                  placeholder="Margin cap"
                  value={maxLotSize}
                  onChange={(e) => setMaxLotSize(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-zinc-100 tabular-nums outline-none focus:border-violet-300/50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] text-zinc-500">Daily DD Basis</label>
                <select
                  value={dailyBasis}
                  onChange={(e) => setDailyBasis(e.target.value as "equity" | "balance")}
                  className="w-full rounded-2xl border border-white/10 bg-black/45 px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-violet-300/50"
                >
                  <option value="equity" className="bg-[#0D0A18]">Equity</option>
                  <option value="balance" className="bg-[#0D0A18]">Balance</option>
                </select>
              </div>
            </div>

            <div className="mt-3.5 space-y-2 border-t border-white/8 pt-3 text-xs text-zinc-300">
              <label className="flex cursor-pointer items-center justify-between">
                <span>Trailing Overall Drawdown</span>
                <input
                  type="checkbox"
                  checked={trailingDrawdown}
                  onChange={(e) => setTrailingDrawdown(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Overnight Rollover Swap</span>
                <input
                  type="checkbox"
                  checked={swapEnabled}
                  onChange={(e) => setSwapEnabled(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>IANA Session Filter</span>
                <input
                  type="checkbox"
                  checked={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Offline Synthetic Dry-Run</span>
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="h-3.5 w-3.5 accent-amber-300"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={runningAction !== null}
                onClick={() => void runBacktestWithStrategy()}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.45)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {runningAction === "backtest" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-white" />
                )}
                <span>{runningAction === "backtest" ? "Running Backtest…" : "Run Backtest"}</span>
              </button>

              <button
                type="button"
                disabled={runningAction !== null}
                onClick={() => void handleRunWalkForward()}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-violet-300/50 hover:bg-violet-400/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {runningAction === "walk_forward" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5 text-violet-300" />
                )}
                <span>
                  {runningAction === "walk_forward" ? "Running Walk-Forward…" : "Run Walk-Forward"}
                </span>
              </button>
            </div>
          </div>

          {/* Saved Runs List */}
          <div className="liquid-glass rounded-[28px] p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-300/30 bg-emerald-500/15 text-emerald-200">
                  <AnimatedHistory size={15} />
                </span>
                <span>Saved Runs</span>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-400">
                {runs.length}
              </span>
            </div>

            {runs.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-500">
                No runs saved yet. Click <span className="text-white">Run Backtest</span> to begin.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {runs.map((r) => {
                  const active = r.run_id === selectedRunId;
                  const pos = r.metrics.total_return_pct >= 0;
                  return (
                    <button
                      key={r.run_id}
                      type="button"
                      onClick={() => void loadRunDetail(r.run_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-2xl border p-3 text-left transition ${
                        active
                          ? "border-violet-300/50 bg-violet-500/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                          : "border-white/8 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-semibold text-white">
                          {r.symbol} &bull; {r.timeframe}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                              r.run_type === "walk_forward"
                                ? "bg-violet-300/90 text-zinc-950"
                                : "bg-amber-200/90 text-zinc-950"
                            }`}
                          >
                            {r.strategy_name}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400">
                            SR {r.metrics.sharpe_ratio.toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-xl border px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums ${
                          pos
                            ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-200"
                            : "border-rose-400/30 bg-rose-500/12 text-rose-200"
                        }`}
                      >
                        {pos ? "+" : ""}
                        {r.metrics.total_return_pct.toFixed(2)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Analytics Rail: Prop Firm Lab + Walk-Forward Folds + Trade Journal */}
        <main className="min-w-0 space-y-5 lg:col-span-8">
          {/* Prop Firm Challenge Simulator & Pass-Probability Predictor */}
          <PropFirmChallengeCard
            runId={selectedRunId}
            defaultRiskPct={riskPerTradePct}
            defaultLeverage={leverage}
          />

          {/* Walk-Forward Fold Breakdown */}
          {runDetail?.metrics.folds && runDetail.metrics.folds.length > 0 && (
            <div className="liquid-glass overflow-hidden rounded-[28px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-5 py-3.5">
                <div className="text-sm font-semibold text-white">
                  Purged &amp; Embargoed Walk-Forward Folds ({runDetail.metrics.folds.length})
                </div>
                <span className="rounded-full bg-violet-300/15 px-3 py-0.5 font-mono text-[10px] text-violet-200">
                  Out-of-Sample Separate
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-white/8 bg-white/[0.02] text-[10px] text-zinc-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Fold</th>
                      <th className="px-4 py-3">Train (Purged)</th>
                      <th className="px-4 py-3">OOS Test</th>
                      <th className="px-4 py-3">Purged</th>
                      <th className="px-4 py-3">Train SR</th>
                      <th className="px-4 py-3">OOS SR</th>
                      <th className="px-4 py-3">OOS Return</th>
                      <th className="px-5 py-3">Trades</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 tabular-nums">
                    {runDetail.metrics.folds.map((f) => (
                      <tr key={f.fold_index} className="hover:bg-white/[0.03]">
                        <td className="px-5 py-3 font-semibold text-violet-300">
                          #{f.fold_index + 1}
                        </td>
                        <td className="px-4 py-3 text-zinc-400">
                          {f.train_start_utc.slice(0, 10)} &rarr; {f.train_end_utc.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-zinc-200">
                          {f.test_start_utc.slice(0, 10)} &rarr; {f.test_end_utc.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-amber-200">{f.purged_train_trades}</td>
                        <td className="px-4 py-3 text-zinc-400">
                          {f.train_metrics.sharpe_ratio.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-white">
                          {f.oos_metrics.sharpe_ratio.toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-3 font-semibold ${
                            f.oos_metrics.total_return_pct >= 0
                              ? "text-emerald-300"
                              : "text-rose-300"
                          }`}
                        >
                          {f.oos_metrics.total_return_pct >= 0 ? "+" : ""}
                          {f.oos_metrics.total_return_pct.toFixed(2)}%
                        </td>
                        <td className="px-5 py-3 text-zinc-300">{f.oos_metrics.trade_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Trade Journal Liquid Glass Table */}
          {runDetail && (
            <div id="workbench-journal" className="liquid-glass overflow-hidden rounded-[28px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-5 py-3.5">
                <div className="text-sm font-semibold text-white">
                  Trade Journal{" "}
                  <span className="font-mono text-xs text-zinc-400">
                    ({filteredTrades.length})
                  </span>
                </div>
                <div className="inline-flex rounded-full border border-white/10 bg-black/40 p-0.5 font-mono text-[11px]">
                  {(["all", "long", "short"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTradeFilter(f)}
                      className={`rounded-full px-3 py-1 uppercase transition ${
                        tradeFilter === f
                          ? "bg-white text-zinc-950 font-semibold"
                          : "text-zinc-400 hover:text-white"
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
                    <thead className="sticky top-0 border-b border-white/8 bg-[#0B0815]/95 text-[10px] text-zinc-500 uppercase backdrop-blur-md">
                      <tr>
                        <th className="px-4 py-3">ID</th>
                        <th className="px-4 py-3">Side</th>
                        <th className="px-4 py-3">Lots</th>
                        <th className="px-4 py-3">Entry (UTC)</th>
                        <th className="px-4 py-3">Exit (UTC)</th>
                        <th className="px-4 py-3">Entry Fill</th>
                        <th className="px-4 py-3">Exit Fill</th>
                        <th className="px-4 py-3">Costs</th>
                        <th className="px-4 py-3">Net P&amp;L</th>
                        <th className="px-4 py-3">Exit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6 tabular-nums">
                      {filteredTrades.map((t) => (
                        <tr key={t.trade_id} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5 text-zinc-400">{t.trade_id}</td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                t.side === "long"
                                  ? "bg-emerald-300/20 text-emerald-200"
                                  : "bg-rose-400/20 text-rose-200"
                              }`}
                            >
                              {t.side}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-zinc-200">{t.lots.toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-zinc-400">
                            {t.entry_time_utc.replace("T", " ").slice(0, 16)}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-400">
                            {t.exit_time_utc.replace("T", " ").slice(0, 16)}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-200">{t.entry_price.toFixed(4)}</td>
                          <td className="px-4 py-2.5 text-zinc-200">{t.exit_price.toFixed(4)}</td>
                          <td className="px-4 py-2.5 text-zinc-400">
                            {formatCurrency(
                              t.spread_cost_usd + t.slippage_cost_usd + t.commission_usd
                            )}
                          </td>
                          <td
                            className={`px-4 py-2.5 font-semibold ${
                              t.net_pnl_usd >= 0 ? "text-emerald-300" : "text-rose-300"
                            }`}
                          >
                            {t.net_pnl_usd >= 0 ? "+" : ""}
                            {formatCurrency(t.net_pnl_usd)}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-400">{t.exit_reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
          </div>
        </div>
      </div>
    </div>
  );
}
