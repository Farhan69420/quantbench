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
        background: { type: ColorType.Solid, color: "#0f1012" },
        textColor: "#8a92a0",
        fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.03)" },
        horzLines: { color: "rgba(255, 255, 255, 0.03)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#313640", labelBackgroundColor: "#1b1e23" },
        horzLine: { color: "#313640", labelBackgroundColor: "#1b1e23" },
      },
      rightPriceScale: {
        borderColor: "#22252b",
      },
      timeScale: {
        borderColor: "#22252b",
        timeVisible: timeframe !== "1d",
        secondsVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
      },
    };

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
      upColor: "#0ecb81",
      downColor: "#f6465d",
      borderVisible: false,
      wickUpColor: "#0ecb81",
      wickDownColor: "#f6465d",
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
        scaleMargins: { top: 0.85, bottom: 0 },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.volume,
          color: b.close >= b.open ? "rgba(14, 203, 129, 0.2)" : "rgba(246, 70, 93, 0.2)",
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
          color: t.side === "long" ? "#0ecb81" : "#f6465d",
          shape: t.side === "long" ? "arrowUp" : "arrowDown",
          text: `${t.side === "long" ? "BUY" : "SELL"} ${t.lots}`,
        });
      }
      const exitTime = snapToNearestBarTime(t.exit_unix, barTimes);
      if (exitTime !== null) {
        markers.push({
          time: exitTime as UTCTimestamp,
          position: t.side === "long" ? "aboveBar" : "belowBar",
          color: t.net_pnl_usd >= 0 ? "#5e6ad2" : "#f0b90b",
          shape: "circle",
          text: t.exit_reason === "take_profit" ? "TP" : t.exit_reason === "stop_loss" ? "SL" : "EXIT",
        });
      }
    }
    markers.sort((a, b) => Number(a.time) - Number(b.time));
    createSeriesMarkers(candleSeries, markers);

    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#5e6ad2",
      topColor: "rgba(94, 106, 210, 0.26)",
      bottomColor: "rgba(94, 106, 210, 0.0)",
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
      lineColor: "#f6465d",
      topColor: "rgba(246, 70, 93, 0.02)",
      bottomColor: "rgba(246, 70, 93, 0.22)",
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
      ? `Massive ${dataSource.replace("massive_proxy_", "").toUpperCase()} Proxy`
      : "Synthetic";

  return (
    <div id="workbench-charts" className="min-w-0 space-y-4">
      {/* Primary 520px Institutional Candlestick Pane */}
      <div className="qb-panel min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22252b] bg-[#141619] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[13px] font-semibold text-[#f3f4f6]">
              {symbol} <span className="text-[#68707d]">/ {timeframe.toUpperCase()}</span>
            </span>
            <span
              className={`rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                dataSource.startsWith("massive_")
                  ? "border-[#0ecb81]/25 bg-[#0ecb81]/10 text-[#0ecb81]"
                  : "border-[#f0b90b]/30 bg-[#f0b90b]/10 text-[#f0b90b]"
              }`}
            >
              {sourceLabel}
            </span>
            {dateSpan && (
              <span className="font-mono text-[11px] text-[#a1a7b3]">{dateSpan}</span>
            )}
            <span className="font-mono text-[11px] text-[#68707d] tabular-nums">
              {barsDownsampled
                ? `${originalBarCount.toLocaleString()} → ${bars.length.toLocaleString()} bars`
                : `${bars.length.toLocaleString()} bars`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Full 2Y vs Run Span Segmented Switch */}
            <div
              role="group"
              aria-label="Chart range mode"
              className="inline-flex items-center rounded-[6px] border border-[#22252b] bg-[#0f1012] p-0.5"
            >
              <button
                type="button"
                disabled={switchingTimeframe}
                onClick={() => onToggleFullHistory(true)}
                className={`rounded-[4px] px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  fullHistory
                    ? "bg-[#1b1e23] font-medium text-[#f3f4f6]"
                    : "text-[#68707d] hover:text-[#d0d6e0]"
                }`}
              >
                Full 2Y
              </button>
              <button
                type="button"
                disabled={switchingTimeframe}
                onClick={() => onToggleFullHistory(false)}
                className={`rounded-[4px] px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  !fullHistory
                    ? "bg-[#1b1e23] font-medium text-[#f3f4f6]"
                    : "text-[#68707d] hover:text-[#d0d6e0]"
                }`}
              >
                Run Span
              </button>
            </div>

            {/* 5-Timeframe Switcher */}
            <div
              role="group"
              aria-label="Chart timeframe selector"
              className="inline-flex items-center rounded-[6px] border border-[#22252b] bg-[#0f1012] p-0.5"
            >
              {CHART_TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  disabled={switchingTimeframe}
                  onClick={() => onChangeTimeframe(tf.id)}
                  className={`rounded-[4px] px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    timeframe === tf.id
                      ? "bg-[#f3f4f6] font-medium text-[#08090a]"
                      : "text-[#8a92a0] hover:text-[#f3f4f6]"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => priceChartRef.current?.timeScale().fitContent()}
              className="rounded-[6px] border border-[#22252b] bg-[#0f1012] px-2.5 py-1 font-mono text-[11px] text-[#a1a7b3] transition-colors hover:border-[#313640] hover:text-[#f3f4f6]"
            >
              Fit All
            </button>
          </div>
        </div>

        <div className={`px-1 pb-1 transition-opacity ${switchingTimeframe ? "opacity-55" : "opacity-100"}`}>
          <div ref={priceRef} className="min-h-[520px] w-full" />
        </div>
      </div>

      {/* Synced Equity & Drawdown Panes */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="qb-panel min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2">
            <span className="text-[12px] font-medium text-[#f3f4f6]">Portfolio Equity</span>
            <span className="font-mono text-[11px] text-[#68707d]">USD · Synced</span>
          </div>
          <div className="px-1 pb-1">
            <div ref={equityRef} className="w-full" />
          </div>
        </div>

        <div className="qb-panel min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#22252b] bg-[#141619] px-4 py-2">
            <span className="text-[12px] font-medium text-[#f3f4f6]">Drawdown Profile</span>
            <span className="font-mono text-[11px] text-[#68707d]">Peak-to-Trough %</span>
          </div>
          <div className="px-1 pb-1">
            <div ref={ddRef} className="w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
