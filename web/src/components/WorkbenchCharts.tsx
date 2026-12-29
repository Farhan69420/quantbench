"use client";

import React, { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { BarPoint, EquityPoint, Timeframe, TradeRow } from "@/lib/types";

const CHART_TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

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

    // Generous expanded primary chart height (520px) for commanding fintech screen coverage
    const priceChart = createChart(priceEl, {
      ...baseChartOptions,
      width: priceEl.clientWidth,
      height: 520,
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
      upColor: "#6EE7B7",
      downColor: "#FB7185",
      borderVisible: false,
      wickUpColor: "#6EE7B7",
      wickDownColor: "#FB7185",
    });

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
          color: b.close >= b.open ? "rgba(110, 231, 183, 0.24)" : "rgba(251, 113, 133, 0.24)",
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
          color: t.side === "long" ? "#6EE7B7" : "#FB7185",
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
    createSeriesMarkers(candleSeries, markers);

    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#C4B5FD",
      topColor: "rgba(167, 139, 250, 0.36)",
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
      lineColor: "#FDE68A",
      topColor: "rgba(253, 230, 138, 0.02)",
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
      syncFrom(equityChart, [ddChart]);
      syncFrom(ddChart, [equityChart]);
    }

    const observer = new ResizeObserver(() => {
      if (priceEl.clientWidth > 0) {
        priceChart.applyOptions({ width: priceEl.clientWidth });
      }
      if (equityEl.clientWidth > 0) {
        equityChart.applyOptions({ width: equityEl.clientWidth });
      }
      if (ddEl.clientWidth > 0) {
        ddChart.applyOptions({ width: ddEl.clientWidth });
      }
    });
    observer.observe(priceEl);

    return () => {
      priceChartRef.current = null;
      observer.disconnect();
      unsubs.forEach((fn) => fn());
      charts.forEach((c) => c.remove());
    };
  }, [bars, equityCurve, trades, timeframe]);

  const dateSpan = formatDateSpan(bars);
  const sourceLabel =
    dataSource === "massive_live"
      ? "Massive Live"
      : dataSource.startsWith("massive_proxy_")
      ? `Massive (${dataSource.replace("massive_proxy_", "").toUpperCase()} Proxy)`
      : "Synthetic Data";

  return (
    <div id="workbench-charts" className="min-w-0 space-y-4">
      {/* Expanded 520px Price + Volume + Markers Liquid Glass Pane */}
      <div className="liquid-glass min-w-0 overflow-hidden rounded-[28px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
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
            <span className="rounded-full border border-violet-300/30 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
              {barsDownsampled
                ? `${originalBarCount.toLocaleString()} → ${bars.length.toLocaleString()} bars`
                : `${bars.length.toLocaleString()} native bars`}
            </span>
          </div>

          {/* Interactive 5-Timeframe Switcher + Full 2Y / Fit Controls right on the Chart Header */}
          <div className="flex flex-wrap items-center gap-2.5">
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
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-white text-zinc-950 shadow-[0_0_16px_rgba(255,255,255,0.28)]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => priceChartRef.current?.timeScale().fitContent()}
              className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-zinc-300 transition hover:border-violet-300/45 hover:text-white"
            >
              Fit All
            </button>

            <div className="hidden items-center gap-3 font-mono text-[11px] text-zinc-400 xl:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-300" /> Long
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> Short
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-violet-300" /> Target
              </span>
            </div>
          </div>
        </div>

        <div className={`px-2 pb-2 transition-opacity ${switchingTimeframe ? "opacity-55" : "opacity-100"}`}>
          <div ref={priceRef} className="min-h-[520px] w-full" />
        </div>
      </div>

      {/* Synced Equity & Drawdown Panes */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="liquid-glass liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/8 px-5 py-3">
            <span className="text-xs font-semibold text-white">Portfolio Equity Curve</span>
            <span className="rounded-full border border-violet-300/30 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
              USD &bull; Synced
            </span>
          </div>
          <div className="px-2 pb-2">
            <div ref={equityRef} className="w-full" />
          </div>
        </div>

        <div className="liquid-glass liquid-glass-hover min-w-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-white/8 px-5 py-3">
            <span className="text-xs font-semibold text-white">Drawdown Profile</span>
            <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2.5 py-0.5 font-mono text-[10px] text-amber-200">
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
