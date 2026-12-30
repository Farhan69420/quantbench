"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  Code2,
  FastForward,
  GitCommitHorizontal,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  SkipBack,
  SkipForward,
  Sparkles,
  StepBack,
  StepForward,
  TrendingUp,
} from "lucide-react";
import {
  AnimatedArrowDownRight,
  AnimatedArrowUpRight,
  AnimatedCrosshair,
  AnimatedEye,
  AnimatedEyeOff,
  AnimatedMaximize,
  AnimatedMinimize,
  AnimatedMinus,
  AnimatedPenTool,
  AnimatedSquare,
  AnimatedTrash,
  AnimatedUndo,
} from "@/components/animate-ui/icons";
import {
  computeBollingerBands,
  computeEMA,
  computeVWAP,
} from "@/lib/indicators";
import type { PineExecutionResult } from "@/lib/pineEngine";
import type { BarPoint, EquityPoint, Timeframe, TradeRow } from "@/lib/types";
import PineScriptEditor from "./PineScriptEditor";

const CHART_TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

const REPLAY_SPEEDS = [1, 2, 5, 10, 25] as const;

type DrawTool =
  | "cursor"
  | "trendline"
  | "ray"
  | "hline"
  | "vline"
  | "fib"
  | "zone"
  | "measure"
  | "long"
  | "short";

interface AnchorPoint {
  time: number;
  price: number;
}

type ChartDrawing =
  | { id: string; kind: "trendline"; a: AnchorPoint; b: AnchorPoint }
  | { id: string; kind: "ray"; a: AnchorPoint; b: AnchorPoint }
  | { id: string; kind: "hline"; price: number }
  | { id: string; kind: "vline"; time: number }
  | { id: string; kind: "fib"; a: AnchorPoint; b: AnchorPoint }
  | { id: string; kind: "zone"; a: AnchorPoint; b: AnchorPoint }
  | { id: string; kind: "measure"; a: AnchorPoint; b: AnchorPoint }
  | {
      id: string;
      kind: "long" | "short";
      entryTime: number;
      endTime: number;
      entryPrice: number;
      targetPrice: number;
      stopPrice: number;
    };

interface DragHandleState {
  drawingId: string;
  handle: "entry" | "target" | "stop" | "end";
}

interface IndicatorConfig {
  ema20: boolean;
  ema50: boolean;
  ema200: boolean;
  vwap: boolean;
  bb20: boolean;
}

interface WorkbenchChartsProps {
  symbol: string;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  fullHistory: boolean;
  onToggleFullHistory: (full: boolean) => void;
  switchingTimeframe?: boolean;
  bars: BarPoint[];
  barsDownsampled: boolean;
  originalBarCount: number;
  equityCurve: EquityPoint[];
  trades: TradeRow[];
  dataSource: string;
  initialBalanceUsd?: number;
  riskPerTradePct?: number;
  spreadBps?: number;
  onSendPineToAi?: (pineCode: string, scriptName: string) => void;
}

const FIB_LEVELS: Array<{ ratio: number; label: string; color: string; bg: string }> = [
  { ratio: 0, label: "0%", color: "#A1A1AA", bg: "rgba(161,161,170,0.06)" },
  { ratio: 0.236, label: "23.6%", color: "#FB7185", bg: "rgba(251,113,133,0.07)" },
  { ratio: 0.382, label: "38.2%", color: "#FBBF24", bg: "rgba(251,191,36,0.08)" },
  { ratio: 0.5, label: "50%", color: "#34D399", bg: "rgba(52,211,153,0.09)" },
  { ratio: 0.618, label: "61.8%", color: "#38BDF8", bg: "rgba(56,189,248,0.10)" },
  { ratio: 0.786, label: "78.6%", color: "#A78BFA", bg: "rgba(167,139,250,0.08)" },
  { ratio: 1, label: "100%", color: "#E4E4E7", bg: "rgba(228,228,231,0.05)" },
];

function formatDateSpan(bars: BarPoint[]): string | null {
  const first = bars[0];
  const last = bars[bars.length - 1];
  if (!first || !last) return null;
  const fmt = new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${fmt.format(new Date(first.time * 1000))} – ${fmt.format(new Date(last.time * 1000))}`;
}

function formatUtcTimestamp(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function formatUsd(v: number, signed = false): string {
  const abs = Math.abs(v);
  const str = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(abs);
  if (!signed) return v < 0 ? `-${str}` : str;
  return v >= 0 ? `+${str}` : `-${str}`;
}

function snapToNearestBarTime(targetUnix: number, barTimes: number[]): number | null {
  if (barTimes.length === 0) return null;
  let lo = 0;
  let hi = barTimes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const val = barTimes[mid];
    if (val !== undefined && val < targetUnix) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const cand = barTimes[lo];
  if (cand === undefined) return null;
  if (lo > 0) {
    const prev = barTimes[lo - 1];
    if (prev !== undefined && Math.abs(prev - targetUnix) < Math.abs(cand - targetUnix)) {
      return prev;
    }
  }
  return cand;
}

function formatPriceLabel(p: number): string {
  if (Math.abs(p) >= 1000) return p.toFixed(2);
  if (Math.abs(p) >= 10) return p.toFixed(3);
  return p.toFixed(5);
}

/**
 * Compute live floating (unrealized) USD PnL for an open trade at currentBar.close.
 * Uses the trade's exact dollar-per-point conversion factor so FX/gold/indices/crypto match SimBroker.
 */
function estimateLiveFloatingPnl(trade: TradeRow, currentPrice: number): number {
  const dir = trade.side === "long" ? 1 : -1;
  const actualMove = trade.exit_mid - trade.entry_mid;
  let usdPerPoint = 0;
  if (Math.abs(actualMove) > 1e-9 && Math.abs(trade.gross_pnl_usd) > 1e-6) {
    usdPerPoint = Math.abs(trade.gross_pnl_usd / actualMove);
  } else {
    // Fallback if trade exited flat at exact entry price
    const slDist = Math.abs(trade.entry_mid - trade.stop_loss);
    usdPerPoint = slDist > 0 ? 1000 / slDist : trade.lots * 100;
  }
  const liveGross = dir * (currentPrice - trade.entry_mid) * usdPerPoint;
  const entryCosts = (trade.spread_cost_usd + trade.slippage_cost_usd + trade.commission_usd) * 0.5;
  return liveGross - entryCosts;
}

export default function WorkbenchCharts({
  symbol,
  timeframe,
  onChangeTimeframe,
  fullHistory,
  onToggleFullHistory,
  switchingTimeframe = false,
  bars,
  barsDownsampled,
  originalBarCount,
  equityCurve,
  trades,
  dataSource,
  initialBalanceUsd = 100000,
  riskPerTradePct = 1.0,
  spreadBps = 1.5,
  onSendPineToAi,
}: WorkbenchChartsProps) {
  const priceRef = useRef<HTMLDivElement | null>(null);
  const equityRef = useRef<HTMLDivElement | null>(null);
  const ddRef = useRef<HTMLDivElement | null>(null);

  const priceChartRef = useRef<IChartApi | null>(null);
  const equityChartRef = useRef<IChartApi | null>(null);
  const ddChartRef = useRef<IChartApi | null>(null);

  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const equitySeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const ddSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  // Built-in indicator series refs (no chart recreate needed when toggling or replaying!)
  const ema20SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbUpperSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowerSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  // Dynamic Pine Script plot line series refs & active replay open-position price lines
  const pineSeriesRefs = useRef<ISeriesApi<"Line">[]>([]);
  const openPosPriceLinesRef = useRef<IPriceLine[]>([]);

  // TradingView-style interactive controls
  const [expanded, setExpanded] = useState<boolean>(false);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [pendingPoint, setPendingPoint] = useState<AnchorPoint | null>(null);
  const [hoverPoint, setHoverPoint] = useState<AnchorPoint | null>(null);
  const [dragHandle, setDragHandle] = useState<DragHandleState | null>(null);
  const [, setRenderTick] = useState<number>(0);

  // Technical Indicators (EMA 20 & VWAP enabled cleanly on load for instant quant clarity)
  const [indicators, setIndicators] = useState<IndicatorConfig>({
    ema20: true,
    ema50: false,
    ema200: false,
    vwap: true,
    bb20: false,
  });

  // Pine Script v5 Editor State
  const [pineEditorOpen, setPineEditorOpen] = useState<boolean>(false);
  const [pineResult, setPineResult] = useState<PineExecutionResult | null>(null);

  // Bar Replay State (Candle-by-Candle Backtest Playback + Live PnL)
  const [replayMode, setReplayMode] = useState<boolean>(false);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(5);
  const [replayIndex, setReplayIndex] = useState<number>(0);

  // Active trades & equity curve source (either Backend SimBroker Run or Live Pine Script Simulation)
  const activeTrades = useMemo(
    () => (pineResult ? pineResult.trades : trades),
    [pineResult, trades]
  );
  const activeEquityCurve = useMemo(
    () => (pineResult && pineResult.equityCurve.length > 0 ? pineResult.equityCurve : equityCurve),
    [pineResult, equityCurve]
  );
  const activeInitialBalance = useMemo(() => {
    if (pineResult) return pineResult.summary.initialBalanceUsd;
    if (equityCurve[0]?.balance) return equityCurve[0].balance;
    return initialBalanceUsd;
  }, [pineResult, equityCurve, initialBalanceUsd]);

  const triggerOverlaySync = useCallback(() => {
    setRenderTick((t) => (t + 1) % 1_000_000);
  }, []);

  // Reset drawings & pine overlay when switching symbol
  useEffect(() => {
    setDrawings([]);
    setPendingPoint(null);
    setPineResult(null);
  }, [symbol]);

  // Reset replay index safely whenever bar dataset changes
  useEffect(() => {
    setReplayPlaying(false);
    if (bars.length > 0) {
      setReplayIndex(bars.length - 1);
    } else {
      setReplayIndex(0);
    }
  }, [bars]);

  // Precompute all indicator series once per bar array so replay slicing is O(1) fast!
  const indicatorData = useMemo(() => {
    if (bars.length === 0) {
      return { ema20: [], ema50: [], ema200: [], vwap: [], bbUpper: [], bbLower: [] };
    }
    const bb = computeBollingerBands(bars, 20, 2);
    return {
      ema20: computeEMA(bars, 20),
      ema50: computeEMA(bars, 50),
      ema200: computeEMA(bars, 200),
      vwap: computeVWAP(bars),
      bbUpper: bb.upper,
      bbLower: bb.lower,
    };
  }, [bars]);

  // Visible bars (all bars normally, or sliced up to replayIndex during Bar Replay!)
  const visibleBars = useMemo(() => {
    if (!replayMode || bars.length === 0) return bars;
    const clamped = Math.max(0, Math.min(bars.length - 1, replayIndex));
    return bars.slice(0, clamped + 1);
  }, [bars, replayMode, replayIndex]);

  const currentReplayBar = visibleBars[visibleBars.length - 1] ?? null;

  // Smart helper: find bar index shortly before first trade when starting Bar Replay
  const computeSmartReplayStart = useCallback((): number => {
    if (bars.length === 0) return 0;
    const firstTrade = activeTrades[0];
    if (firstTrade) {
      const idx = bars.findIndex((b) => b.time >= firstTrade.entry_unix);
      if (idx > 0) return Math.max(0, idx - 18);
    }
    return Math.min(bars.length - 1, Math.max(15, Math.floor(bars.length * 0.15)));
  }, [bars, activeTrades]);

  const toggleReplayMode = () => {
    if (!replayMode) {
      setReplayMode(true);
      setReplayPlaying(false);
      setReplayIndex(computeSmartReplayStart());
    } else {
      setReplayPlaying(false);
      setReplayMode(false);
      if (bars.length > 0) setReplayIndex(bars.length - 1);
    }
  };

  const jumpToNextTrade = () => {
    if (bars.length === 0 || activeTrades.length === 0) return;
    const curTime = bars[Math.min(replayIndex, bars.length - 1)]?.time ?? 0;
    const nextTrade = activeTrades.find((t) => t.entry_unix > curTime);
    if (!nextTrade) {
      setReplayIndex(bars.length - 1);
      return;
    }
    const idx = bars.findIndex((b) => b.time >= nextTrade.entry_unix);
    if (idx >= 0) {
      setReplayPlaying(false);
      setReplayIndex(Math.max(0, idx - 2));
    }
  };

  const jumpToPrevTrade = () => {
    if (bars.length === 0 || activeTrades.length === 0) return;
    const curTime = bars[Math.min(replayIndex, bars.length - 1)]?.time ?? 0;
    const prevTrades = activeTrades.filter((t) => t.entry_unix < curTime - 1);
    const prevTrade = prevTrades[prevTrades.length - 1];
    if (!prevTrade) {
      setReplayIndex(0);
      return;
    }
    const idx = bars.findIndex((b) => b.time >= prevTrade.entry_unix);
    if (idx >= 0) {
      setReplayPlaying(false);
      setReplayIndex(Math.max(0, idx - 2));
    }
  };

  // Playback interval timer when replayPlaying is true
  useEffect(() => {
    if (!replayMode || !replayPlaying || bars.length === 0) return;
    const msPerBar = Math.max(35, Math.round(520 / replaySpeed));
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= bars.length - 1) {
          setReplayPlaying(false);
          return bars.length - 1;
        }
        return prev + 1;
      });
    }, msPerBar);
    return () => window.clearInterval(timer);
  }, [replayMode, replayPlaying, replaySpeed, bars.length]);

  // Compute live Replay Telemetry (Realized PnL, Floating PnL, Open Trade, Live Equity, Closed Trades)
  const replayStats = useMemo(() => {
    if (!currentReplayBar) {
      return {
        openTrade: null as TradeRow | null,
        closedTrades: [] as TradeRow[],
        realizedPnl: 0,
        floatingPnl: 0,
        liveEquity: activeInitialBalance,
        liveReturnPct: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        liveRMultiple: 0,
      };
    }

    const curTime = currentReplayBar.time;
    const closedTrades: TradeRow[] = [];
    let openTrade: TradeRow | null = null;

    for (const t of activeTrades) {
      if (t.exit_unix <= curTime) {
        closedTrades.push(t);
      } else if (t.entry_unix <= curTime && t.exit_unix > curTime) {
        openTrade = t;
      }
    }

    const realizedPnl = closedTrades.reduce((acc, t) => acc + t.net_pnl_usd, 0);
    const floatingPnl = openTrade
      ? estimateLiveFloatingPnl(openTrade, currentReplayBar.close)
      : 0;

    let liveRMultiple = 0;
    if (openTrade) {
      const riskDist = Math.abs(openTrade.entry_mid - openTrade.stop_loss);
      if (riskDist > 0) {
        const dir = openTrade.side === "long" ? 1 : -1;
        liveRMultiple = (dir * (currentReplayBar.close - openTrade.entry_mid)) / riskDist;
      }
    }

    const liveEquity = activeInitialBalance + realizedPnl + floatingPnl;
    const liveReturnPct =
      activeInitialBalance > 0
        ? ((liveEquity - activeInitialBalance) / activeInitialBalance) * 100
        : 0;
    const wins = closedTrades.filter((t) => t.net_pnl_usd > 0).length;
    const losses = closedTrades.length - wins;
    const winRate = closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;

    return {
      openTrade,
      closedTrades,
      realizedPnl,
      floatingPnl,
      liveEquity,
      liveReturnPct,
      wins,
      losses,
      winRate,
      liveRMultiple,
    };
  }, [activeTrades, currentReplayBar, activeInitialBalance]);

  // Escape exits fullscreen expand OR cancels active drawing tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pendingPoint) {
          setPendingPoint(null);
        } else if (activeTool !== "cursor") {
          setActiveTool("cursor");
        } else if (expanded) {
          setExpanded(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTool, expanded, pendingPoint]);

  // Lock body scroll when chart is expanded fullscreen
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  // Larger commanding default chart height (640px normal, full viewport height when expanded)
  const getChartHeight = useCallback(() => {
    if (!expanded) return 640;
    if (typeof window === "undefined") return 780;
    return Math.max(580, window.innerHeight - (replayMode ? 220 : 145));
  }, [expanded, replayMode]);

  // 1. Initialize Lightweight Charts ONCE per (bars, timeframe) dataset — zero flicker during replay!
  useEffect(() => {
    const priceEl = priceRef.current;
    const equityEl = equityRef.current;
    const ddEl = ddRef.current;
    if (!priceEl || !equityEl || !ddEl || bars.length === 0) return;

    const baseChartOptions = {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#A1A1AA",
        fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.035)" },
        horzLines: { color: "rgba(255, 255, 255, 0.035)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(167, 139, 250, 0.5)", labelBackgroundColor: "#191529" },
        horzLine: { color: "rgba(167, 139, 250, 0.5)", labelBackgroundColor: "#191529" },
      },
      rightPriceScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
      },
      timeScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        timeVisible: timeframe !== "1d",
        secondsVisible: false,
        fixLeftEdge: true,
        fixRightEdge: false,
        rightOffset: 8,
      },
    };

    const priceChart = createChart(priceEl, {
      ...baseChartOptions,
      width: priceEl.clientWidth,
      height: getChartHeight(),
    });
    priceChartRef.current = priceChart;

    const equityChart = createChart(equityEl, {
      ...baseChartOptions,
      width: equityEl.clientWidth,
      height: 220,
    });
    equityChartRef.current = equityChart;

    const ddChart = createChart(ddEl, {
      ...baseChartOptions,
      width: ddEl.clientWidth,
      height: 220,
    });
    ddChartRef.current = ddChart;

    const candleSeries = priceChart.addSeries(CandlestickSeries, {
      upColor: "#34D399",
      downColor: "#FB7185",
      borderVisible: false,
      wickUpColor: "#34D399",
      wickDownColor: "#FB7185",
    });
    candleSeriesRef.current = candleSeries;

    const volSeries = priceChart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
    });
    volSeriesRef.current = volSeries;

    // Built-in Indicator Line Series (EMA 20 / 50 / 200, VWAP, BB 20 Upper/Lower)
    ema20SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#38BDF8",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 20",
    });
    ema50SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#FBBF24",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 50",
    });
    ema200SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#A78BFA",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 200",
    });
    vwapSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#F472B6",
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "VWAP",
    });
    bbUpperSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "rgba(45, 212, 191, 0.72)",
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "BB+",
    });
    bbLowerSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "rgba(45, 212, 191, 0.72)",
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "BB-",
    });

    const plugin = createSeriesMarkers(candleSeries, []);
    markersPluginRef.current = plugin;

    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#A78BFA",
      topColor: "rgba(167, 139, 250, 0.32)",
      bottomColor: "rgba(167, 139, 250, 0.0)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    equitySeriesRef.current = equitySeries;

    const ddSeries = ddChart.addSeries(AreaSeries, {
      lineColor: "#FB7185",
      topColor: "rgba(251, 113, 133, 0.02)",
      bottomColor: "rgba(251, 113, 133, 0.28)",
      lineWidth: 1,
      priceFormat: {
        type: "custom",
        formatter: (price: number) => `${price.toFixed(2)}%`,
      },
    });
    ddSeriesRef.current = ddSeries;

    let syncing = false;
    const charts: IChartApi[] = [priceChart, equityChart, ddChart];
    const unsubs: Array<() => void> = [];

    const syncFrom = (source: IChartApi, targets: IChartApi[]) => {
      const handler = (range: LogicalRange | null) => {
        if (syncing || !range) return;
        syncing = true;
        try {
          for (const target of targets) {
            target.timeScale().setVisibleLogicalRange(range);
          }
        } finally {
          syncing = false;
        }
        triggerOverlaySync();
      };
      source.timeScale().subscribeVisibleLogicalRangeChange(handler);
      unsubs.push(() => source.timeScale().unsubscribeVisibleLogicalRangeChange(handler));
    };

    const priceRangeHandler = () => triggerOverlaySync();
    priceChart.timeScale().subscribeVisibleLogicalRangeChange(priceRangeHandler);
    unsubs.push(() =>
      priceChart.timeScale().unsubscribeVisibleLogicalRangeChange(priceRangeHandler)
    );
    syncFrom(equityChart, [ddChart]);
    syncFrom(ddChart, [equityChart]);

    const observer = new ResizeObserver(() => {
      if (priceEl.clientWidth > 0) {
        priceChart.applyOptions({ width: priceEl.clientWidth, height: getChartHeight() });
      }
      if (equityEl.clientWidth > 0) {
        equityChart.applyOptions({ width: equityEl.clientWidth });
      }
      if (ddEl.clientWidth > 0) {
        ddChart.applyOptions({ width: ddEl.clientWidth });
      }
      triggerOverlaySync();
    });
    observer.observe(priceEl);

    return () => {
      priceChartRef.current = null;
      equityChartRef.current = null;
      ddChartRef.current = null;
      candleSeriesRef.current = null;
      volSeriesRef.current = null;
      equitySeriesRef.current = null;
      ddSeriesRef.current = null;
      markersPluginRef.current = null;
      ema20SeriesRef.current = null;
      ema50SeriesRef.current = null;
      ema200SeriesRef.current = null;
      vwapSeriesRef.current = null;
      bbUpperSeriesRef.current = null;
      bbLowerSeriesRef.current = null;
      pineSeriesRefs.current = [];
      openPosPriceLinesRef.current = [];
      observer.disconnect();
      unsubs.forEach((fn) => fn());
      charts.forEach((c) => c.remove());
    };
  }, [bars, timeframe, getChartHeight, triggerOverlaySync]);

  // 2. Sync candles, volume, indicators, Pine plots, trade markers, open-position SL/TP lines & equity curve live!
  useEffect(() => {
    const priceChart = priceChartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volSeries = volSeriesRef.current;
    const equitySeries = equitySeriesRef.current;
    const ddSeries = ddSeriesRef.current;
    const markersPlugin = markersPluginRef.current;

    if (!priceChart || !candleSeries || !volSeries || visibleBars.length === 0) return;

    const cutoffTime = visibleBars[visibleBars.length - 1]!.time;

    candleSeries.setData(
      visibleBars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    const hasVolume = visibleBars.some((b) => b.volume > 0);
    volSeries.setData(
      hasVolume
        ? visibleBars.map((b) => ({
            time: b.time as UTCTimestamp,
            value: b.volume,
            color:
              b.close >= b.open ? "rgba(52, 211, 153, 0.22)" : "rgba(251, 113, 133, 0.22)",
          }))
        : []
    );

    // Filter precomputed indicator arrays cleanly up to cutoffTime for bar-by-bar replay animation
    const sliceUpTo = <T extends { time: UTCTimestamp }>(arr: T[]): T[] =>
      replayMode ? arr.filter((p) => Number(p.time) <= cutoffTime) : arr;

    ema20SeriesRef.current?.setData(indicators.ema20 ? sliceUpTo(indicatorData.ema20) : []);
    ema50SeriesRef.current?.setData(indicators.ema50 ? sliceUpTo(indicatorData.ema50) : []);
    ema200SeriesRef.current?.setData(indicators.ema200 ? sliceUpTo(indicatorData.ema200) : []);
    vwapSeriesRef.current?.setData(indicators.vwap ? sliceUpTo(indicatorData.vwap) : []);
    bbUpperSeriesRef.current?.setData(indicators.bb20 ? sliceUpTo(indicatorData.bbUpper) : []);
    bbLowerSeriesRef.current?.setData(indicators.bb20 ? sliceUpTo(indicatorData.bbLower) : []);

    // Rebuild Pine Script plot series cleanly when pineResult changes or slices during replay
    for (const oldSeries of pineSeriesRefs.current) {
      try {
        priceChart.removeSeries(oldSeries);
      } catch {
        // ignore if already removed
      }
    }
    pineSeriesRefs.current = [];
    if (pineResult && pineResult.plots.length > 0) {
      for (const plot of pineResult.plots) {
        const ls = priceChart.addSeries(LineSeries, {
          color: plot.color,
          lineWidth: plot.lineWidth as 1 | 2 | 3 | 4,
          priceLineVisible: false,
          lastValueVisible: true,
          title: plot.title,
        });
        ls.setData(sliceUpTo(plot.points));
        pineSeriesRefs.current.push(ls);
      }
    }

    // Trade Entry/Exit Markers (only reveal trades up to cutoffTime during Bar Replay!)
    const barTimes = visibleBars.map((b) => b.time);
    const markers: SeriesMarker<Time>[] = [];
    if (showMarkers) {
      for (const t of activeTrades) {
        if (!replayMode || t.entry_unix <= cutoffTime) {
          const entryTime = snapToNearestBarTime(t.entry_unix, barTimes);
          if (entryTime !== null && (!replayMode || entryTime <= cutoffTime)) {
            markers.push({
              time: entryTime as UTCTimestamp,
              position: t.side === "long" ? "belowBar" : "aboveBar",
              color: t.side === "long" ? "#34D399" : "#FB7185",
              shape: t.side === "long" ? "arrowUp" : "arrowDown",
              text: `${t.side === "long" ? "BUY" : "SELL"} ${t.lots}`,
            });
          }
        }
        if (!replayMode || t.exit_unix <= cutoffTime) {
          const exitTime = snapToNearestBarTime(t.exit_unix, barTimes);
          if (exitTime !== null && (!replayMode || exitTime <= cutoffTime)) {
            markers.push({
              time: exitTime as UTCTimestamp,
              position: t.side === "long" ? "aboveBar" : "belowBar",
              color: t.net_pnl_usd >= 0 ? "#C4B5FD" : "#FDE68A",
              shape: "circle",
              text:
                t.exit_reason === "take_profit"
                  ? "TP"
                  : t.exit_reason === "stop_loss"
                  ? "SL"
                  : "EXIT",
            });
          }
        }
      }
      markers.sort((a, b) => Number(a.time) - Number(b.time));
    }
    markersPlugin?.setMarkers(markers);

    // Live Open-Position Entry / TP / SL horizontal price lines during Bar Replay
    for (const pl of openPosPriceLinesRef.current) {
      try {
        candleSeries.removePriceLine(pl);
      } catch {
        // ignore
      }
    }
    openPosPriceLinesRef.current = [];
    if (replayMode && replayStats.openTrade) {
      const ot = replayStats.openTrade;
      openPosPriceLinesRef.current.push(
        candleSeries.createPriceLine({
          price: ot.entry_price,
          color: "#FFFFFF",
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${ot.side.toUpperCase()} ENTRY (${formatUsd(replayStats.floatingPnl, true)})`,
        })
      );
      if (ot.stop_loss > 0) {
        openPosPriceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ot.stop_loss,
            color: "#FB7185",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "SL",
          })
        );
      }
      if (ot.take_profit !== null && ot.take_profit > 0) {
        openPosPriceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ot.take_profit,
            color: "#34D399",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "TP",
          })
        );
      }
    }

    // Update Equity & Drawdown panes progressively during Bar Replay!
    if (equitySeries && ddSeries) {
      const slicedEq = replayMode
        ? activeEquityCurve.filter((pt) => pt.time <= cutoffTime)
        : activeEquityCurve;

      equitySeries.setData(
        slicedEq.map((pt) => ({
          time: pt.time as UTCTimestamp,
          value: pt.equity,
        }))
      );
      ddSeries.setData(
        slicedEq.map((pt) => ({
          time: pt.time as UTCTimestamp,
          value: -Math.abs(pt.drawdown_pct),
        }))
      );
    }

    if (!replayMode) {
      priceChart.timeScale().fitContent();
      equityChartRef.current?.timeScale().fitContent();
      ddChartRef.current?.timeScale().fitContent();
    } else {
      // Keep the latest replayed candle neatly framed near the right edge
      const total = visibleBars.length;
      const windowBars = Math.min(120, Math.max(45, total));
      priceChart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, total - windowBars),
        to: total + 6,
      });
      equityChartRef.current?.timeScale().fitContent();
      ddChartRef.current?.timeScale().fitContent();
    }

    triggerOverlaySync();
  }, [
    visibleBars,
    replayMode,
    indicators,
    indicatorData,
    pineResult,
    activeTrades,
    activeEquityCurve,
    showMarkers,
    replayStats.openTrade,
    replayStats.floatingPnl,
    triggerOverlaySync,
  ]);

  // Resize chart smoothly when toggling expanded fullscreen mode or replay bar
  useEffect(() => {
    const chart = priceChartRef.current;
    const el = priceRef.current;
    if (!chart || !el) return;
    const raf = window.requestAnimationFrame(() => {
      if (el.clientWidth > 0) {
        chart.applyOptions({ width: el.clientWidth, height: getChartHeight() });
        triggerOverlaySync();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [expanded, replayMode, getChartHeight, triggerOverlaySync]);

  // Helper: convert client pointer coordinates -> (time, price) in chart data space
  const clientToDataPoint = useCallback(
    (clientX: number, clientY: number): AnchorPoint | null => {
      const chart = priceChartRef.current;
      const series = candleSeriesRef.current;
      const el = priceRef.current;
      if (!chart || !series || !el || visibleBars.length === 0) return null;

      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const price = series.coordinateToPrice(y);
      if (price === null || !Number.isFinite(Number(price))) return null;

      const rawTime = chart.timeScale().coordinateToTime(x);
      if (rawTime !== null) {
        return { time: Number(rawTime), price: Number(price) };
      }

      const logical = chart.timeScale().coordinateToLogical(x);
      if (logical !== null) {
        const idx = Math.max(0, Math.min(visibleBars.length - 1, Math.round(Number(logical))));
        const b = visibleBars[idx];
        if (b) return { time: b.time, price: Number(price) };
      }
      return null;
    },
    [visibleBars]
  );

  // Helper: convert chart data (time, price) -> SVG pixel (x, y)
  const dataToPixel = useCallback(
    (time: number, price: number): { x: number; y: number } | null => {
      const chart = priceChartRef.current;
      const series = candleSeriesRef.current;
      if (!chart || !series || visibleBars.length === 0) return null;

      const y = series.priceToCoordinate(price);
      if (y === null) return null;

      let x = chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      if (x === null) {
        const snapped = snapToNearestBarTime(
          time,
          visibleBars.map((b) => b.time)
        );
        if (snapped !== null) {
          x = chart.timeScale().timeToCoordinate(snapped as UTCTimestamp);
        }
      }
      if (x === null) return null;
      return { x: Number(x), y: Number(y) };
    },
    [visibleBars]
  );

  const estimateDefaultRiskOffset = useCallback(
    (entryPrice: number): number => {
      if (visibleBars.length < 2) return entryPrice * 0.005;
      const sample = visibleBars.slice(-Math.min(60, visibleBars.length));
      const hi = Math.max(...sample.map((b) => b.high));
      const lo = Math.min(...sample.map((b) => b.low));
      const span = hi - lo;
      return span > 0 ? span * 0.14 : entryPrice * 0.005;
    },
    [visibleBars]
  );

  const estimateProjectionEndTime = useCallback(
    (entryTime: number): number => {
      if (visibleBars.length < 2) return entryTime + 3600 * 6;
      const idx = visibleBars.findIndex((b) => b.time >= entryTime);
      const safeIdx = idx === -1 ? visibleBars.length - 1 : idx;
      const spanBars = Math.max(10, Math.round(visibleBars.length * 0.08));
      const endIdx = Math.min(visibleBars.length - 1, safeIdx + spanBars);
      const targetBar = visibleBars[endIdx];
      return targetBar && targetBar.time > entryTime
        ? targetBar.time
        : visibleBars[visibleBars.length - 1]!.time;
    },
    [visibleBars]
  );

  const handleOverlayClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeTool === "cursor") return;
    const pt = clientToDataPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (activeTool === "hline") {
      setDrawings((prev) => [...prev, { id: `d-${Date.now()}`, kind: "hline", price: pt.price }]);
      setActiveTool("cursor");
      return;
    }

    if (activeTool === "vline") {
      setDrawings((prev) => [...prev, { id: `d-${Date.now()}`, kind: "vline", time: pt.time }]);
      setActiveTool("cursor");
      return;
    }

    if (activeTool === "long" || activeTool === "short") {
      const risk = estimateDefaultRiskOffset(pt.price);
      const endTime = estimateProjectionEndTime(pt.time);
      const isLong = activeTool === "long";
      setDrawings((prev) => [
        ...prev,
        {
          id: `pos-${Date.now()}`,
          kind: activeTool,
          entryTime: pt.time,
          endTime,
          entryPrice: pt.price,
          targetPrice: isLong ? pt.price + risk * 2 : pt.price - risk * 2,
          stopPrice: isLong ? pt.price - risk : pt.price + risk,
        },
      ]);
      setActiveTool("cursor");
      return;
    }

    if (
      activeTool === "trendline" ||
      activeTool === "ray" ||
      activeTool === "fib" ||
      activeTool === "zone" ||
      activeTool === "measure"
    ) {
      if (!pendingPoint) {
        setPendingPoint(pt);
      } else {
        setDrawings((prev) => [
          ...prev,
          { id: `d-${Date.now()}`, kind: activeTool, a: pendingPoint, b: pt },
        ]);
        setPendingPoint(null);
        setHoverPoint(null);
        setActiveTool("cursor");
      }
    }
  };

  const handleOverlayMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (dragHandle) {
      const pt = clientToDataPoint(e.clientX, e.clientY);
      if (!pt) return;
      setDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== dragHandle.drawingId || (d.kind !== "long" && d.kind !== "short")) {
            return d;
          }
          if (dragHandle.handle === "target") {
            return { ...d, targetPrice: pt.price };
          }
          if (dragHandle.handle === "stop") {
            return { ...d, stopPrice: pt.price };
          }
          if (dragHandle.handle === "end") {
            return { ...d, endTime: Math.max(d.entryTime + 60, pt.time) };
          }
          const delta = pt.price - d.entryPrice;
          return {
            ...d,
            entryPrice: pt.price,
            targetPrice: d.targetPrice + delta,
            stopPrice: d.stopPrice + delta,
          };
        })
      );
      return;
    }

    if (activeTool !== "cursor" && pendingPoint) {
      const pt = clientToDataPoint(e.clientX, e.clientY);
      if (pt) setHoverPoint(pt);
    }
  };

  const handleOverlayMouseUp = () => {
    if (dragHandle) {
      setDragHandle(null);
    }
  };

  const dateSpan = formatDateSpan(bars);
  const sourceLabel =
    dataSource === "massive_live"
      ? "Massive Live"
      : dataSource.startsWith("massive_proxy_")
      ? `Massive (${dataSource.replace("massive_proxy_", "").toUpperCase()} Proxy)`
      : "Synthetic Data";

  const chartPixelWidth = priceRef.current?.clientWidth || 1200;
  const chartPixelHeight = getChartHeight();

  const toolButtons: Array<{
    id: DrawTool;
    label: string;
    hint: string;
    accent?: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "cursor",
      label: "Pan / Crosshair",
      hint: "Navigate chart",
      icon: <AnimatedCrosshair size={15} />,
    },
    {
      id: "trendline",
      label: "Trendline",
      hint: "Click 2 points",
      icon: <AnimatedPenTool size={15} />,
    },
    {
      id: "ray",
      label: "Extended Trend Ray",
      hint: "Click 2 points (extends right)",
      accent: "text-sky-300",
      icon: <TrendingUp className="h-4 w-4" />,
    },
    {
      id: "hline",
      label: "Horizontal Level",
      hint: "Click price level",
      icon: <AnimatedMinus size={15} />,
    },
    {
      id: "vline",
      label: "Vertical Session Line",
      hint: "Click time bar",
      accent: "text-indigo-300",
      icon: <GitCommitHorizontal className="h-4 w-4 rotate-90" />,
    },
    {
      id: "fib",
      label: "Fibonacci Retracement",
      hint: "Click swing high & low",
      accent: "text-amber-300",
      icon: <Layers className="h-4 w-4" />,
    },
    {
      id: "zone",
      label: "Supply / Demand Box",
      hint: "Click 2 corners",
      icon: <AnimatedSquare size={15} />,
    },
    {
      id: "measure",
      label: "Price & Bars Measure",
      hint: "Click 2 points to measure Δ & %",
      accent: "text-cyan-300",
      icon: <Ruler className="h-4 w-4" />,
    },
    {
      id: "long",
      label: "Long Position Projector",
      hint: "Click entry (draggable TP/SL)",
      accent: "text-emerald-300",
      icon: <AnimatedArrowUpRight size={16} />,
    },
    {
      id: "short",
      label: "Short Position Projector",
      hint: "Click entry (draggable TP/SL)",
      accent: "text-rose-300",
      icon: <AnimatedArrowDownRight size={16} />,
    },
  ];

  const indicatorPills: Array<{
    key: keyof IndicatorConfig;
    label: string;
    dot: string;
  }> = [
    { key: "ema20", label: "EMA 20", dot: "#38BDF8" },
    { key: "ema50", label: "EMA 50", dot: "#FBBF24" },
    { key: "ema200", label: "EMA 200", dot: "#A78BFA" },
    { key: "vwap", label: "VWAP", dot: "#F472B6" },
    { key: "bb20", label: "BB 20", dot: "#2DD4BF" },
  ];

  const activeToolMeta = toolButtons.find((t) => t.id === activeTool);

  const countBarsBetween = (t1: number, t2: number): number => {
    const lo = Math.min(t1, t2);
    const hi = Math.max(t1, t2);
    let count = 0;
    for (const b of visibleBars) {
      if (b.time >= lo && b.time <= hi) count++;
    }
    return Math.max(1, count - 1);
  };

  return (
    <div id="workbench-charts" className="min-w-0 space-y-4">
      {/* Backdrop Dimmer when Chart is Expanded Fullscreen */}
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-md"
        />
      )}

      {/* Primary Commanding Candlestick Chart + Bar Replay + Indicators + Drawing Tools */}
      <div
        className={`liquid-glass min-w-0 overflow-hidden transition-all ${
          expanded
            ? "fixed inset-3 z-50 flex flex-col rounded-[28px] border-white/15 bg-[#0e0f15]/96"
            : "rounded-[28px]"
        }`}
      >
        {/* Chart Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/8 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold tracking-tight text-white">
              {symbol}{" "}
              <span className="font-mono text-xs text-violet-300">
                &bull; {timeframe.toUpperCase()}
              </span>
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase ${
                dataSource.startsWith("massive_")
                  ? "border-emerald-300/35 bg-emerald-400/12 text-emerald-200"
                  : "border-amber-300/30 bg-amber-300/10 text-amber-200"
              }`}
            >
              {sourceLabel}
            </span>
            {dateSpan && (
              <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-200">
                {dateSpan}
              </span>
            )}
            <span className="hidden rounded-full border border-violet-300/30 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200 xl:inline-flex">
              {barsDownsampled
                ? `${originalBarCount.toLocaleString()} → ${bars.length.toLocaleString()} bars`
                : `${bars.length.toLocaleString()} native bars`}
            </span>
            {pineResult && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-300/40 bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                <Sparkles className="h-3 w-3" />
                <span>Pine: {pineResult.scriptName}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bar Replay Toggle Button */}
            <button
              type="button"
              onClick={toggleReplayMode}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition ${
                replayMode
                  ? "border-amber-300/60 bg-amber-400/20 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.35)]"
                  : "border-violet-300/35 bg-violet-500/15 text-violet-100 hover:border-violet-300/60 hover:bg-violet-500/25"
              }`}
            >
              <FastForward className="h-3 w-3" />
              <span>{replayMode ? "Exit Replay" : "Bar Replay"}</span>
            </button>

            {/* Pine Script Editor Toggle Button */}
            <button
              type="button"
              onClick={() => setPineEditorOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition ${
                pineEditorOpen || pineResult
                  ? "border-emerald-300/50 bg-emerald-400/18 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.28)]"
                  : "border-white/12 bg-white/[0.05] text-zinc-200 hover:border-emerald-300/45 hover:text-white"
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>Pine Editor</span>
            </button>

            {/* Full 2Y vs Run Span */}
            <div
              role="group"
              aria-label="Chart range mode"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/50 p-1"
            >
              <button
                type="button"
                disabled={switchingTimeframe}
                onClick={() => onToggleFullHistory(true)}
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  fullHistory
                    ? "bg-violet-500/80 text-white shadow-[0_0_14px_rgba(139,92,246,0.45)]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Full 2Y
              </button>
              <button
                type="button"
                disabled={switchingTimeframe}
                onClick={() => onToggleFullHistory(false)}
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  !fullHistory
                    ? "bg-violet-500/80 text-white shadow-[0_0_14px_rgba(139,92,246,0.45)]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Run Span
              </button>
            </div>

            {/* 5m | 15m | 1H | 4H | 1D Switcher */}
            <div
              role="group"
              aria-label="Chart timeframe selector"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/50 p-1"
            >
              {CHART_TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  disabled={switchingTimeframe}
                  onClick={() => onChangeTimeframe(tf.id)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-white text-zinc-950 shadow-[0_0_16px_rgba(255,255,255,0.28)]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {/* Toggle Trade Markers */}
            <button
              type="button"
              onClick={() => setShowMarkers((v) => !v)}
              title={showMarkers ? "Hide backtest markers" : "Show backtest markers"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] transition ${
                showMarkers
                  ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-200"
                  : "border-white/12 bg-white/[0.04] text-zinc-400 hover:text-white"
              }`}
            >
              {showMarkers ? <AnimatedEye size={12} /> : <AnimatedEyeOff size={12} />}
              <span>Markers</span>
            </button>

            <button
              type="button"
              onClick={() => priceChartRef.current?.timeScale().fitContent()}
              className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-zinc-300 transition hover:border-violet-300/45 hover:text-white"
            >
              Fit All
            </button>

            {/* Expand / Collapse Fullscreen Chart Button */}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? "Exit expanded chart" : "Expand chart fullscreen"}
              title={expanded ? "Exit expanded chart (Esc)" : "Expand chart fullscreen"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition ${
                expanded
                  ? "border-violet-300/50 bg-violet-500/25 text-white"
                  : "border-white/15 bg-white/[0.07] text-white hover:border-violet-300/50 hover:bg-violet-500/20"
              }`}
            >
              {expanded ? <AnimatedMinimize size={13} /> : <AnimatedMaximize size={13} />}
              <span>{expanded ? "Collapse" : "Expand"}</span>
            </button>
          </div>
        </div>

        {/* Built-in Technical Indicators Ribbon (EMA 20 / 50 / 200, VWAP, BB 20) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-black/25 px-4 py-2 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] text-zinc-500 uppercase">Indicators:</span>
            {indicatorPills.map((ind) => {
              const on = indicators[ind.key];
              return (
                <button
                  key={ind.key}
                  type="button"
                  onClick={() =>
                    setIndicators((prev) => ({ ...prev, [ind.key]: !prev[ind.key] }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition ${
                    on
                      ? "border-white/25 bg-white/10 text-white"
                      : "border-white/8 bg-white/[0.02] text-zinc-500 hover:border-white/18 hover:text-zinc-200"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: ind.dot, opacity: on ? 1 : 0.3 }}
                  />
                  <span>{ind.label}</span>
                </button>
              );
            })}
            {pineResult &&
              pineResult.plots.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[10px] text-sky-100"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span>{p.title}</span>
                </span>
              ))}
          </div>

          {currentReplayBar && (
            <div className="hidden items-center gap-3 font-mono text-[10px] text-zinc-400 tabular-nums md:flex">
              <span>
                O <strong className="text-zinc-200">{formatPriceLabel(currentReplayBar.open)}</strong>
              </span>
              <span>
                H <strong className="text-emerald-300">{formatPriceLabel(currentReplayBar.high)}</strong>
              </span>
              <span>
                L <strong className="text-rose-300">{formatPriceLabel(currentReplayBar.low)}</strong>
              </span>
              <span>
                C <strong className="text-white">{formatPriceLabel(currentReplayBar.close)}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Interactive Bar Replay Controls & Live Backtest PnL Telemetry HUD */}
        {replayMode && (
          <div className="border-b border-amber-300/25 bg-gradient-to-r from-[#171225]/95 via-[#101322]/95 to-[#0f191d]/95 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Transport Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 uppercase">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                  Bar Replay
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setReplayPlaying(false);
                    setReplayIndex(computeSmartReplayStart());
                  }}
                  title="Reset replay start"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={jumpToPrevTrade}
                  title="Previous trade"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReplayPlaying(false);
                    setReplayIndex((i) => Math.max(0, i - 1));
                  }}
                  title="Step back 1 candle"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <StepBack className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (replayIndex >= bars.length - 1) {
                      setReplayIndex(computeSmartReplayStart());
                    }
                    setReplayPlaying((p) => !p);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 font-mono text-[11px] font-bold text-zinc-950 shadow-[0_0_20px_rgba(255,255,255,0.28)] transition hover:brightness-95"
                >
                  {replayPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-zinc-950" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-zinc-950" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReplayPlaying(false);
                    setReplayIndex((i) => Math.min(bars.length - 1, i + 1));
                  }}
                  title="Step forward 1 candle"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <StepForward className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={jumpToNextTrade}
                  title="Jump to next trade"
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-violet-300/35 bg-violet-500/18 px-2.5 font-mono text-[10px] font-semibold text-violet-100 hover:bg-violet-500/30"
                >
                  <SkipForward className="h-3 w-3" />
                  <span>Next Trade</span>
                </button>

                {/* Speed Pills */}
                <div className="ml-1 inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-black/50 p-0.5">
                  {REPLAY_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setReplaySpeed(spd)}
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        replaySpeed === spd
                          ? "bg-amber-300 text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Backtest PnL & Open Trade Telemetry */}
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                <div className="rounded-xl border border-white/10 bg-black/45 px-2.5 py-1">
                  <span className="text-[9px] text-zinc-500 uppercase">Live Equity</span>
                  <div className="font-semibold text-white">
                    {formatUsd(replayStats.liveEquity)}{" "}
                    <span
                      className={
                        replayStats.liveReturnPct >= 0 ? "text-emerald-300" : "text-rose-300"
                      }
                    >
                      ({replayStats.liveReturnPct >= 0 ? "+" : ""}
                      {replayStats.liveReturnPct.toFixed(2)}%)
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/45 px-2.5 py-1">
                  <span className="text-[9px] text-zinc-500 uppercase">Realized PnL</span>
                  <div
                    className={`font-semibold ${
                      replayStats.realizedPnl >= 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {formatUsd(replayStats.realizedPnl, true)}
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-2.5 py-1 transition ${
                    replayStats.openTrade
                      ? replayStats.floatingPnl >= 0
                        ? "border-emerald-300/45 bg-emerald-500/15"
                        : "border-rose-400/45 bg-rose-500/15"
                      : "border-white/10 bg-black/45"
                  }`}
                >
                  <span className="text-[9px] text-zinc-400 uppercase">Live Open PnL</span>
                  <div
                    className={`font-bold ${
                      !replayStats.openTrade
                        ? "text-zinc-500"
                        : replayStats.floatingPnl >= 0
                        ? "text-emerald-200"
                        : "text-rose-200"
                    }`}
                  >
                    {replayStats.openTrade
                      ? `${formatUsd(replayStats.floatingPnl, true)} (${
                          replayStats.liveRMultiple >= 0 ? "+" : ""
                        }${replayStats.liveRMultiple.toFixed(2)}R)`
                      : "FLAT"}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/45 px-2.5 py-1">
                  <span className="text-[9px] text-zinc-500 uppercase">Replay Trades</span>
                  <div className="text-zinc-200">
                    <strong className="text-white">{replayStats.closedTrades.length}</strong> /{" "}
                    {activeTrades.length}{" "}
                    <span className="text-emerald-300">
                      ({replayStats.winRate.toFixed(0)}% W)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Scrubber Slider + Live Open Position / Recent Executions Tape */}
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              <input
                type="range"
                min={0}
                max={Math.max(0, bars.length - 1)}
                value={Math.min(replayIndex, Math.max(0, bars.length - 1))}
                onChange={(e) => {
                  setReplayPlaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                aria-label="Bar replay timeline scrubber"
                className="h-1.5 min-w-[200px] flex-1 cursor-pointer accent-amber-300"
              />
              <span className="font-mono text-[10px] text-zinc-300 tabular-nums">
                Bar <strong className="text-white">{replayIndex + 1}</strong> / {bars.length}
                {currentReplayBar ? ` • ${formatUtcTimestamp(currentReplayBar.time)}` : ""}
              </span>
            </div>

            {/* Active Trade + Latest Closed Replay Trades Tape */}
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px]">
              {replayStats.openTrade ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${
                    replayStats.openTrade.side === "long"
                      ? "border-emerald-300/45 bg-emerald-400/18 text-emerald-100"
                      : "border-rose-400/45 bg-rose-500/18 text-rose-100"
                  }`}
                >
                  <span className="h-1.5 w-1.5 animate-ping rounded-full bg-current" />
                  <span>
                    OPEN {replayStats.openTrade.side.toUpperCase()} {replayStats.openTrade.lots} lots @{" "}
                    {formatPriceLabel(replayStats.openTrade.entry_price)} &bull; SL{" "}
                    {formatPriceLabel(replayStats.openTrade.stop_loss)}
                    {replayStats.openTrade.take_profit
                      ? ` • TP ${formatPriceLabel(replayStats.openTrade.take_profit)}`
                      : ""}
                  </span>
                </span>
              ) : (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-400">
                  Position: FLAT (scanning next signal…)
                </span>
              )}

              {replayStats.closedTrades
                .slice(-3)
                .reverse()
                .map((ct) => (
                  <span
                    key={ct.trade_id}
                    className={`rounded-full border px-2 py-0.5 tabular-nums ${
                      ct.net_pnl_usd >= 0
                        ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200"
                        : "border-rose-400/25 bg-rose-500/10 text-rose-200"
                    }`}
                  >
                    {ct.side.toUpperCase()} {ct.exit_reason === "take_profit" ? "TP" : ct.exit_reason === "stop_loss" ? "SL" : "EXIT"}{" "}
                    {formatUsd(ct.net_pnl_usd, true)}
                  </span>
                ))}
            </div>
          </div>
        )}

        {/* Active Drawing Tool Hint Strip */}
        {activeTool !== "cursor" && (
          <div className="flex items-center justify-between border-b border-violet-300/20 bg-violet-500/12 px-4 py-1.5 font-mono text-[11px] text-violet-100">
            <span>
              Tool active: <strong>{activeToolMeta?.label}</strong> — {activeToolMeta?.hint}
              {pendingPoint ? " (click second point to finish)" : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTool("cursor");
                setPendingPoint(null);
              }}
              className="rounded-full border border-white/15 bg-black/40 px-2.5 py-0.5 text-[10px] text-zinc-200 hover:text-white"
            >
              Cancel (Esc)
            </button>
          </div>
        )}

        {/* Body: Expanded TradingView Left Vertical Drawing Tool Dock + Candlestick Canvas + SVG Overlay */}
        <div className="relative flex min-w-0 flex-1">
          <div
            aria-label="Chart drawing tools"
            className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-white/8 bg-black/30 py-2"
          >
            {toolButtons.map((tool) => {
              const isSelected = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setActiveTool(tool.id);
                    setPendingPoint(null);
                  }}
                  title={`${tool.label} — ${tool.hint}`}
                  aria-label={tool.label}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl border transition ${
                    isSelected
                      ? "border-violet-300/60 bg-violet-500/25 text-white shadow-[0_0_14px_rgba(139,92,246,0.35)]"
                      : `border-transparent bg-transparent hover:border-white/12 hover:bg-white/[0.06] ${
                          tool.accent || "text-zinc-400 hover:text-white"
                        }`
                  }`}
                >
                  {tool.icon}
                </button>
              );
            })}

            <div className="my-1 h-px w-6 bg-white/10" />

            <button
              type="button"
              disabled={drawings.length === 0}
              onClick={() => setDrawings((prev) => prev.slice(0, -1))}
              title="Undo last drawing"
              aria-label="Undo last drawing"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
            >
              <AnimatedUndo size={14} />
            </button>

            <button
              type="button"
              disabled={drawings.length === 0}
              onClick={() => {
                setDrawings([]);
                setPendingPoint(null);
              }}
              title={`Clear all drawings (${drawings.length})`}
              aria-label="Clear all drawings"
              className="relative flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30"
            >
              <AnimatedTrash size={14} />
              {drawings.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-violet-500 px-1 font-mono text-[9px] font-bold text-white">
                  {drawings.length}
                </span>
              )}
            </button>
          </div>

          {/* Chart Canvas + Interactive SVG Drawing & Long/Short Projector Layer */}
          <div
            className={`relative min-w-0 flex-1 px-1 pb-1 transition-opacity ${
              switchingTimeframe ? "opacity-55" : "opacity-100"
            }`}
          >
            <div
              ref={priceRef}
              style={{ minHeight: `${chartPixelHeight}px` }}
              className="relative z-0 w-full"
            />

            {/* Interactive SVG Drawing Layer (z-20 sits above Lightweight Charts z-1/z-2 canvases) */}
            <svg
              className={`absolute inset-0 z-20 h-full w-full ${
                activeTool !== "cursor" || dragHandle
                  ? "pointer-events-auto cursor-crosshair"
                  : "pointer-events-none"
              }`}
              onClick={handleOverlayClick}
              onMouseMove={handleOverlayMouseMove}
              onMouseUp={handleOverlayMouseUp}
              onMouseLeave={handleOverlayMouseUp}
            >
              {/* Rendered Drawings */}
              {drawings.map((d) => {
                if (d.kind === "hline") {
                  const pt = dataToPixel(visibleBars[visibleBars.length - 1]?.time || 0, d.price);
                  if (!pt) return null;
                  return (
                    <g key={d.id}>
                      <line
                        x1={0}
                        y1={pt.y}
                        x2={chartPixelWidth}
                        y2={pt.y}
                        stroke="#A78BFA"
                        strokeWidth={1.5}
                        strokeDasharray="6 4"
                      />
                      <rect
                        x={Math.max(8, chartPixelWidth - 135)}
                        y={pt.y - 10}
                        width={68}
                        height={20}
                        rx={6}
                        fill="#7C3AED"
                      />
                      <text
                        x={Math.max(42, chartPixelWidth - 101)}
                        y={pt.y + 4}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={10}
                        fontFamily="monospace"
                      >
                        {formatPriceLabel(d.price)}
                      </text>
                    </g>
                  );
                }

                if (d.kind === "vline") {
                  const refPrice = visibleBars[visibleBars.length - 1]?.close ?? 0;
                  const pt = dataToPixel(d.time, refPrice);
                  if (!pt) return null;
                  return (
                    <g key={d.id}>
                      <line
                        x1={pt.x}
                        y1={0}
                        x2={pt.x}
                        y2={chartPixelHeight}
                        stroke="#818CF8"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                      />
                      <rect
                        x={Math.max(4, pt.x - 58)}
                        y={8}
                        width={116}
                        height={20}
                        rx={6}
                        fill="rgba(79, 70, 229, 0.9)"
                      />
                      <text
                        x={Math.max(62, pt.x)}
                        y={21}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={9}
                        fontFamily="monospace"
                      >
                        {formatUtcTimestamp(d.time).slice(5, 16)}
                      </text>
                    </g>
                  );
                }

                if (d.kind === "trendline" || d.kind === "ray") {
                  const p1 = dataToPixel(d.a.time, d.a.price);
                  const p2 = dataToPixel(d.b.time, d.b.price);
                  if (!p1 || !p2) return null;
                  let x2 = p2.x;
                  let y2 = p2.y;
                  if (d.kind === "ray" && Math.abs(p2.x - p1.x) > 1) {
                    const slope = (p2.y - p1.y) / (p2.x - p1.x);
                    const targetX = p2.x >= p1.x ? chartPixelWidth : 0;
                    x2 = targetX;
                    y2 = p1.y + slope * (targetX - p1.x);
                  }
                  return (
                    <g key={d.id}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={x2}
                        y2={y2}
                        stroke={d.kind === "ray" ? "#22D3EE" : "#38BDF8"}
                        strokeWidth={2}
                      />
                      <circle cx={p1.x} cy={p1.y} r={4} fill="#38BDF8" stroke="#09090B" strokeWidth={1.5} />
                      <circle cx={p2.x} cy={p2.y} r={4} fill="#38BDF8" stroke="#09090B" strokeWidth={1.5} />
                    </g>
                  );
                }

                if (d.kind === "fib") {
                  const p1 = dataToPixel(d.a.time, d.a.price);
                  const p2 = dataToPixel(d.b.time, d.b.price);
                  if (!p1 || !p2) return null;
                  const xLeft = Math.min(p1.x, p2.x);
                  const xRight = Math.max(p1.x, p2.x, xLeft + 120);
                  const priceDiff = d.b.price - d.a.price;
                  const levelCoords = FIB_LEVELS.map((lv) => {
                    const lvPrice = d.b.price - priceDiff * lv.ratio;
                    const py = dataToPixel(d.a.time, lvPrice)?.y ?? p1.y;
                    return { ...lv, price: lvPrice, y: py };
                  });

                  return (
                    <g key={d.id}>
                      {levelCoords.map((lv, idx) => {
                        const next = levelCoords[idx + 1];
                        return (
                          <React.Fragment key={lv.label}>
                            {next && (
                              <rect
                                x={xLeft}
                                y={Math.min(lv.y, next.y)}
                                width={xRight - xLeft}
                                height={Math.max(1, Math.abs(next.y - lv.y))}
                                fill={lv.bg}
                              />
                            )}
                            <line
                              x1={xLeft}
                              y1={lv.y}
                              x2={xRight}
                              y2={lv.y}
                              stroke={lv.color}
                              strokeWidth={lv.ratio === 0.618 || lv.ratio === 0.5 ? 1.5 : 1}
                              strokeDasharray={lv.ratio === 0 || lv.ratio === 1 ? undefined : "4 3"}
                            />
                            <text
                              x={xRight + 6}
                              y={lv.y + 3}
                              fill={lv.color}
                              fontSize={9.5}
                              fontFamily="monospace"
                            >
                              {lv.label} ({formatPriceLabel(lv.price)})
                            </text>
                          </React.Fragment>
                        );
                      })}
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="rgba(255,255,255,0.28)"
                        strokeDasharray="3 3"
                      />
                    </g>
                  );
                }

                if (d.kind === "measure") {
                  const p1 = dataToPixel(d.a.time, d.a.price);
                  const p2 = dataToPixel(d.b.time, d.b.price);
                  if (!p1 || !p2) return null;
                  const rx = Math.min(p1.x, p2.x);
                  const ry = Math.min(p1.y, p2.y);
                  const rw = Math.max(8, Math.abs(p2.x - p1.x));
                  const rh = Math.max(8, Math.abs(p2.y - p1.y));
                  const delta = d.b.price - d.a.price;
                  const pct = d.a.price !== 0 ? (delta / d.a.price) * 100 : 0;
                  const nBars = countBarsBetween(d.a.time, d.b.time);
                  const pos = delta >= 0;
                  return (
                    <g key={d.id}>
                      <rect
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        rx={4}
                        fill={pos ? "rgba(16, 185, 129, 0.16)" : "rgba(244, 63, 94, 0.16)"}
                        stroke={pos ? "#34D399" : "#FB7185"}
                        strokeWidth={1.25}
                        strokeDasharray="4 3"
                      />
                      <rect
                        x={rx + rw / 2 - 86}
                        y={ry + rh / 2 - 14}
                        width={172}
                        height={28}
                        rx={8}
                        fill="rgba(9, 10, 18, 0.92)"
                        stroke={pos ? "rgba(52,211,153,0.6)" : "rgba(251,113,133,0.6)"}
                      />
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 + 4}
                        textAnchor="middle"
                        fill={pos ? "#6EE7B7" : "#FDA4AF"}
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="monospace"
                      >
                        {pos ? "+" : ""}
                        {formatPriceLabel(delta)} ({pos ? "+" : ""}
                        {pct.toFixed(2)}%) &bull; {nBars}b
                      </text>
                    </g>
                  );
                }

                if (d.kind === "zone") {
                  const p1 = dataToPixel(d.a.time, d.a.price);
                  const p2 = dataToPixel(d.b.time, d.b.price);
                  if (!p1 || !p2) return null;
                  const rx = Math.min(p1.x, p2.x);
                  const ry = Math.min(p1.y, p2.y);
                  const rw = Math.max(8, Math.abs(p2.x - p1.x));
                  const rh = Math.max(8, Math.abs(p2.y - p1.y));
                  return (
                    <rect
                      key={d.id}
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx={4}
                      fill="rgba(167, 139, 250, 0.16)"
                      stroke="rgba(196, 181, 253, 0.7)"
                      strokeWidth={1.5}
                    />
                  );
                }

                // TradingView Long & Short Position Risk:Reward Projector
                const pEntry = dataToPixel(d.entryTime, d.entryPrice);
                const pEnd = dataToPixel(d.endTime, d.entryPrice);
                const pTarget = dataToPixel(d.entryTime, d.targetPrice);
                const pStop = dataToPixel(d.entryTime, d.stopPrice);
                if (!pEntry || !pEnd || !pTarget || !pStop) return null;

                const boxX = Math.min(pEntry.x, pEnd.x);
                const boxW = Math.max(88, Math.abs(pEnd.x - pEntry.x));
                const tpTop = Math.min(pEntry.y, pTarget.y);
                const tpH = Math.max(4, Math.abs(pTarget.y - pEntry.y));
                const slTop = Math.min(pEntry.y, pStop.y);
                const slH = Math.max(4, Math.abs(pStop.y - pEntry.y));

                const riskAbs = Math.abs(d.entryPrice - d.stopPrice);
                const rewardAbs = Math.abs(d.targetPrice - d.entryPrice);
                const rr = riskAbs > 0 ? rewardAbs / riskAbs : 0;
                const tpPct = d.entryPrice > 0 ? (rewardAbs / d.entryPrice) * 100 : 0;
                const slPct = d.entryPrice > 0 ? (riskAbs / d.entryPrice) * 100 : 0;

                return (
                  <g key={d.id}>
                    <rect
                      x={boxX}
                      y={tpTop}
                      width={boxW}
                      height={tpH}
                      fill="rgba(16, 185, 129, 0.22)"
                      stroke="rgba(52, 211, 153, 0.8)"
                      strokeWidth={1}
                    />
                    <rect
                      x={boxX}
                      y={slTop}
                      width={boxW}
                      height={slH}
                      fill="rgba(244, 63, 94, 0.22)"
                      stroke="rgba(251, 113, 133, 0.8)"
                      strokeWidth={1}
                    />
                    <line
                      x1={boxX}
                      y1={pEntry.y}
                      x2={boxX + boxW}
                      y2={pEntry.y}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                    <rect
                      x={boxX + 6}
                      y={pEntry.y - 11}
                      width={Math.min(boxW - 12, 162)}
                      height={22}
                      rx={6}
                      fill="rgba(15, 16, 22, 0.9)"
                      stroke="rgba(255, 255, 255, 0.16)"
                    />
                    <text
                      x={boxX + 14}
                      y={pEntry.y + 4}
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="monospace"
                    >
                      {d.kind === "long" ? "LONG" : "SHORT"} R:R {rr.toFixed(2)}
                    </text>
                    <text
                      x={boxX + 8}
                      y={tpTop + 13}
                      fill="#6EE7B7"
                      fontSize={10}
                      fontFamily="monospace"
                    >
                      TP {formatPriceLabel(d.targetPrice)} (+{tpPct.toFixed(2)}%)
                    </text>
                    <text
                      x={boxX + 8}
                      y={slTop + slH - 5}
                      fill="#FDA4AF"
                      fontSize={10}
                      fontFamily="monospace"
                    >
                      SL {formatPriceLabel(d.stopPrice)} (-{slPct.toFixed(2)}%)
                    </text>
                    <circle
                      cx={boxX + boxW * 0.5}
                      cy={pTarget.y}
                      r={5.5}
                      fill="#34D399"
                      stroke="#09090B"
                      strokeWidth={1.5}
                      className="pointer-events-auto cursor-ns-resize"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDragHandle({ drawingId: d.id, handle: "target" });
                      }}
                    />
                    <circle
                      cx={boxX + boxW * 0.5}
                      cy={pStop.y}
                      r={5.5}
                      fill="#FB7185"
                      stroke="#09090B"
                      strokeWidth={1.5}
                      className="pointer-events-auto cursor-ns-resize"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDragHandle({ drawingId: d.id, handle: "stop" });
                      }}
                    />
                    <circle
                      cx={boxX}
                      cy={pEntry.y}
                      r={5.5}
                      fill="#FFFFFF"
                      stroke="#7C3AED"
                      strokeWidth={2}
                      className="pointer-events-auto cursor-ns-resize"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDragHandle({ drawingId: d.id, handle: "entry" });
                      }}
                    />
                    <circle
                      cx={boxX + boxW}
                      cy={pEntry.y}
                      r={5}
                      fill="#A78BFA"
                      stroke="#09090B"
                      strokeWidth={1.5}
                      className="pointer-events-auto cursor-ew-resize"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDragHandle({ drawingId: d.id, handle: "end" });
                      }}
                    />
                  </g>
                );
              })}

              {/* Live Preview while placing 2-point tools */}
              {pendingPoint &&
                hoverPoint &&
                (() => {
                  const p1 = dataToPixel(pendingPoint.time, pendingPoint.price);
                  const p2 = dataToPixel(hoverPoint.time, hoverPoint.price);
                  if (!p1 || !p2) return null;
                  if (activeTool === "trendline" || activeTool === "ray") {
                    return (
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#38BDF8"
                        strokeWidth={1.75}
                        strokeDasharray="5 4"
                      />
                    );
                  }
                  if (activeTool === "zone" || activeTool === "measure" || activeTool === "fib") {
                    return (
                      <rect
                        x={Math.min(p1.x, p2.x)}
                        y={Math.min(p1.y, p2.y)}
                        width={Math.max(4, Math.abs(p2.x - p1.x))}
                        height={Math.max(4, Math.abs(p2.y - p1.y))}
                        fill="rgba(167, 139, 250, 0.14)"
                        stroke="#C4B5FD"
                        strokeDasharray="4 4"
                      />
                    );
                  }
                  return null;
                })()}
            </svg>
          </div>
        </div>
      </div>

      {/* TradingView-style Docked Pine Script v5 Editor */}
      {pineEditorOpen && (
        <PineScriptEditor
          symbol={symbol}
          timeframe={timeframe}
          bars={bars}
          initialBalanceUsd={activeInitialBalance}
          riskPerTradePct={riskPerTradePct}
          spreadBps={spreadBps}
          activeResult={pineResult}
          onApplyResult={(res) => setPineResult(res)}
          onClearOverlay={() => setPineResult(null)}
          onSendToAi={onSendPineToAi}
          onClose={() => setPineEditorOpen(false)}
        />
      )}

      {/* Synced Equity & Drawdown Panes (update live during Bar Replay too!) */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="bento-lavender liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <span className="text-xs font-semibold text-white">
              {replayMode
                ? "Live Replay Equity Curve"
                : pineResult
                ? `Pine Equity Curve (${pineResult.scriptName})`
                : "Portfolio Equity Curve"}
            </span>
            <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
              {replayMode ? formatUsd(replayStats.liveEquity) : "USD • Synced"}
            </span>
          </div>
          <div className="px-2 pb-2">
            <div ref={equityRef} className="w-full" />
          </div>
        </div>

        <div className="bento-peach liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <span className="text-xs font-semibold text-white">
              {replayMode ? "Live Replay Drawdown" : "Drawdown Profile"}
            </span>
            <span className="rounded-full border border-rose-300/30 bg-rose-400/15 px-2.5 py-0.5 font-mono text-[10px] text-rose-200">
              Peak-to-Trough %
            </span>
          </div>
          <div className="px-2 pb-2">
            <div ref={ddRef} className="w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
