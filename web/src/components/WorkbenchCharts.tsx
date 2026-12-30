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
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  BarChart3,
  Camera,
  Check,
  Code2,
  FastForward,
  GitCommitHorizontal,
  Grid3x3,
  Layers,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  StepBack,
  StepForward,
  TrendingUp,
  X,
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
  computeRSIValues,
  computeSMA,
  computeVWAP,
  type LinePoint,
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

const QUICK_RANGES: Array<{ label: string; days: number | null }> = [
  { label: "1D", days: 1 },
  { label: "5D", days: 5 },
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "6M", days: 180 },
  { label: "1Y", days: 365 },
  { label: "2Y", days: 730 },
  { label: "All", days: null },
];

type ChartStyleType = "candles" | "hollow" | "heikin" | "area";
type ChartThemeId = "tv-dark" | "obsidian" | "midnight";

interface ChartThemePalette {
  id: ChartThemeId;
  label: string;
  canvasBg: string;
  chromeBg: string;
  borderHex: string;
  gridColor: string;
  textColor: string;
  upColor: string;
  downColor: string;
  crosshairColor: string;
  labelBg: string;
}

const CHART_THEMES: Record<ChartThemeId, ChartThemePalette> = {
  "tv-dark": {
    id: "tv-dark",
    label: "TV Dark",
    canvasBg: "#131722",
    chromeBg: "#1e222d",
    borderHex: "#2a2e39",
    gridColor: "rgba(42, 46, 57, 0.55)",
    textColor: "#b2b5be",
    upColor: "#26a69a",
    downColor: "#ef5350",
    crosshairColor: "rgba(120, 123, 134, 0.7)",
    labelBg: "#2962ff",
  },
  obsidian: {
    id: "obsidian",
    label: "Obsidian",
    canvasBg: "#0b0c12",
    chromeBg: "#12131c",
    borderHex: "rgba(255, 255, 255, 0.08)",
    gridColor: "rgba(255, 255, 255, 0.04)",
    textColor: "#a1a1aa",
    upColor: "#34d399",
    downColor: "#fb7185",
    crosshairColor: "rgba(167, 139, 250, 0.55)",
    labelBg: "#7c3aed",
  },
  midnight: {
    id: "midnight",
    label: "Midnight",
    canvasBg: "#0c1222",
    chromeBg: "#111a2e",
    borderHex: "#1e293b",
    gridColor: "rgba(56, 189, 248, 0.07)",
    textColor: "#94a3b8",
    upColor: "#22c55e",
    downColor: "#f43f5e",
    crosshairColor: "rgba(56, 189, 248, 0.55)",
    labelBg: "#0284c7",
  },
};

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
  sma50: boolean;
  vwap: boolean;
  bb20: boolean;
  rsi14: boolean;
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
  { ratio: 0, label: "0%", color: "#787b86", bg: "rgba(120,123,134,0.06)" },
  { ratio: 0.236, label: "23.6%", color: "#ef5350", bg: "rgba(239,83,80,0.07)" },
  { ratio: 0.382, label: "38.2%", color: "#ff9800", bg: "rgba(255,152,0,0.08)" },
  { ratio: 0.5, label: "50%", color: "#26a69a", bg: "rgba(38,166,154,0.09)" },
  { ratio: 0.618, label: "61.8%", color: "#2962ff", bg: "rgba(41,98,255,0.10)" },
  { ratio: 0.786, label: "78.6%", color: "#ab47bc", bg: "rgba(171,71,188,0.08)" },
  { ratio: 1, label: "100%", color: "#d1d4dc", bg: "rgba(209,212,220,0.05)" },
];

function computeHeikinAshi(bars: BarPoint[]): BarPoint[] {
  const out: BarPoint[] = [];
  let prevHaOpen = 0;
  let prevHaClose = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (prevHaOpen + prevHaClose) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    out.push({
      ...b,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    });
    prevHaOpen = haOpen;
    prevHaClose = haClose;
  }
  return out;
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

function estimateLiveFloatingPnl(trade: TradeRow, currentPrice: number): number {
  const dir = trade.side === "long" ? 1 : -1;
  const actualMove = trade.exit_mid - trade.entry_mid;
  let usdPerPoint = 0;
  if (Math.abs(actualMove) > 1e-9 && Math.abs(trade.gross_pnl_usd) > 1e-6) {
    usdPerPoint = Math.abs(trade.gross_pnl_usd / actualMove);
  } else {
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
  const rsiRef = useRef<HTMLDivElement | null>(null);
  const equityRef = useRef<HTMLDivElement | null>(null);
  const ddRef = useRef<HTMLDivElement | null>(null);

  const priceChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const equityChartRef = useRef<IChartApi | null>(null);
  const ddChartRef = useRef<IChartApi | null>(null);

  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const equitySeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const ddSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const ema20SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const sma50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbUpperSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowerSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const pineSeriesRefs = useRef<ISeriesApi<"Line">[]>([]);
  const openPosPriceLinesRef = useRef<IPriceLine[]>([]);

  // TradingView Supercharts Display Controls
  const [chartTheme, setChartTheme] = useState<ChartThemeId>("tv-dark");
  const [chartStyle, setChartStyle] = useState<ChartStyleType>("candles");
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [priceScaleMode, setPriceScaleMode] = useState<"normal" | "log" | "pct">("normal");
  const [showIndicatorsMenu, setShowIndicatorsMenu] = useState<boolean>(false);
  const [utcClock, setUtcClock] = useState<string>("");
  const [hoveredBar, setHoveredBar] = useState<BarPoint | null>(null);

  // Interactive Drawing & Fullscreen Controls
  const [expanded, setExpanded] = useState<boolean>(false);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [pendingPoint, setPendingPoint] = useState<AnchorPoint | null>(null);
  const [hoverPoint, setHoverPoint] = useState<AnchorPoint | null>(null);
  const [dragHandle, setDragHandle] = useState<DragHandleState | null>(null);
  const [, setRenderTick] = useState<number>(0);

  // Technical Indicators
  const [indicators, setIndicators] = useState<IndicatorConfig>({
    ema20: true,
    ema50: false,
    ema200: false,
    sma50: false,
    vwap: true,
    bb20: false,
    rsi14: false,
  });

  // Pine Script v5 Editor State
  const [pineEditorOpen, setPineEditorOpen] = useState<boolean>(false);
  const [pineResult, setPineResult] = useState<PineExecutionResult | null>(null);

  // Bar Replay State
  const [replayMode, setReplayMode] = useState<boolean>(false);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(5);
  const [replayIndex, setReplayIndex] = useState<number>(0);

  const theme = CHART_THEMES[chartTheme];

  // Live TradingView-style UTC clock in bottom bar
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setUtcClock(now.toISOString().slice(11, 19) + " (UTC)");
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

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

  useEffect(() => {
    setDrawings([]);
    setPendingPoint(null);
    setPineResult(null);
    setHoveredBar(null);
  }, [symbol]);

  useEffect(() => {
    setReplayPlaying(false);
    setReplayIndex(bars.length > 0 ? bars.length - 1 : 0);
  }, [bars]);

  const heikinBars = useMemo(() => computeHeikinAshi(bars), [bars]);

  const indicatorData = useMemo(() => {
    if (bars.length === 0) {
      return {
        ema20: [] as LinePoint[],
        ema50: [] as LinePoint[],
        ema200: [] as LinePoint[],
        sma50: [] as LinePoint[],
        vwap: [] as LinePoint[],
        bbUpper: [] as LinePoint[],
        bbLower: [] as LinePoint[],
        rsi14: [] as LinePoint[],
      };
    }
    const bb = computeBollingerBands(bars, 20, 2);
    const rsiRaw = computeRSIValues(
      bars.map((b) => b.close),
      14
    );
    const rsi14: LinePoint[] = [];
    for (let i = 0; i < bars.length; i++) {
      const v = rsiRaw[i];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        rsi14.push({ time: bars[i]!.time as UTCTimestamp, value: v });
      }
    }
    return {
      ema20: computeEMA(bars, 20),
      ema50: computeEMA(bars, 50),
      ema200: computeEMA(bars, 200),
      sma50: computeSMA(bars, 50),
      vwap: computeVWAP(bars),
      bbUpper: bb.upper,
      bbLower: bb.lower,
      rsi14,
    };
  }, [bars]);

  // Fast map for live crosshair lookup
  const barByTime = useMemo(() => {
    const m = new Map<number, BarPoint>();
    for (const b of bars) m.set(b.time, b);
    return m;
  }, [bars]);

  const visibleBars = useMemo(() => {
    if (!replayMode || bars.length === 0) return bars;
    const clamped = Math.max(0, Math.min(bars.length - 1, replayIndex));
    return bars.slice(0, clamped + 1);
  }, [bars, replayMode, replayIndex]);

  const visibleDisplayBars = useMemo(() => {
    const src = chartStyle === "heikin" ? heikinBars : bars;
    if (!replayMode || src.length === 0) return src;
    const clamped = Math.max(0, Math.min(src.length - 1, replayIndex));
    return src.slice(0, clamped + 1);
  }, [bars, heikinBars, chartStyle, replayMode, replayIndex]);

  const currentReplayBar = visibleBars[visibleBars.length - 1] ?? null;
  const legendBar = hoveredBar ?? currentReplayBar;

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showIndicatorsMenu) {
          setShowIndicatorsMenu(false);
        } else if (pendingPoint) {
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
  }, [activeTool, expanded, pendingPoint, showIndicatorsMenu]);

  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const getChartHeight = useCallback(() => {
    const rsiOffset = indicators.rsi14 ? 135 : 0;
    if (!expanded) return Math.max(520, 660 - rsiOffset);
    if (typeof window === "undefined") return 760 - rsiOffset;
    return Math.max(460, window.innerHeight - (replayMode ? 240 : 165) - rsiOffset);
  }, [expanded, replayMode, indicators.rsi14]);

  // 1. Initialize Lightweight Charts ONCE per (bars, timeframe, theme, grid)
  useEffect(() => {
    const priceEl = priceRef.current;
    const equityEl = equityRef.current;
    const ddEl = ddRef.current;
    if (!priceEl || !equityEl || !ddEl || bars.length === 0) return;

    const baseChartOptions = {
      layout: {
        background: { type: ColorType.Solid, color: theme.canvasBg },
        textColor: theme.textColor,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: showGrid ? theme.gridColor : "transparent" },
        horzLines: { color: showGrid ? theme.gridColor : "transparent" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: theme.crosshairColor,
          labelBackgroundColor: theme.labelBg,
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: theme.crosshairColor,
          labelBackgroundColor: theme.labelBg,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderColor: theme.borderHex,
      },
      timeScale: {
        borderColor: theme.borderHex,
        timeVisible: timeframe !== "1d",
        secondsVisible: false,
        fixLeftEdge: true,
        fixRightEdge: false,
        rightOffset: 10,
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
      layout: { ...baseChartOptions.layout, background: { type: ColorType.Solid, color: "transparent" } },
      width: equityEl.clientWidth,
      height: 210,
    });
    equityChartRef.current = equityChart;

    const ddChart = createChart(ddEl, {
      ...baseChartOptions,
      layout: { ...baseChartOptions.layout, background: { type: ColorType.Solid, color: "transparent" } },
      width: ddEl.clientWidth,
      height: 210,
    });
    ddChartRef.current = ddChart;

    const candleSeries = priceChart.addSeries(CandlestickSeries, {
      upColor: theme.upColor,
      downColor: theme.downColor,
      borderVisible: true,
      borderUpColor: theme.upColor,
      borderDownColor: theme.downColor,
      wickUpColor: theme.upColor,
      wickDownColor: theme.downColor,
    });
    candleSeriesRef.current = candleSeries;

    const areaSeries = priceChart.addSeries(AreaSeries, {
      lineColor: "#2962ff",
      topColor: "rgba(41, 98, 255, 0.34)",
      bottomColor: "rgba(41, 98, 255, 0.0)",
      lineWidth: 2,
      visible: false,
    });
    areaSeriesRef.current = areaSeries;

    const volSeries = priceChart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
    });
    volSeriesRef.current = volSeries;

    // Built-in Technical Indicator Series
    ema20SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#2962ff",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 20",
    });
    ema50SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#ff9800",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 50",
    });
    ema200SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#ab47bc",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "EMA 200",
    });
    sma50SeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#26c6da",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "SMA 50",
    });
    vwapSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "#e91e63",
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "VWAP",
    });
    bbUpperSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "rgba(38, 166, 154, 0.72)",
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "BB+",
    });
    bbLowerSeriesRef.current = priceChart.addSeries(LineSeries, {
      color: "rgba(38, 166, 154, 0.72)",
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "BB-",
    });

    const plugin = createSeriesMarkers(candleSeries, []);
    markersPluginRef.current = plugin;

    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#2962ff",
      topColor: "rgba(41, 98, 255, 0.30)",
      bottomColor: "rgba(41, 98, 255, 0.0)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    equitySeriesRef.current = equitySeries;

    const ddSeries = ddChart.addSeries(AreaSeries, {
      lineColor: "#ef5350",
      topColor: "rgba(239, 83, 80, 0.02)",
      bottomColor: "rgba(239, 83, 80, 0.28)",
      lineWidth: 1,
      priceFormat: {
        type: "custom",
        formatter: (price: number) => `${price.toFixed(2)}%`,
      },
    });
    ddSeriesRef.current = ddSeries;

    // Crosshair move subscription for TradingView live floating OHLCV legend
    const onCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.time) {
        setHoveredBar(null);
        return;
      }
      const found = barByTime.get(Number(param.time));
      setHoveredBar(found ?? null);
    };
    priceChart.subscribeCrosshairMove(onCrosshairMove);

    const unsubs: Array<() => void> = [
      () => priceChart.unsubscribeCrosshairMove(onCrosshairMove),
    ];

    let syncing = false;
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

    const priceRangeHandler = (range: LogicalRange | null) => {
      if (range && rsiChartRef.current) {
        try {
          rsiChartRef.current.timeScale().setVisibleLogicalRange(range);
        } catch {
          // ignore
        }
      }
      triggerOverlaySync();
    };
    priceChart.timeScale().subscribeVisibleLogicalRangeChange(priceRangeHandler);
    unsubs.push(() =>
      priceChart.timeScale().unsubscribeVisibleLogicalRangeChange(priceRangeHandler)
    );
    syncFrom(equityChart, [ddChart]);
    syncFrom(ddChart, [equityChart]);

    const observer = new ResizeObserver(() => {
      if (priceEl.clientWidth > 0) {
        priceChart.applyOptions({ width: priceEl.clientWidth, height: getChartHeight() });
        if (rsiChartRef.current) {
          rsiChartRef.current.applyOptions({ width: priceEl.clientWidth });
        }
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
      areaSeriesRef.current = null;
      volSeriesRef.current = null;
      equitySeriesRef.current = null;
      ddSeriesRef.current = null;
      markersPluginRef.current = null;
      ema20SeriesRef.current = null;
      ema50SeriesRef.current = null;
      ema200SeriesRef.current = null;
      sma50SeriesRef.current = null;
      vwapSeriesRef.current = null;
      bbUpperSeriesRef.current = null;
      bbLowerSeriesRef.current = null;
      pineSeriesRefs.current = [];
      openPosPriceLinesRef.current = [];
      observer.disconnect();
      unsubs.forEach((fn) => fn());
      [priceChart, equityChart, ddChart].forEach((c) => c.remove());
    };
  }, [bars, timeframe, theme, showGrid, barByTime, getChartHeight, triggerOverlaySync]);

  // Dedicated RSI (14) Sub-Pane Chart Lifecycle when toggled ON
  useEffect(() => {
    if (!indicators.rsi14) {
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
      return;
    }
    const rsiEl = rsiRef.current;
    if (!rsiEl || bars.length === 0) return;

    const rsiChart = createChart(rsiEl, {
      layout: {
        background: { type: ColorType.Solid, color: theme.canvasBg },
        textColor: theme.textColor,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, sans-serif",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: showGrid ? theme.gridColor : "transparent" },
        horzLines: { color: showGrid ? theme.gridColor : "transparent" },
      },
      rightPriceScale: {
        borderColor: theme.borderHex,
      },
      timeScale: {
        borderColor: theme.borderHex,
        visible: false,
        rightOffset: 10,
      },
      width: rsiEl.clientWidth,
      height: 128,
    });
    rsiChartRef.current = rsiChart;

    const rsiLine = rsiChart.addSeries(LineSeries, {
      color: "#9c27b0",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "RSI 14",
    });
    rsiLine.createPriceLine({
      price: 70,
      color: "rgba(239, 83, 80, 0.5)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "70",
    });
    rsiLine.createPriceLine({
      price: 30,
      color: "rgba(38, 166, 154, 0.5)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "30",
    });
    rsiSeriesRef.current = rsiLine;

    return () => {
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
      rsiChart.remove();
    };
  }, [indicators.rsi14, bars, theme, showGrid]);

  // Apply Log / Percentage / Normal Price Scale Mode dynamically
  useEffect(() => {
    const chart = priceChartRef.current;
    if (!chart) return;
    const mode =
      priceScaleMode === "log"
        ? PriceScaleMode.Logarithmic
        : priceScaleMode === "pct"
        ? PriceScaleMode.Percentage
        : PriceScaleMode.Normal;
    chart.priceScale("right").applyOptions({ mode, autoScale: true });
  }, [priceScaleMode]);

  // 2. Sync Data, Chart Style, Indicators, RSI, Pine Plots, Replay Markers & Open Position Lines!
  useEffect(() => {
    const priceChart = priceChartRef.current;
    const candleSeries = candleSeriesRef.current;
    const areaSeries = areaSeriesRef.current;
    const volSeries = volSeriesRef.current;
    const equitySeries = equitySeriesRef.current;
    const ddSeries = ddSeriesRef.current;
    const markersPlugin = markersPluginRef.current;

    if (!priceChart || !candleSeries || !areaSeries || !volSeries || visibleDisplayBars.length === 0) {
      return;
    }

    const cutoffTime = visibleBars[visibleBars.length - 1]!.time;

    // Update Chart Style (Candles, Hollow Candles, Heikin Ashi, or Area)
    const isArea = chartStyle === "area";
    const isHollow = chartStyle === "hollow";
    candleSeries.applyOptions({
      visible: !isArea,
      upColor: isHollow ? "transparent" : theme.upColor,
      downColor: theme.downColor,
      borderVisible: true,
      borderUpColor: theme.upColor,
      borderDownColor: theme.downColor,
      wickUpColor: theme.upColor,
      wickDownColor: theme.downColor,
    });
    areaSeries.applyOptions({ visible: isArea });

    candleSeries.setData(
      visibleDisplayBars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );
    areaSeries.setData(
      visibleBars.map((b) => ({
        time: b.time as UTCTimestamp,
        value: b.close,
      }))
    );

    const hasVolume = visibleBars.some((b) => b.volume > 0);
    volSeries.setData(
      hasVolume
        ? visibleBars.map((b) => ({
            time: b.time as UTCTimestamp,
            value: b.volume,
            color:
              b.close >= b.open ? "rgba(38, 166, 154, 0.28)" : "rgba(239, 83, 80, 0.28)",
          }))
        : []
    );

    const sliceUpTo = <T extends { time: UTCTimestamp }>(arr: T[]): T[] =>
      replayMode ? arr.filter((p) => Number(p.time) <= cutoffTime) : arr;

    ema20SeriesRef.current?.setData(indicators.ema20 ? sliceUpTo(indicatorData.ema20) : []);
    ema50SeriesRef.current?.setData(indicators.ema50 ? sliceUpTo(indicatorData.ema50) : []);
    ema200SeriesRef.current?.setData(indicators.ema200 ? sliceUpTo(indicatorData.ema200) : []);
    sma50SeriesRef.current?.setData(indicators.sma50 ? sliceUpTo(indicatorData.sma50) : []);
    vwapSeriesRef.current?.setData(indicators.vwap ? sliceUpTo(indicatorData.vwap) : []);
    bbUpperSeriesRef.current?.setData(indicators.bb20 ? sliceUpTo(indicatorData.bbUpper) : []);
    bbLowerSeriesRef.current?.setData(indicators.bb20 ? sliceUpTo(indicatorData.bbLower) : []);

    if (indicators.rsi14 && rsiSeriesRef.current) {
      rsiSeriesRef.current.setData(sliceUpTo(indicatorData.rsi14));
      const range = priceChart.timeScale().getVisibleLogicalRange();
      if (range && rsiChartRef.current) {
        rsiChartRef.current.timeScale().setVisibleLogicalRange(range);
      }
    }

    for (const oldSeries of pineSeriesRefs.current) {
      try {
        priceChart.removeSeries(oldSeries);
      } catch {
        // ignore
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

    const barTimes = visibleBars.map((b) => b.time);
    const markers: SeriesMarker<Time>[] = [];
    if (showMarkers && !isArea) {
      for (const t of activeTrades) {
        if (!replayMode || t.entry_unix <= cutoffTime) {
          const entryTime = snapToNearestBarTime(t.entry_unix, barTimes);
          if (entryTime !== null && (!replayMode || entryTime <= cutoffTime)) {
            markers.push({
              time: entryTime as UTCTimestamp,
              position: t.side === "long" ? "belowBar" : "aboveBar",
              color: t.side === "long" ? "#26a69a" : "#ef5350",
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
              color: t.net_pnl_usd >= 0 ? "#2962ff" : "#ff9800",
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
          color: "#2962ff",
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${ot.side.toUpperCase()} (${formatUsd(replayStats.floatingPnl, true)})`,
        })
      );
      if (ot.stop_loss > 0) {
        openPosPriceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ot.stop_loss,
            color: "#ef5350",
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
            color: "#26a69a",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "TP",
          })
        );
      }
    }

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
    visibleDisplayBars,
    chartStyle,
    theme,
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
  }, [expanded, replayMode, indicators.rsi14, getChartHeight, triggerOverlaySync]);

  // TradingView Quick Date-Range Zoom (1D, 5D, 1M, 3M, 6M, 1Y, 2Y, All)
  const applyQuickRange = (days: number | null) => {
    const chart = priceChartRef.current;
    if (!chart || visibleBars.length === 0) return;
    if (days === null) {
      chart.timeScale().fitContent();
      return;
    }
    const lastTime = visibleBars[visibleBars.length - 1]!.time;
    const fromTime = lastTime - days * 86400;
    const fromIdx = visibleBars.findIndex((b) => b.time >= fromTime);
    const startIdx = fromIdx >= 0 ? fromIdx : 0;
    chart.timeScale().setVisibleLogicalRange({
      from: startIdx,
      to: visibleBars.length + 5,
    });
  };

  // TradingView Camera Screenshot PNG Export
  const handleTakeScreenshot = () => {
    const chart = priceChartRef.current;
    if (!chart) return;
    try {
      const canvas = chart.takeScreenshot();
      const link = document.createElement("a");
      link.download = `quantbench-${symbol}-${timeframe}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      // Ignore if canvas cannot be exported
    }
  };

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
          if (dragHandle.handle === "target") return { ...d, targetPrice: pt.price };
          if (dragHandle.handle === "stop") return { ...d, stopPrice: pt.price };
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
    if (dragHandle) setDragHandle(null);
  };

  const sourceLabel =
    dataSource === "massive_live"
      ? "MASSIVE"
      : dataSource.startsWith("massive_proxy_")
      ? `MASSIVE (${dataSource.replace("massive_proxy_", "").toUpperCase()})`
      : "SYNTHETIC";

  const chartPixelWidth = priceRef.current?.clientWidth || 1200;
  const chartPixelHeight = getChartHeight();

  const toolButtons: Array<{
    id: DrawTool;
    label: string;
    hint: string;
    accent?: string;
    icon: React.ReactNode;
  }> = [
    { id: "cursor", label: "Crosshair / Pan", hint: "Navigate chart", icon: <AnimatedCrosshair size={15} /> },
    { id: "trendline", label: "Trendline", hint: "Click 2 points", icon: <AnimatedPenTool size={15} /> },
    { id: "ray", label: "Extended Ray", hint: "Click 2 points (extends right)", accent: "text-sky-300", icon: <TrendingUp className="h-4 w-4" /> },
    { id: "hline", label: "Horizontal Line", hint: "Click price level", icon: <AnimatedMinus size={15} /> },
    { id: "vline", label: "Vertical Line", hint: "Click time bar", accent: "text-indigo-300", icon: <GitCommitHorizontal className="h-4 w-4 rotate-90" /> },
    { id: "fib", label: "Fib Retracement", hint: "Click swing high & low", accent: "text-amber-300", icon: <Layers className="h-4 w-4" /> },
    { id: "zone", label: "Order Block / Box", hint: "Click 2 corners", icon: <AnimatedSquare size={15} /> },
    { id: "measure", label: "Measure Ruler", hint: "Click 2 points for Δ, %, bars", accent: "text-cyan-300", icon: <Ruler className="h-4 w-4" /> },
    { id: "long", label: "Long Position", hint: "Click entry (drag TP/SL)", accent: "text-emerald-400", icon: <AnimatedArrowUpRight size={16} /> },
    { id: "short", label: "Short Position", hint: "Click entry (drag TP/SL)", accent: "text-rose-400", icon: <AnimatedArrowDownRight size={16} /> },
  ];

  const indicatorMeta: Array<{
    key: keyof IndicatorConfig;
    label: string;
    sub: string;
    dot: string;
  }> = [
    { key: "ema20", label: "EMA 20", sub: "Exponential Moving Avg", dot: "#2962ff" },
    { key: "ema50", label: "EMA 50", sub: "Medium Trend EMA", dot: "#ff9800" },
    { key: "ema200", label: "EMA 200", sub: "Institutional Trend", dot: "#ab47bc" },
    { key: "sma50", label: "SMA 50", sub: "Simple Moving Avg", dot: "#26c6da" },
    { key: "vwap", label: "VWAP", sub: "Session Anchored", dot: "#e91e63" },
    { key: "bb20", label: "Bollinger Bands", sub: "20 Period, 2σ", dot: "#26a69a" },
    { key: "rsi14", label: "RSI (14)", sub: "Oscillator Sub-Pane", dot: "#9c27b0" },
  ];

  const activeIndicatorCount = Object.values(indicators).filter(Boolean).length + (pineResult?.plots.length ?? 0);
  const activeToolMeta = toolButtons.find((t) => t.id === activeTool);

  const legendChange = legendBar ? legendBar.close - legendBar.open : 0;
  const legendChangePct =
    legendBar && legendBar.open > 0 ? (legendChange / legendBar.open) * 100 : 0;

  const countBarsBetween = (t1: number, t2: number): number => {
    const lo = Math.min(t1, t2);
    const hi = Math.max(t1, t2);
    let count = 0;
    for (const b of visibleBars) {
      if (b.time >= lo && b.time <= hi) count++;
    }
    return Math.max(1, count - 1);
  };

  const cycleTheme = () => {
    setChartTheme((cur) =>
      cur === "tv-dark" ? "obsidian" : cur === "obsidian" ? "midnight" : "tv-dark"
    );
  };

  return (
    <div id="workbench-charts" className="min-w-0 space-y-4">
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-40 bg-black/85 backdrop-blur-md"
        />
      )}

      {/* TradingView Supercharts Container (Authentic #131722 Slate Canvas + #1e222d Chrome) */}
      <div
        style={{ backgroundColor: theme.canvasBg, borderColor: theme.borderHex }}
        className={`min-w-0 overflow-hidden border shadow-[0_24px_64px_-20px_rgba(0,0,0,0.8)] transition-all ${
          expanded
            ? "fixed inset-2 z-50 flex flex-col rounded-2xl"
            : "rounded-[24px]"
        }`}
      >
        {/* TradingView Top Toolbar */}
        <div
          style={{ backgroundColor: theme.chromeBg, borderColor: theme.borderHex }}
          className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2"
        >
          {/* Left: Ticker + Timeframes + Chart Style + fx Indicators + Bar Replay + Pine */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Ticker Badge */}
            <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1">
              <span className="text-sm font-bold tracking-tight text-white">{symbol}</span>
              {currentReplayBar && (
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"
                  }`}
                >
                  {formatPriceLabel(currentReplayBar.close)}
                </span>
              )}
              <span className="hidden rounded bg-[#2962ff]/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-sky-300 sm:inline">
                {sourceLabel}
              </span>
            </div>

            <div className="mx-0.5 hidden h-5 w-px bg-white/10 sm:block" />

            {/* TradingView Timeframe Buttons */}
            <div
              role="group"
              aria-label="Chart timeframe selector"
              className="inline-flex items-center gap-0.5"
            >
              {CHART_TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  disabled={switchingTimeframe}
                  onClick={() => onChangeTimeframe(tf.id)}
                  className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-[#2962ff]/20 text-[#5b9cf6]"
                      : "text-[#b2b5be] hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <div className="mx-0.5 hidden h-5 w-px bg-white/10 sm:block" />

            {/* Chart Style Selector (Candles / Hollow / Heikin Ashi / Area) */}
            <div className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-[#d1d4dc] hover:bg-white/[0.06]">
              <BarChart3 className="h-3.5 w-3.5 text-[#787b86]" />
              <select
                aria-label="Chart style"
                value={chartStyle}
                onChange={(e) => setChartStyle(e.target.value as ChartStyleType)}
                className="cursor-pointer bg-transparent text-xs font-medium text-[#d1d4dc] outline-none"
              >
                <option value="candles" className="bg-[#1e222d]">Candles</option>
                <option value="hollow" className="bg-[#1e222d]">Hollow Candles</option>
                <option value="heikin" className="bg-[#1e222d]">Heikin Ashi</option>
                <option value="area" className="bg-[#1e222d]">Area</option>
              </select>
            </div>

            <div className="mx-0.5 hidden h-5 w-px bg-white/10 sm:block" />

            {/* TradingView fx Indicators Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowIndicatorsMenu((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  showIndicatorsMenu
                    ? "bg-[#2962ff]/25 text-white"
                    : "text-[#d1d4dc] hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#2962ff]" />
                <span>Indicators</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">
                  {activeIndicatorCount}
                </span>
              </button>

              {showIndicatorsMenu && (
                <div className="absolute top-full left-0 z-40 mt-2 w-64 rounded-xl border border-[#2a2e39] bg-[#1e222d] p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
                  <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="text-xs font-semibold text-white">Technical Indicators</span>
                    <button
                      type="button"
                      onClick={() => setShowIndicatorsMenu(false)}
                      className="text-zinc-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {indicatorMeta.map((ind) => {
                      const on = indicators[ind.key];
                      return (
                        <button
                          key={ind.key}
                          type="button"
                          onClick={() =>
                            setIndicators((prev) => ({ ...prev, [ind.key]: !prev[ind.key] }))
                          }
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                            on
                              ? "bg-[#2962ff]/15 text-white"
                              : "text-zinc-300 hover:bg-white/[0.06]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: ind.dot }}
                            />
                            <div>
                              <div className="text-xs font-medium">{ind.label}</div>
                              <div className="text-[10px] text-zinc-400">{ind.sub}</div>
                            </div>
                          </div>
                          {on && <Check className="h-3.5 w-3.5 text-[#5b9cf6]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* TradingView Bar Replay Button */}
            <button
              type="button"
              onClick={toggleReplayMode}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                replayMode
                  ? "bg-[#2962ff] text-white shadow-[0_0_16px_rgba(41,98,255,0.45)]"
                  : "text-[#d1d4dc] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>{replayMode ? "Exit Replay" : "Replay"}</span>
            </button>

            {/* Pine Editor Button */}
            <button
              type="button"
              onClick={() => setPineEditorOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                pineEditorOpen || pineResult
                  ? "bg-[#26a69a]/20 text-[#26a69a]"
                  : "text-[#d1d4dc] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Pine Editor</span>
            </button>
          </div>

          {/* Right: Markers, Grid, Theme, Screenshot, Expand */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowMarkers((v) => !v)}
              title={showMarkers ? "Hide trade markers" : "Show trade markers"}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                showMarkers
                  ? "bg-[#26a69a]/18 text-[#26a69a]"
                  : "text-[#787b86] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              {showMarkers ? <AnimatedEye size={13} /> : <AnimatedEyeOff size={13} />}
              <span className="hidden md:inline">Trades</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              title={showGrid ? "Hide gridlines" : "Show gridlines"}
              className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                showGrid
                  ? "bg-white/[0.08] text-white"
                  : "text-[#787b86] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              title={`Chart theme: ${theme.label} (click to switch)`}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#b2b5be] transition hover:bg-white/[0.06] hover:text-white"
            >
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{theme.label}</span>
            </button>

            <button
              type="button"
              onClick={handleTakeScreenshot}
              title="Download chart snapshot (PNG)"
              aria-label="Take chart screenshot"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#b2b5be] transition hover:bg-white/[0.06] hover:text-white"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? "Exit fullscreen (Esc)" : "Fullscreen chart"}
              aria-label={expanded ? "Collapse chart" : "Expand chart"}
              className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                expanded
                  ? "bg-[#2962ff] text-white"
                  : "text-[#b2b5be] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              {expanded ? <AnimatedMinimize size={14} /> : <AnimatedMaximize size={14} />}
            </button>
          </div>
        </div>

        {/* Bar Replay Control Bar & Live Backtest PnL Telemetry HUD */}
        {replayMode && (
          <div
            style={{ backgroundColor: theme.chromeBg, borderColor: theme.borderHex }}
            className="border-b px-3.5 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1.5 rounded-md bg-[#2962ff]/20 px-2 py-1 font-mono text-[10px] font-bold text-[#5b9cf6] uppercase">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2962ff]" />
                  Replay
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setReplayPlaying(false);
                    setReplayIndex(computeSmartReplayStart());
                  }}
                  title="Reset replay start"
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={jumpToPrevTrade}
                  title="Previous trade"
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.05] text-zinc-200 hover:bg-white/10"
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
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <StepBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (replayIndex >= bars.length - 1) setReplayIndex(computeSmartReplayStart());
                    setReplayPlaying((p) => !p);
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#2962ff] px-3 text-xs font-semibold text-white transition hover:bg-[#1e53e5]"
                >
                  {replayPlaying ? (
                    <>
                      <Pause className="h-3 w-3 fill-white" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 fill-white" />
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
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                >
                  <StepForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={jumpToNextTrade}
                  title="Jump to next trade"
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-white/[0.06] px-2.5 text-[11px] font-medium text-zinc-100 hover:bg-white/12"
                >
                  <SkipForward className="h-3 w-3" />
                  <span>Next Trade</span>
                </button>

                <div className="ml-1 inline-flex items-center gap-0.5 rounded-md bg-black/35 p-0.5">
                  {REPLAY_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setReplaySpeed(spd)}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        replaySpeed === spd
                          ? "bg-[#2962ff] text-white"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Backtest PnL Telemetry */}
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                <div className="rounded-lg border border-white/10 bg-[#131722] px-2.5 py-1">
                  <span className="text-[9px] text-[#787b86] uppercase">Live Equity</span>
                  <div className="font-semibold text-white">
                    {formatUsd(replayStats.liveEquity)}{" "}
                    <span
                      className={
                        replayStats.liveReturnPct >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"
                      }
                    >
                      ({replayStats.liveReturnPct >= 0 ? "+" : ""}
                      {replayStats.liveReturnPct.toFixed(2)}%)
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#131722] px-2.5 py-1">
                  <span className="text-[9px] text-[#787b86] uppercase">Realized</span>
                  <div
                    className={`font-semibold ${
                      replayStats.realizedPnl >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"
                    }`}
                  >
                    {formatUsd(replayStats.realizedPnl, true)}
                  </div>
                </div>
                <div
                  className={`rounded-lg border px-2.5 py-1 ${
                    replayStats.openTrade
                      ? replayStats.floatingPnl >= 0
                        ? "border-[#26a69a]/50 bg-[#26a69a]/15"
                        : "border-[#ef5350]/50 bg-[#ef5350]/15"
                      : "border-white/10 bg-[#131722]"
                  }`}
                >
                  <span className="text-[9px] text-zinc-400 uppercase">Open PnL</span>
                  <div
                    className={`font-bold ${
                      !replayStats.openTrade
                        ? "text-[#787b86]"
                        : replayStats.floatingPnl >= 0
                        ? "text-[#26a69a]"
                        : "text-[#ef5350]"
                    }`}
                  >
                    {replayStats.openTrade
                      ? `${formatUsd(replayStats.floatingPnl, true)} (${
                          replayStats.liveRMultiple >= 0 ? "+" : ""
                        }${replayStats.liveRMultiple.toFixed(2)}R)`
                      : "FLAT"}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#131722] px-2.5 py-1">
                  <span className="text-[9px] text-[#787b86] uppercase">Trades</span>
                  <div className="text-zinc-200">
                    <strong className="text-white">{replayStats.closedTrades.length}</strong> /{" "}
                    {activeTrades.length}{" "}
                    <span className="text-[#26a69a]">({replayStats.winRate.toFixed(0)}% W)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                type="range"
                min={0}
                max={Math.max(0, bars.length - 1)}
                value={Math.min(replayIndex, Math.max(0, bars.length - 1))}
                onChange={(e) => {
                  setReplayPlaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                aria-label="Bar replay scrubber"
                className="h-1.5 min-w-[200px] flex-1 cursor-pointer accent-[#2962ff]"
              />
              <span className="font-mono text-[10px] text-[#b2b5be] tabular-nums">
                Bar <strong className="text-white">{replayIndex + 1}</strong> / {bars.length}
                {currentReplayBar ? ` • ${formatUtcTimestamp(currentReplayBar.time)}` : ""}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px]">
              {replayStats.openTrade ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-semibold ${
                    replayStats.openTrade.side === "long"
                      ? "border-[#26a69a]/50 bg-[#26a69a]/15 text-[#26a69a]"
                      : "border-[#ef5350]/50 bg-[#ef5350]/15 text-[#ef5350]"
                  }`}
                >
                  <span className="h-1.5 w-1.5 animate-ping rounded-full bg-current" />
                  <span>
                    OPEN {replayStats.openTrade.side.toUpperCase()} {replayStats.openTrade.lots} lots
                    @ {formatPriceLabel(replayStats.openTrade.entry_price)} &bull; SL{" "}
                    {formatPriceLabel(replayStats.openTrade.stop_loss)}
                    {replayStats.openTrade.take_profit
                      ? ` • TP ${formatPriceLabel(replayStats.openTrade.take_profit)}`
                      : ""}
                  </span>
                </span>
              ) : (
                <span className="rounded bg-white/[0.04] px-2 py-0.5 text-[#787b86]">
                  Position: FLAT (scanning next signal…)
                </span>
              )}

              {replayStats.closedTrades
                .slice(-3)
                .reverse()
                .map((ct) => (
                  <span
                    key={ct.trade_id}
                    className={`rounded border px-2 py-0.5 tabular-nums ${
                      ct.net_pnl_usd >= 0
                        ? "border-[#26a69a]/35 bg-[#26a69a]/10 text-[#26a69a]"
                        : "border-[#ef5350]/35 bg-[#ef5350]/10 text-[#ef5350]"
                    }`}
                  >
                    {ct.side.toUpperCase()}{" "}
                    {ct.exit_reason === "take_profit"
                      ? "TP"
                      : ct.exit_reason === "stop_loss"
                      ? "SL"
                      : "EXIT"}{" "}
                    {formatUsd(ct.net_pnl_usd, true)}
                  </span>
                ))}
            </div>
          </div>
        )}

        {/* Active Drawing Tool Hint */}
        {activeTool !== "cursor" && (
          <div className="flex items-center justify-between border-b border-[#2962ff]/30 bg-[#2962ff]/15 px-4 py-1.5 font-mono text-[11px] text-sky-100">
            <span>
              Drawing: <strong>{activeToolMeta?.label}</strong> — {activeToolMeta?.hint}
              {pendingPoint ? " (click second point)" : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTool("cursor");
                setPendingPoint(null);
              }}
              className="rounded bg-black/40 px-2 py-0.5 text-[10px] text-zinc-200 hover:text-white"
            >
              Cancel (Esc)
            </button>
          </div>
        )}

        {/* Main Superchart Body: TradingView Left Tool Dock + Canvas + Floating OHLCV Legend + RSI Pane */}
        <div className="relative flex min-w-0 flex-1">
          {/* TradingView Left Vertical Drawing Dock */}
          <div
            style={{ backgroundColor: theme.chromeBg, borderColor: theme.borderHex }}
            aria-label="Chart drawing tools"
            className="flex w-11 shrink-0 flex-col items-center gap-1 border-r py-2"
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
                  className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                    isSelected
                      ? "bg-[#2962ff] text-white shadow-[0_0_12px_rgba(41,98,255,0.45)]"
                      : `hover:bg-white/[0.08] ${tool.accent || "text-[#b2b5be] hover:text-white"}`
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
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#b2b5be] transition hover:bg-white/[0.08] hover:text-white disabled:opacity-30"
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
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-[#b2b5be] transition hover:bg-[#ef5350]/20 hover:text-[#ef5350] disabled:opacity-30"
            >
              <AnimatedTrash size={14} />
              {drawings.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2962ff] px-1 font-mono text-[9px] font-bold text-white">
                  {drawings.length}
                </span>
              )}
            </button>
          </div>

          {/* Chart Canvas Column (Candles + Floating Legend + Optional RSI Pane) */}
          <div className="relative flex min-w-0 flex-1 flex-col">
            <div
              className={`relative min-w-0 flex-1 transition-opacity ${
                switchingTimeframe ? "opacity-55" : "opacity-100"
              }`}
            >
              {/* TradingView Floating Top-Left Interactive OHLCV & Active Indicators Legend */}
              {legendBar && (
                <div className="pointer-events-none absolute top-2.5 left-3 z-10 max-w-[80%] space-y-1 select-none">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                    <span className="font-semibold text-[#d1d4dc]">
                      {symbol} &middot; {timeframe.toUpperCase()} &middot; {sourceLabel}
                    </span>
                    <span className="inline-flex h-2 w-2 rounded-full bg-[#26a69a]" />
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                      <span className="text-[#787b86]">
                        O{" "}
                        <span className={legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}>
                          {formatPriceLabel(legendBar.open)}
                        </span>
                      </span>
                      <span className="text-[#787b86]">
                        H{" "}
                        <span className={legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}>
                          {formatPriceLabel(legendBar.high)}
                        </span>
                      </span>
                      <span className="text-[#787b86]">
                        L{" "}
                        <span className={legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}>
                          {formatPriceLabel(legendBar.low)}
                        </span>
                      </span>
                      <span className="text-[#787b86]">
                        C{" "}
                        <span className={legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}>
                          {formatPriceLabel(legendBar.close)}
                        </span>
                      </span>
                      <span
                        className={`font-semibold ${
                          legendChange >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"
                        }`}
                      >
                        {legendChange >= 0 ? "+" : ""}
                        {formatPriceLabel(legendChange)} ({legendChangePct >= 0 ? "+" : ""}
                        {legendChangePct.toFixed(2)}%)
                      </span>
                      {legendBar.volume > 0 && (
                        <span className="text-[#787b86]">
                          Vol <span className="text-[#d1d4dc]">{Math.round(legendBar.volume).toLocaleString()}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Active Indicator Chips right inside the TradingView legend */}
                  <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                    {indicatorMeta
                      .filter((ind) => indicators[ind.key])
                      .map((ind) => (
                        <span
                          key={ind.key}
                          className="inline-flex items-center gap-1 rounded bg-[#131722]/75 px-1.5 py-0.5 font-mono text-[10px] text-[#d1d4dc] backdrop-blur-sm"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: ind.dot }}
                          />
                          <span>{ind.label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setIndicators((prev) => ({ ...prev, [ind.key]: false }))
                            }
                            aria-label={`Remove ${ind.label}`}
                            className="ml-0.5 text-[#787b86] hover:text-white"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    {pineResult && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#2962ff]/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                        <Sparkles className="h-2.5 w-2.5" />
                        <span>{pineResult.scriptName}</span>
                        <button
                          type="button"
                          onClick={() => setPineResult(null)}
                          className="ml-0.5 text-sky-300 hover:text-white"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div
                ref={priceRef}
                style={{ minHeight: `${chartPixelHeight}px` }}
                className="relative z-0 w-full"
              />

              {/* Interactive SVG Drawing Layer (z-20 above Lightweight Charts canvases) */}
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
                          stroke="#2962ff"
                          strokeWidth={1.5}
                          strokeDasharray="6 4"
                        />
                        <rect
                          x={Math.max(8, chartPixelWidth - 135)}
                          y={pt.y - 10}
                          width={68}
                          height={20}
                          rx={4}
                          fill="#2962ff"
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
                          stroke="#2962ff"
                          strokeWidth={1.5}
                          strokeDasharray="5 4"
                        />
                        <rect
                          x={Math.max(4, pt.x - 58)}
                          y={8}
                          width={116}
                          height={20}
                          rx={4}
                          fill="#2962ff"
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
                          stroke={d.kind === "ray" ? "#26c6da" : "#2962ff"}
                          strokeWidth={2}
                        />
                        <circle cx={p1.x} cy={p1.y} r={4} fill="#2962ff" stroke="#131722" strokeWidth={1.5} />
                        <circle cx={p2.x} cy={p2.y} r={4} fill="#2962ff" stroke="#131722" strokeWidth={1.5} />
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
                          rx={2}
                          fill={pos ? "rgba(38, 166, 154, 0.18)" : "rgba(239, 83, 80, 0.18)"}
                          stroke={pos ? "#26a69a" : "#ef5350"}
                          strokeWidth={1.25}
                          strokeDasharray="4 3"
                        />
                        <rect
                          x={rx + rw / 2 - 86}
                          y={ry + rh / 2 - 14}
                          width={172}
                          height={28}
                          rx={6}
                          fill={pos ? "#26a69a" : "#ef5350"}
                        />
                        <text
                          x={rx + rw / 2}
                          y={ry + rh / 2 + 4}
                          textAnchor="middle"
                          fill="#FFFFFF"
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
                    return (
                      <rect
                        key={d.id}
                        x={Math.min(p1.x, p2.x)}
                        y={Math.min(p1.y, p2.y)}
                        width={Math.max(8, Math.abs(p2.x - p1.x))}
                        height={Math.max(8, Math.abs(p2.y - p1.y))}
                        rx={2}
                        fill="rgba(41, 98, 255, 0.16)"
                        stroke="rgba(91, 156, 246, 0.8)"
                        strokeWidth={1.5}
                      />
                    );
                  }

                  // TradingView Long & Short Position R:R Tool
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
                        fill="rgba(38, 166, 154, 0.22)"
                        stroke="rgba(38, 166, 154, 0.85)"
                        strokeWidth={1}
                      />
                      <rect
                        x={boxX}
                        y={slTop}
                        width={boxW}
                        height={slH}
                        fill="rgba(239, 83, 80, 0.22)"
                        stroke="rgba(239, 83, 80, 0.85)"
                        strokeWidth={1}
                      />
                      <line
                        x1={boxX}
                        y1={pEntry.y}
                        x2={boxX + boxW}
                        y2={pEntry.y}
                        stroke="#d1d4dc"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                      />
                      <rect
                        x={boxX + 6}
                        y={pEntry.y - 11}
                        width={Math.min(boxW - 12, 162)}
                        height={22}
                        rx={4}
                        fill="rgba(19, 23, 34, 0.92)"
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
                        fill="#26a69a"
                        fontSize={10}
                        fontFamily="monospace"
                      >
                        Target: {formatPriceLabel(d.targetPrice)} (+{tpPct.toFixed(2)}%)
                      </text>
                      <text
                        x={boxX + 8}
                        y={slTop + slH - 5}
                        fill="#ef5350"
                        fontSize={10}
                        fontFamily="monospace"
                      >
                        Stop: {formatPriceLabel(d.stopPrice)} (-{slPct.toFixed(2)}%)
                      </text>
                      <circle
                        cx={boxX + boxW * 0.5}
                        cy={pTarget.y}
                        r={5.5}
                        fill="#26a69a"
                        stroke="#131722"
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
                        fill="#ef5350"
                        stroke="#131722"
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
                        stroke="#2962ff"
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
                        fill="#2962ff"
                        stroke="#131722"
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
                          stroke="#2962ff"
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
                          fill="rgba(41, 98, 255, 0.14)"
                          stroke="#5b9cf6"
                          strokeDasharray="4 4"
                        />
                      );
                    }
                    return null;
                  })()}
              </svg>
            </div>

            {/* Optional Synced RSI (14) Oscillator Sub-Pane */}
            {indicators.rsi14 && (
              <div style={{ borderColor: theme.borderHex }} className="relative border-t">
                <span className="pointer-events-none absolute top-1.5 left-3 z-10 font-mono text-[10px] font-semibold text-[#ce93d8]">
                  RSI (14, close)
                </span>
                <div ref={rsiRef} className="w-full" />
              </div>
            )}
          </div>
        </div>

        {/* TradingView Bottom Status & Quick-Range Bar */}
        <div
          style={{ backgroundColor: theme.chromeBg, borderColor: theme.borderHex }}
          className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-1">
            {QUICK_RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => applyQuickRange(r.days)}
                className="rounded px-2 py-0.5 font-medium text-[#b2b5be] transition hover:bg-white/[0.08] hover:text-white"
              >
                {r.label}
              </button>
            ))}

            <div className="mx-1 h-3.5 w-px bg-white/10" />

            <button
              type="button"
              disabled={switchingTimeframe}
              onClick={() => onToggleFullHistory(!fullHistory)}
              className={`rounded px-2 py-0.5 font-mono text-[10px] transition ${
                fullHistory
                  ? "bg-[#2962ff]/20 text-[#5b9cf6]"
                  : "text-[#b2b5be] hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              {fullHistory ? "Dataset: Full 2Y" : "Dataset: Run Span"}
            </button>
            <span className="hidden font-mono text-[10px] text-[#787b86] md:inline">
              ({barsDownsampled
                ? `${originalBarCount.toLocaleString()} → ${bars.length.toLocaleString()} bars`
                : `${bars.length.toLocaleString()} bars`})
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-[#b2b5be]">
            <span className="hidden tabular-nums sm:inline">{utcClock}</span>
            <div className="h-3.5 w-px bg-white/10" />
            <button
              type="button"
              onClick={() => setPriceScaleMode((m) => (m === "pct" ? "normal" : "pct"))}
              title="Toggle Percentage Scale"
              className={`rounded px-1.5 py-0.5 transition ${
                priceScaleMode === "pct"
                  ? "bg-[#2962ff]/25 font-bold text-[#5b9cf6]"
                  : "hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              %
            </button>
            <button
              type="button"
              onClick={() => setPriceScaleMode((m) => (m === "log" ? "normal" : "log"))}
              title="Toggle Logarithmic Scale"
              className={`rounded px-1.5 py-0.5 transition ${
                priceScaleMode === "log"
                  ? "bg-[#2962ff]/25 font-bold text-[#5b9cf6]"
                  : "hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              log
            </button>
            <button
              type="button"
              onClick={() => {
                setPriceScaleMode("normal");
                priceChartRef.current?.timeScale().fitContent();
              }}
              title="Auto-fit price & time scale"
              className={`rounded px-1.5 py-0.5 transition ${
                priceScaleMode === "normal"
                  ? "text-[#5b9cf6]"
                  : "hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              auto
            </button>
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

      {/* Synced Equity & Drawdown Panes */}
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
