"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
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
import type { BarPoint, EquityPoint, Timeframe, TradeRow } from "@/lib/types";

const CHART_TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

type DrawTool = "cursor" | "trendline" | "hline" | "zone" | "long" | "short";

interface AnchorPoint {
  time: number;
  price: number;
}

type ChartDrawing =
  | { id: string; kind: "trendline"; a: AnchorPoint; b: AnchorPoint }
  | { id: string; kind: "hline"; price: number }
  | { id: string; kind: "zone"; a: AnchorPoint; b: AnchorPoint }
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
}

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
}: WorkbenchChartsProps) {
  const priceRef = useRef<HTMLDivElement | null>(null);
  const equityRef = useRef<HTMLDivElement | null>(null);
  const ddRef = useRef<HTMLDivElement | null>(null);
  const priceChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  // TradingView-style interactive controls
  const [expanded, setExpanded] = useState<boolean>(false);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [pendingPoint, setPendingPoint] = useState<AnchorPoint | null>(null);
  const [hoverPoint, setHoverPoint] = useState<AnchorPoint | null>(null);
  const [dragHandle, setDragHandle] = useState<DragHandleState | null>(null);
  const [, setRenderTick] = useState<number>(0);

  const triggerOverlaySync = useCallback(() => {
    setRenderTick((t) => (t + 1) % 1_000_000);
  }, []);

  // Reset drawings cleanly when switching symbol
  useEffect(() => {
    setDrawings([]);
    setPendingPoint(null);
  }, [symbol]);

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

  const getChartHeight = useCallback(() => {
    if (!expanded) return 520;
    if (typeof window === "undefined") return 720;
    return Math.max(540, window.innerHeight - 135);
  }, [expanded]);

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
        fixRightEdge: true,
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
      height: 205,
    });

    const ddChart = createChart(ddEl, {
      ...baseChartOptions,
      width: ddEl.clientWidth,
      height: 205,
    });

    const candleSeries = priceChart.addSeries(CandlestickSeries, {
      upColor: "#34D399",
      downColor: "#FB7185",
      borderVisible: false,
      wickUpColor: "#34D399",
      wickDownColor: "#FB7185",
    });
    candleSeriesRef.current = candleSeries;

    candleSeries.setData(
      bars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    const hasVolume = bars.some((b) => b.volume > 0);
    if (hasVolume) {
      const volSeries = priceChart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.volume,
          color: b.close >= b.open ? "rgba(52, 211, 153, 0.22)" : "rgba(251, 113, 133, 0.22)",
        }))
      );
    }

    const barTimes = bars.map((b) => b.time);
    const markers: SeriesMarker<Time>[] = [];
    for (const t of trades) {
      const entryTime = snapToNearestBarTime(t.entry_unix, barTimes);
      if (entryTime !== null) {
        markers.push({
          time: entryTime as UTCTimestamp,
          position: t.side === "long" ? "belowBar" : "aboveBar",
          color: t.side === "long" ? "#34D399" : "#FB7185",
          shape: t.side === "long" ? "arrowUp" : "arrowDown",
          text: `${t.side === "long" ? "BUY" : "SELL"} ${t.lots}`,
        });
      }
      const exitTime = snapToNearestBarTime(t.exit_unix, barTimes);
      if (exitTime !== null) {
        markers.push({
          time: exitTime as UTCTimestamp,
          position: t.side === "long" ? "aboveBar" : "belowBar",
          color: t.net_pnl_usd >= 0 ? "#C4B5FD" : "#FDE68A",
          shape: "circle",
          text: t.exit_reason === "take_profit" ? "TP" : t.exit_reason === "stop_loss" ? "SL" : "EXIT",
        });
      }
    }
    markers.sort((a, b) => Number(a.time) - Number(b.time));
    const plugin = createSeriesMarkers(candleSeries, showMarkers ? markers : []);
    markersPluginRef.current = plugin;

    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#A78BFA",
      topColor: "rgba(167, 139, 250, 0.32)",
      bottomColor: "rgba(167, 139, 250, 0.0)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    equitySeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: pt.equity,
      }))
    );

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
    ddSeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: -Math.abs(pt.drawdown_pct),
      }))
    );

    priceChart.timeScale().fitContent();
    equityChart.timeScale().fitContent();
    ddChart.timeScale().fitContent();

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

    const sameScale = bars.length === equityCurve.length;
    if (sameScale) {
      syncFrom(priceChart, [equityChart, ddChart]);
      syncFrom(equityChart, [priceChart, ddChart]);
      syncFrom(ddChart, [priceChart, equityChart]);
    } else {
      const priceRangeHandler = () => triggerOverlaySync();
      priceChart.timeScale().subscribeVisibleLogicalRangeChange(priceRangeHandler);
      unsubs.push(() =>
        priceChart.timeScale().unsubscribeVisibleLogicalRangeChange(priceRangeHandler)
      );
      syncFrom(equityChart, [ddChart]);
      syncFrom(ddChart, [equityChart]);
    }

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

    triggerOverlaySync();

    return () => {
      priceChartRef.current = null;
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
      observer.disconnect();
      unsubs.forEach((fn) => fn());
      charts.forEach((c) => c.remove());
    };
  }, [bars, equityCurve, trades, timeframe, getChartHeight, showMarkers, triggerOverlaySync]);

  // Resize chart smoothly when toggling expanded fullscreen mode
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
  }, [expanded, getChartHeight, triggerOverlaySync]);

  // Helper: convert client pointer coordinates -> (time, price) in chart data space
  const clientToDataPoint = useCallback(
    (clientX: number, clientY: number): AnchorPoint | null => {
      const chart = priceChartRef.current;
      const series = candleSeriesRef.current;
      const el = priceRef.current;
      if (!chart || !series || !el || bars.length === 0) return null;

      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const price = series.coordinateToPrice(y);
      if (price === null || !Number.isFinite(Number(price))) return null;

      const rawTime = chart.timeScale().coordinateToTime(x);
      if (rawTime !== null) {
        return { time: Number(rawTime), price: Number(price) };
      }

      // Fallback via logical index when clicking near right edge
      const logical = chart.timeScale().coordinateToLogical(x);
      if (logical !== null) {
        const idx = Math.max(0, Math.min(bars.length - 1, Math.round(Number(logical))));
        const b = bars[idx];
        if (b) return { time: b.time, price: Number(price) };
      }
      return null;
    },
    [bars]
  );

  // Helper: convert chart data (time, price) -> SVG pixel (x, y)
  const dataToPixel = useCallback(
    (time: number, price: number): { x: number; y: number } | null => {
      const chart = priceChartRef.current;
      const series = candleSeriesRef.current;
      if (!chart || !series || bars.length === 0) return null;

      const y = series.priceToCoordinate(price);
      if (y === null) return null;

      let x = chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      if (x === null) {
        const snapped = snapToNearestBarTime(
          time,
          bars.map((b) => b.time)
        );
        if (snapped !== null) {
          x = chart.timeScale().timeToCoordinate(snapped as UTCTimestamp);
        }
      }
      if (x === null) return null;
      return { x: Number(x), y: Number(y) };
    },
    [bars]
  );

  // Estimate default TP/SL distances from visible candle range so Long/Short projector drops at realistic scale
  const estimateDefaultRiskOffset = useCallback(
    (entryPrice: number): number => {
      if (bars.length < 2) return entryPrice * 0.005;
      const sample = bars.slice(-Math.min(60, bars.length));
      const hi = Math.max(...sample.map((b) => b.high));
      const lo = Math.min(...sample.map((b) => b.low));
      const span = hi - lo;
      return span > 0 ? span * 0.14 : entryPrice * 0.005;
    },
    [bars]
  );

  const estimateProjectionEndTime = useCallback(
    (entryTime: number): number => {
      if (bars.length < 2) return entryTime + 3600 * 6;
      const idx = bars.findIndex((b) => b.time >= entryTime);
      const safeIdx = idx === -1 ? bars.length - 1 : idx;
      const spanBars = Math.max(10, Math.round(bars.length * 0.08));
      const endIdx = Math.min(bars.length - 1, safeIdx + spanBars);
      const targetBar = bars[endIdx];
      return targetBar && targetBar.time > entryTime
        ? targetBar.time
        : bars[bars.length - 1]!.time;
    },
    [bars]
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

    if (activeTool === "trendline" || activeTool === "zone") {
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
          // Shift entire projector vertically when dragging entry line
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

  const chartPixelWidth = priceRef.current?.clientWidth || 1000;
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
      id: "hline",
      label: "Horizontal Level",
      hint: "Click price level",
      icon: <AnimatedMinus size={15} />,
    },
    {
      id: "zone",
      label: "Supply / Demand Box",
      hint: "Click 2 corners",
      icon: <AnimatedSquare size={15} />,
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

  const activeToolMeta = toolButtons.find((t) => t.id === activeTool);

  return (
    <div id="workbench-charts" className="min-w-0 space-y-4">
      {/* Backdrop Dimmer when Chart is Expanded Fullscreen */}
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-md"
        />
      )}

      {/* Primary Candlestick Chart + TradingView Drawing Tools + Expandable Fullscreen */}
      <div
        className={`liquid-glass min-w-0 overflow-hidden transition-all ${
          expanded
            ? "fixed inset-3 z-50 flex flex-col rounded-[28px] border-white/15 bg-[#0e0f15]/95"
            : "rounded-[28px]"
        }`}
      >
        {/* Chart Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/8 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold tracking-tight text-white">
              {symbol}{" "}
              <span className="font-mono text-xs text-violet-300">&bull; {timeframe.toUpperCase()}</span>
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
            <span className="hidden rounded-full border border-violet-300/30 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200 sm:inline-flex">
              {barsDownsampled
                ? `${originalBarCount.toLocaleString()} → ${bars.length.toLocaleString()} bars`
                : `${bars.length.toLocaleString()} native bars`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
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
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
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
                  className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-white text-zinc-950 shadow-[0_0_16px_rgba(255,255,255,0.28)]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {/* Toggle Trade Markers (clean view for drawing) */}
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

        {/* Body: Left TradingView Drawing Toolbar + Candlestick Canvas + Interactive SVG Overlay */}
        <div className="relative flex min-w-0 flex-1">
          {/* TradingView-Style Left Vertical Drawing Tool Dock */}
          <div
            aria-label="Chart drawing tools"
            className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-white/8 bg-black/30 py-2.5"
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

          {/* Chart Canvas + Pinned SVG Drawing & Long/Short Projector Layer */}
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

            {/* Interactive SVG Drawing Layer (z-20 sits cleanly above Lightweight Charts z-1/z-2 canvases) */}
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
                  const pt = dataToPixel(bars[bars.length - 1]?.time || 0, d.price);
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

                if (d.kind === "trendline") {
                  const p1 = dataToPixel(d.a.time, d.a.price);
                  const p2 = dataToPixel(d.b.time, d.b.price);
                  if (!p1 || !p2) return null;
                  return (
                    <g key={d.id}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#38BDF8"
                        strokeWidth={2}
                      />
                      <circle cx={p1.x} cy={p1.y} r={4} fill="#38BDF8" stroke="#09090B" strokeWidth={1.5} />
                      <circle cx={p2.x} cy={p2.y} r={4} fill="#38BDF8" stroke="#09090B" strokeWidth={1.5} />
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
                    {/* Profit Target Zone (Emerald) */}
                    <rect
                      x={boxX}
                      y={tpTop}
                      width={boxW}
                      height={tpH}
                      fill="rgba(16, 185, 129, 0.22)"
                      stroke="rgba(52, 211, 153, 0.8)"
                      strokeWidth={1}
                    />
                    {/* Stop Loss Zone (Rose) */}
                    <rect
                      x={boxX}
                      y={slTop}
                      width={boxW}
                      height={slH}
                      fill="rgba(244, 63, 94, 0.22)"
                      stroke="rgba(251, 113, 133, 0.8)"
                      strokeWidth={1}
                    />
                    {/* Entry Baseline */}
                    <line
                      x1={boxX}
                      y1={pEntry.y}
                      x2={boxX + boxW}
                      y2={pEntry.y}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />

                    {/* Live TradingView R:R & Target/Stop Labels */}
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

                    {/* Draggable TP, Entry, SL, and Width Handles */}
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

              {/* Live Preview while placing 2-point Trendline or Zone Box */}
              {pendingPoint && hoverPoint && (() => {
                const p1 = dataToPixel(pendingPoint.time, pendingPoint.price);
                const p2 = dataToPixel(hoverPoint.time, hoverPoint.price);
                if (!p1 || !p2) return null;
                if (activeTool === "trendline") {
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
                if (activeTool === "zone") {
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

      {/* Synced Equity & Drawdown Panes */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="bento-lavender liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <span className="text-xs font-semibold text-white">Portfolio Equity Curve</span>
            <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
              USD &bull; Synced
            </span>
          </div>
          <div className="px-2 pb-2">
            <div ref={equityRef} className="w-full" />
          </div>
        </div>

        <div className="bento-peach liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <span className="text-xs font-semibold text-white">Drawdown Profile</span>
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
