"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  GitBranch,
  History,
  Loader2,
  Play,
  RefreshCw,
  Shield,
  Sliders,
} from "lucide-react";
import {
  fetchAiModels,
  fetchConfig,
  fetchHealth,
  fetchRunDetail,
  fetchRuns,
  runBacktestApi,
  runWalkForwardApi,
} from "@/lib/api";
import type {
  GroqModelStatus,
  HealthResponse,
  RunDetail,
  RunListItem,
  Timeframe,
  WorkbenchConfig,
} from "@/lib/types";
import GroqStrategyStudio from "./GroqStrategyStudio";
import LiquidBackdrop from "./LiquidBackdrop";
import PropFirmChallengeCard from "./PropFirmChallengeCard";
import WorkbenchCharts from "./WorkbenchCharts";

const SYMBOLS = ["XAUUSD", "GBPJPY", "USDCHF", "NQ", "S&P", "BTCUSD"] as const;
const TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];
const LEVERAGE_OPTIONS = [10, 20, 30, 50, 100, 200, 500] as const;

type NavSection = "agent" | "overview" | "charts" | "propfirm" | "journal";

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(v);
}

export default function WorkbenchView() {
  const searchParams = useSearchParams();
  const [activeNav, setActiveNav] = useState<NavSection>("agent");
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
  const [tradeFilter, setTradeFilter] = useState<"all" | "long" | "short">("all");

  const jumpToSection = (section: NavSection) => {
    setActiveNav(section);
    if (section === "agent") setAiBuilderExpanded(true);
    const idMap: Record<NavSection, string> = {
      agent: "ai-strategy-builder",
      overview: "workbench-kpis",
      charts: "workbench-charts",
      propfirm: "workbench-propfirm",
      journal: "workbench-journal",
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
    [chartFullHistory]
  );

  const refreshInitial = useCallback(async () => {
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
  }, [loadRunDetail]);

  useEffect(() => {
    void refreshInitial();
  }, [refreshInitial]);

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

  return (
    <div id="workbench-top" className="relative min-h-screen bg-[#08090a] text-[#f3f4f6]">
      <LiquidBackdrop intensity="dashboard" />

      {/* Crisp 52px Hairline Application Topbar (Linear / VoltAgent Discipline) */}
      <header className="sticky top-0 z-30 h-[52px] border-b border-[#22252b] bg-[#08090a]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1640px] items-center justify-between gap-3 px-4 sm:px-5">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-[5px] border border-[#313640] bg-[#141619] font-mono text-[11px] font-semibold text-[#f3f4f6]">
                Q
              </span>
              <span className="text-[14px] font-medium tracking-tight text-[#f3f4f6]">
                QuantBench
              </span>
            </Link>

            <nav aria-label="Dashboard sections" className="hidden items-center gap-1 md:flex">
              {(
                [
                  { id: "agent", label: "Strategy Agent" },
                  { id: "overview", label: "Metrics" },
                  { id: "charts", label: "Charts" },
                  { id: "propfirm", label: "Prop Firm" },
                  { id: "journal", label: "Journal" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => jumpToSection(tab.id)}
                  className={`rounded-[5px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    activeNav === tab.id
                      ? "bg-[#141619] text-[#f3f4f6]"
                      : "text-[#8a92a0] hover:text-[#f3f4f6]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-[5px] border border-[#22252b] bg-[#0f1012] px-2.5 py-1 font-mono text-[11px] text-[#a1a7b3]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health?.groq_configured ? "bg-[#0ecb81]" : "bg-[#f0b90b]"
                }`}
              />
              <span>{health?.groq_configured ? "Groq API Ready" : "Engine Ready"}</span>
            </div>

            <button
              type="button"
              onClick={() => void refreshInitial()}
              title="Refresh workbench state"
              aria-label="Refresh workbench state"
              className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-[#22252b] bg-[#0f1012] text-[#8a92a0] transition-colors hover:border-[#313640] hover:text-[#f3f4f6]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Top Focal AI Strategy Agent Workspace */}
      <div className="relative z-10 mx-auto max-w-[1640px] px-4 pt-4 sm:px-5">
        <GroqStrategyStudio
          groqConfigured={Boolean(health?.groq_configured)}
          defaultModel={health?.groq_default_model || "openai/gpt-oss-120b"}
          models={aiModels}
          onModelsUpdated={setAiModels}
          context={studioContext}
          onRegistered={handleStrategyRegistered}
          onAgentBacktestComplete={handleAgentBacktestComplete}
          expanded={aiBuilderExpanded}
          onToggleExpanded={() => setAiBuilderExpanded((v) => !v)}
        />
      </div>

      {/* Main 12-Column Institutional Workbench Grid */}
      <div className="relative z-10 mx-auto grid max-w-[1640px] grid-cols-1 gap-4 px-4 py-4 sm:px-5 lg:grid-cols-12">
        {/* Left Execution & Risk Rail */}
        <aside className="min-w-0 space-y-4 lg:col-span-3">
          {/* Market & Strategy Panel */}
          <div className="qb-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6]">
                <Sliders className="h-3.5 w-3.5 text-[#8a92a0]" />
                <span>Market &amp; Strategy</span>
              </div>
              <span className="font-mono text-[10px] text-[#0ecb81]">6 Live Feeds</span>
            </div>

            <div className="space-y-4 p-4">
              {/* 6-CFD Universe Selector */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#68707d]">
                  <span>Instrument</span>
                  {currentSymbolMeta && (
                    <span className="font-mono text-[#a1a7b3]">
                      {currentSymbolMeta.quote_currency} · 1:{leverage}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => handleSymbolChange(sym)}
                      className={`rounded-[5px] border py-1.5 font-mono text-[11px] font-medium transition-colors ${
                        symbol === sym
                          ? "border-[#f3f4f6] bg-[#f3f4f6] text-[#08090a]"
                          : "border-[#22252b] bg-[#141619] text-[#a1a7b3] hover:border-[#313640] hover:text-[#f3f4f6]"
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5-Timeframe Selector */}
              <div>
                <div className="mb-1.5 text-[11px] text-[#68707d]">Strategy Timeframe</div>
                <div className="grid grid-cols-5 gap-1 rounded-[6px] border border-[#22252b] bg-[#141619] p-0.5">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => setTimeframe(tf.id)}
                      className={`rounded-[4px] py-1 font-mono text-[11px] transition-colors ${
                        timeframe === tf.id
                          ? "bg-[#f3f4f6] font-medium text-[#08090a]"
                          : "text-[#8a92a0] hover:text-[#f3f4f6]"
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
                  <label className="mb-1 block text-[11px] text-[#68707d]">Lookback</label>
                  <select
                    value={lookbackDays}
                    onChange={(e) => setLookbackDays(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px]"
                  >
                    <option value={725} className="bg-[#0f1012]">2Y Full (725d)</option>
                    <option value={365} className="bg-[#0f1012]">1 Year (365d)</option>
                    <option value={180} className="bg-[#0f1012]">180 Days</option>
                    <option value={90} className="bg-[#0f1012]">90 Days</option>
                    <option value={30} className="bg-[#0f1012]">30 Days</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Strategy</label>
                  <select
                    value={strategyName}
                    onChange={(e) => setStrategyName(e.target.value)}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px]"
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
                      <option key={s.name} value={s.name} className="bg-[#0f1012]">
                        {s.name} {s.source === "ollama_generated" ? "(AI)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* CFD Leverage, Costs & Risk Panel */}
          <div className="qb-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6]">
                <Shield className="h-3.5 w-3.5 text-[#8a92a0]" />
                <span>Leverage &amp; Risk</span>
              </div>
              <span className="font-mono text-[11px] text-[#a1a7b3]">1:{leverage} CFD</span>
            </div>

            <div className="space-y-3.5 p-4">
              {/* Leverage Selector */}
              <div>
                <div className="mb-1.5 text-[11px] text-[#68707d]">CFD Leverage</div>
                <div className="grid grid-cols-4 gap-1">
                  {LEVERAGE_OPTIONS.slice(0, 4).map((lev) => (
                    <button
                      key={lev}
                      type="button"
                      onClick={() => setLeverage(lev)}
                      className={`rounded-[5px] border py-1 font-mono text-[11px] transition-colors ${
                        leverage === lev
                          ? "border-[#5e6ad2] bg-[#5e6ad2]/20 text-[#f3f4f6]"
                          : "border-[#22252b] bg-[#141619] text-[#8a92a0] hover:text-[#f3f4f6]"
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
                      className={`rounded-[5px] border py-1 font-mono text-[11px] transition-colors ${
                        leverage === lev
                          ? "border-[#5e6ad2] bg-[#5e6ad2]/20 text-[#f3f4f6]"
                          : "border-[#22252b] bg-[#141619] text-[#8a92a0] hover:text-[#f3f4f6]"
                      }`}
                    >
                      1:{lev}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Spread (bps)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={spreadBps}
                    onChange={(e) => setSpreadBps(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Slippage (bps)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={slippageBps}
                    onChange={(e) => setSlippageBps(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Comm ($/lot)</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={commissionPerLot}
                    onChange={(e) => setCommissionPerLot(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Comm (bps)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={commissionBps}
                    onChange={(e) => setCommissionBps(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Risk / Trade %</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="2.0"
                    value={riskPerTradePct}
                    onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Daily Lockout %</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="20"
                    value={dailyLockoutPct}
                    onChange={(e) => setDailyLockoutPct(Number(e.target.value))}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Max Overall DD %</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="50"
                    placeholder="Off"
                    value={maxOverallDdPct}
                    onChange={(e) => setMaxOverallDdPct(e.target.value)}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums placeholder:text-[#68707d]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Max Trades / Day</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    placeholder="Unlimited"
                    value={maxDailyTrades}
                    onChange={(e) => setMaxDailyTrades(e.target.value)}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums placeholder:text-[#68707d]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Max Lot Cap</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.01"
                    placeholder="Margin cap"
                    value={maxLotSize}
                    onChange={(e) => setMaxLotSize(e.target.value)}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums placeholder:text-[#68707d]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#68707d]">Daily DD Basis</label>
                  <select
                    value={dailyBasis}
                    onChange={(e) => setDailyBasis(e.target.value as "equity" | "balance")}
                    className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px]"
                  >
                    <option value="equity" className="bg-[#0f1012]">Equity</option>
                    <option value="balance" className="bg-[#0f1012]">Balance</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 border-t border-[#22252b] pt-3 text-[12px] text-[#a1a7b3]">
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Trailing Overall Drawdown</span>
                  <input
                    type="checkbox"
                    checked={trailingDrawdown}
                    onChange={(e) => setTrailingDrawdown(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#5e6ad2]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Session / Rollover Filter</span>
                  <input
                    type="checkbox"
                    checked={sessionFilter}
                    onChange={(e) => setSessionFilter(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#5e6ad2]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Overnight Swap / Rollover</span>
                  <input
                    type="checkbox"
                    checked={swapEnabled}
                    onChange={(e) => setSwapEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#5e6ad2]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Synthetic Dry-Run</span>
                  <input
                    type="checkbox"
                    checked={dryRun}
                    onChange={(e) => setDryRun(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#f0b90b]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={runningAction !== null}
                  onClick={() => void runBacktestWithStrategy()}
                  className="flex w-full items-center justify-center gap-2 rounded-[6px] bg-[#f3f4f6] px-4 py-2 text-[13px] font-medium text-[#08090a] transition-colors hover:bg-white disabled:opacity-45"
                >
                  {runningAction === "backtest" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {runningAction === "backtest" ? "Replaying Bars…" : "Run Backtest"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={runningAction !== null}
                  onClick={() => void handleRunWalkForward()}
                  className="flex w-full items-center justify-center gap-2 rounded-[6px] border border-[#22252b] bg-[#141619] px-4 py-2 text-[12px] font-medium text-[#d0d6e0] transition-colors hover:border-[#313640] hover:text-white disabled:opacity-45"
                >
                  {runningAction === "walk_forward" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <GitBranch className="h-3.5 w-3.5 text-[#5e6ad2]" />
                  )}
                  <span>
                    {runningAction === "walk_forward"
                      ? "Validating Folds…"
                      : "Run Walk-Forward"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Dense Saved Runs Panel */}
          <div className="qb-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6]">
                <History className="h-3.5 w-3.5 text-[#8a92a0]" />
                <span>Saved Runs</span>
              </div>
              <span className="font-mono text-[11px] text-[#68707d]">{runs.length}</span>
            </div>

            {runs.length === 0 ? (
              <p className="p-4 text-center text-[12px] text-[#68707d]">
                No runs saved yet. Click Run Backtest to begin.
              </p>
            ) : (
              <div className="max-h-72 divide-y divide-[#22252b] overflow-y-auto">
                {runs.map((r) => {
                  const active = r.run_id === selectedRunId;
                  const pos = r.metrics.total_return_pct >= 0;
                  return (
                    <button
                      key={r.run_id}
                      type="button"
                      onClick={() => void loadRunDetail(r.run_id)}
                      className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                        active
                          ? "bg-[#1b1e23]"
                          : "bg-[#0f1012] hover:bg-[#141619]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[12px] font-medium text-[#f3f4f6]">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              active ? "bg-[#5e6ad2]" : "bg-[#313640]"
                            }`}
                          />
                          <span className="truncate">
                            {r.symbol} · {r.timeframe}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 pl-3.5 font-mono text-[10px] text-[#68707d]">
                          <span className="truncate">{r.strategy_name}</span>
                          <span>·</span>
                          <span>SR {r.metrics.sharpe_ratio.toFixed(2)}</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[12px] font-medium tabular-nums ${
                          pos ? "text-[#0ecb81]" : "text-[#f6465d]"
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

        {/* Main Institutional Research Canvas */}
        <main className="min-w-0 space-y-4 lg:col-span-9">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-[6px] border border-[#f6465d]/35 bg-[#f6465d]/10 px-4 py-3 text-[12px] text-[#f3f4f6]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f6465d]" />
              <div>
                <div className="font-medium text-[#f6465d]">Workbench Notice</div>
                <p className="mt-0.5 text-[#d0d6e0]">{errorMsg}</p>
              </div>
            </div>
          )}

          {bootLoading || detailLoading ? (
            <div className="qb-panel flex min-h-[520px] flex-col items-center justify-center text-[#68707d]">
              <Loader2 className="h-6 w-6 animate-spin text-[#5e6ad2]" />
              <p className="mt-3 font-mono text-[12px]">Loading Parquet bars &amp; telemetry…</p>
            </div>
          ) : !runDetail ? (
            <div className="qb-panel flex min-h-[420px] flex-col items-center justify-center p-8 text-center">
              <Activity className="h-7 w-7 text-[#313640]" />
              <h2 className="mt-3 text-[16px] font-medium text-[#f3f4f6]">No Backtest Selected</h2>
              <p className="mt-1.5 max-w-md text-[13px] text-[#8a92a0]">
                Ask the Strategy Agent above to design and backtest a strategy, or click{" "}
                <strong className="text-[#f3f4f6]">Run Backtest</strong> on the left rail.
              </p>
            </div>
          ) : (
            <>
              {/* Unified Hairline-Divided KPI Bar (Linear / Bloomberg Style) */}
              <div id="workbench-kpis" className="qb-panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252b] bg-[#141619] px-4 py-2 font-mono text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#f3f4f6]">{runDetail.run_id}</span>
                    <span className="rounded-[4px] border border-[#22252b] bg-[#0f1012] px-1.5 py-0.5 text-[10px] text-[#a1a7b3] uppercase">
                      {runDetail.metadata.run_type}
                    </span>
                    <span
                      className={`rounded-[4px] border px-1.5 py-0.5 text-[10px] uppercase ${
                        runDetail.metadata.data_source.startsWith("massive_")
                          ? "border-[#0ecb81]/25 bg-[#0ecb81]/10 text-[#0ecb81]"
                          : "border-[#f0b90b]/30 bg-[#f0b90b]/10 text-[#f0b90b]"
                      }`}
                    >
                      {runDetail.metadata.data_source}
                    </span>
                    {runDetail.metrics.leverage_used !== undefined && (
                      <span className="text-[#a1a7b3]">
                        1:{runDetail.metrics.leverage_used} Leverage
                      </span>
                    )}
                  </div>
                  <div className="text-[#68707d]">
                    Peak Margin {(runDetail.metrics.peak_margin_used_pct ?? 0).toFixed(1)}% ·
                    SHA {runDetail.metadata.git_sha.slice(0, 7)}
                  </div>
                </div>

                <div className="grid grid-cols-2 divide-x divide-y divide-[#22252b] sm:grid-cols-5 sm:divide-y-0">
                  <div className="p-4">
                    <div className="text-[11px] font-medium text-[#68707d]">Final Equity</div>
                    <div className="mt-1 font-mono text-[20px] font-medium text-[#f3f4f6] tabular-nums">
                      {formatCurrency(runDetail.metrics.final_equity_usd)}
                    </div>
                    <div
                      className={`mt-1 font-mono text-[11px] tabular-nums ${
                        runDetail.metrics.total_return_pct >= 0
                          ? "text-[#0ecb81]"
                          : "text-[#f6465d]"
                      }`}
                    >
                      {runDetail.metrics.total_return_pct >= 0 ? "+" : ""}
                      {runDetail.metrics.total_return_pct.toFixed(2)}% net return
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="text-[11px] font-medium text-[#68707d]">Sharpe Ratio</div>
                    <div className="mt-1 font-mono text-[20px] font-medium text-[#f3f4f6] tabular-nums">
                      {runDetail.metrics.sharpe_ratio.toFixed(2)}
                    </div>
                    <div className="mt-1 text-[11px] text-[#68707d]">Annualized daily</div>
                  </div>

                  <div className="p-4">
                    <div className="text-[11px] font-medium text-[#68707d]">Profit Factor</div>
                    <div className="mt-1 font-mono text-[20px] font-medium text-[#f3f4f6] tabular-nums">
                      {runDetail.metrics.profit_factor.toFixed(2)}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#a1a7b3] tabular-nums">
                      Win rate {runDetail.metrics.win_rate_pct.toFixed(1)}%
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="text-[11px] font-medium text-[#68707d]">Max Drawdown</div>
                    <div className="mt-1 font-mono text-[20px] font-medium text-[#f6465d] tabular-nums">
                      -{Math.abs(runDetail.metrics.max_drawdown_pct).toFixed(2)}%
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#68707d] tabular-nums">
                      Daily -{Math.abs(runDetail.metrics.max_daily_loss_pct_observed ?? 0).toFixed(2)}% ·{" "}
                      {runDetail.metrics.daily_lockout_triggers} lockouts
                    </div>
                  </div>

                  <div className="col-span-2 p-4 sm:col-span-1">
                    <div className="text-[11px] font-medium text-[#68707d]">Executed Trades</div>
                    <div className="mt-1 font-mono text-[20px] font-medium text-[#f3f4f6] tabular-nums">
                      {runDetail.metrics.trade_count}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#68707d] tabular-nums">
                      Spd {formatCurrency(runDetail.metrics.total_spread_cost_usd)} · Comm{" "}
                      {formatCurrency(runDetail.metrics.total_commission_usd)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Commanding 520px Full-Width Chart */}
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
              />
            </>
          )}

          {/* Prop Firm Challenge Simulator */}
          <PropFirmChallengeCard
            runId={selectedRunId}
            defaultRiskPct={riskPerTradePct}
            defaultLeverage={leverage}
          />

          {/* Walk-Forward Fold Breakdown */}
          {runDetail?.metrics.folds && runDetail.metrics.folds.length > 0 && (
            <div className="qb-panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6]">
                  <GitBranch className="h-3.5 w-3.5 text-[#5e6ad2]" />
                  <span>Purged Walk-Forward Folds (Out-of-Sample)</span>
                </div>
                <span className="font-mono text-[11px] text-[#68707d]">
                  {runDetail.metrics.folds.length} folds
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left font-mono text-[11px]">
                  <thead className="border-b border-[#22252b] bg-[#141619] text-[10px] text-[#68707d] uppercase">
                    <tr>
                      <th className="px-4 py-2">Fold</th>
                      <th className="px-4 py-2">Train Window</th>
                      <th className="px-4 py-2">OOS Test Window</th>
                      <th className="px-4 py-2 text-right">OOS Return</th>
                      <th className="px-4 py-2 text-right">OOS Sharpe</th>
                      <th className="px-4 py-2 text-right">Trades</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#22252b]">
                    {runDetail.metrics.folds.map((f) => (
                      <tr key={f.fold_index} className="hover:bg-[#141619]">
                        <td className="px-4 py-2 text-[#f3f4f6]">#{f.fold_index}</td>
                        <td className="px-4 py-2 text-[#8a92a0]">
                          {f.train_start_utc.slice(0, 10)} → {f.train_end_utc.slice(0, 10)}
                        </td>
                        <td className="px-4 py-2 text-[#a1a7b3]">
                          {f.test_start_utc.slice(0, 10)} → {f.test_end_utc.slice(0, 10)}
                        </td>
                        <td
                          className={`px-4 py-2 text-right tabular-nums ${
                            f.oos_metrics.total_return_pct >= 0
                              ? "text-[#0ecb81]"
                              : "text-[#f6465d]"
                          }`}
                        >
                          {f.oos_metrics.total_return_pct >= 0 ? "+" : ""}
                          {f.oos_metrics.total_return_pct.toFixed(2)}%
                        </td>
                        <td className="px-4 py-2 text-right text-[#f3f4f6] tabular-nums">
                          {f.oos_metrics.sharpe_ratio.toFixed(2)}
                        </td>
                        <td className="px-4 py-2 text-right text-[#a1a7b3] tabular-nums">
                          {f.oos_metrics.trade_count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Institutional Trade Journal Table */}
          {runDetail && (
            <div id="workbench-journal" className="qb-panel min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[#f3f4f6]">Trade Journal</span>
                  <span className="font-mono text-[11px] text-[#68707d]">
                    {filteredTrades.length} fills
                  </span>
                </div>
                <div className="inline-flex items-center rounded-[6px] border border-[#22252b] bg-[#0f1012] p-0.5 font-mono text-[11px]">
                  {(["all", "long", "short"] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setTradeFilter(side)}
                      className={`rounded-[4px] px-2.5 py-0.5 capitalize transition-colors ${
                        tradeFilter === side
                          ? "bg-[#f3f4f6] font-medium text-[#08090a]"
                          : "text-[#8a92a0] hover:text-[#f3f4f6]"
                      }`}
                    >
                      {side}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTrades.length === 0 ? (
                <div className="p-8 text-center text-[12px] text-[#68707d]">
                  No trades recorded for this filter.
                </div>
              ) : (
                <div className="max-h-96 overflow-auto">
                  <table className="w-full min-w-[780px] text-left font-mono text-[11px]">
                    <thead className="sticky top-0 border-b border-[#22252b] bg-[#141619] text-[10px] text-[#68707d] uppercase">
                      <tr>
                        <th className="px-4 py-2.5">ID</th>
                        <th className="px-4 py-2.5">Side</th>
                        <th className="px-4 py-2.5">Entry (UTC)</th>
                        <th className="px-4 py-2.5">Exit (UTC)</th>
                        <th className="px-4 py-2.5 text-right">Lots</th>
                        <th className="px-4 py-2.5 text-right">Entry</th>
                        <th className="px-4 py-2.5 text-right">Exit</th>
                        <th className="px-4 py-2.5 text-right">Costs</th>
                        <th className="px-4 py-2.5 text-right">Net P&amp;L</th>
                        <th className="px-4 py-2.5">Exit Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#22252b]">
                      {filteredTrades.slice(0, 200).map((t) => {
                        const win = t.net_pnl_usd >= 0;
                        const totalCost =
                          t.spread_cost_usd + t.slippage_cost_usd + t.commission_usd + t.swap_usd;
                        return (
                          <tr key={t.trade_id} className="hover:bg-[#141619]">
                            <td className="px-4 py-2 text-[#68707d]">{t.trade_id}</td>
                            <td className="px-4 py-2">
                              <span
                                className={`rounded-[3px] px-1.5 py-0.5 text-[10px] uppercase ${
                                  t.side === "long"
                                    ? "bg-[#0ecb81]/12 text-[#0ecb81]"
                                    : "bg-[#f6465d]/12 text-[#f6465d]"
                                }`}
                              >
                                {t.side}
                              </span>
                            </td>
                            <td className="px-4 py-2 text-[#a1a7b3] tabular-nums">
                              {t.entry_time_utc.replace("T", " ").slice(0, 16)}
                            </td>
                            <td className="px-4 py-2 text-[#a1a7b3] tabular-nums">
                              {t.exit_time_utc.replace("T", " ").slice(0, 16)}
                            </td>
                            <td className="px-4 py-2 text-right text-[#f3f4f6] tabular-nums">
                              {t.lots.toFixed(2)}
                            </td>
                            <td className="px-4 py-2 text-right text-[#d0d6e0] tabular-nums">
                              {t.entry_price.toFixed(4)}
                            </td>
                            <td className="px-4 py-2 text-right text-[#d0d6e0] tabular-nums">
                              {t.exit_price.toFixed(4)}
                            </td>
                            <td className="px-4 py-2 text-right text-[#68707d] tabular-nums">
                              {formatCurrency(totalCost)}
                            </td>
                            <td
                              className={`px-4 py-2 text-right font-medium tabular-nums ${
                                win ? "text-[#0ecb81]" : "text-[#f6465d]"
                              }`}
                            >
                              {win ? "+" : ""}
                              {formatCurrency(t.net_pnl_usd)}
                            </td>
                            <td className="px-4 py-2 text-[#8a92a0]">{t.exit_reason}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
