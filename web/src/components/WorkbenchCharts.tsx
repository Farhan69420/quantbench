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
import type { BarPoint, EquityPoint, TradeRow } from "@/lib/types";

interface WorkbenchChartsProps {
  symbol: string;
  timeframe: string;
  bars: BarPoint[];
  barsDownsampled: boolean;
  originalBarCount: number;
  equityCurve: EquityPoint[];
  trades: TradeRow[];
  dataSource: string;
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

  useEffect(() => {
    const priceEl = priceRef.current;
    const equityEl = equityRef.current;
    const ddEl = ddRef.current;
    if (!priceEl || !equityEl || !ddEl || bars.length === 0) return;

    const baseChartOptions = {
      layout: {
        background: { type: ColorType.Solid, color: "#0D0D11" },
        textColor: "#A1A1AA",
        fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.04)" },
        horzLines: { color: "rgba(255, 255, 255, 0.04)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(99, 102, 241, 0.45)", labelBackgroundColor: "#18181F" },
        horzLine: { color: "rgba(99, 102, 241, 0.45)", labelBackgroundColor: "#18181F" },
      },
      rightPriceScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
      },
      timeScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        timeVisible: true,
        secondsVisible: false,
      },
    };

    const priceChart = createChart(priceEl, {
      ...baseChartOptions,
      width: priceEl.clientWidth,
      height: 340,
    });

    const equityChart = createChart(equityEl, {
      ...baseChartOptions,
      width: equityEl.clientWidth,
      height: 155,
    });

    const ddChart = createChart(ddEl, {
      ...baseChartOptions,
      width: ddEl.clientWidth,
      height: 120,
    });

    // 1. Candlesticks + Volume Histogram + Trade Markers
    const candleSeries = priceChart.addSeries(CandlestickSeries, {
      upColor: "#10B981",
      downColor: "#F43F5E",
      borderVisible: false,
      wickUpColor: "#10B981",
      wickDownColor: "#F43F5E",
    });

    const candleData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }));
    candleSeries.setData(candleData);

    const hasVolume = bars.some((b) => b.volume > 0);
    if (hasVolume) {
      const volSeries = priceChart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.volume,
          color: b.close >= b.open ? "rgba(16, 185, 129, 0.28)" : "rgba(244, 63, 94, 0.28)",
        }))
      );
    }

    // Map trades onto snapped bar timestamps, sorted ascending as required by Lightweight Charts
    const barTimes = bars.map((b) => b.time);
    const markers: SeriesMarker<Time>[] = [];
    for (const t of trades) {
      const entryTime = snapToNearestBarTime(t.entry_unix, barTimes);
      if (entryTime !== null) {
        markers.push({
          time: entryTime as UTCTimestamp,
          position: t.side === "long" ? "belowBar" : "aboveBar",
          color: t.side === "long" ? "#10B981" : "#F43F5E",
          shape: t.side === "long" ? "arrowUp" : "arrowDown",
          text: `${t.side === "long" ? "BUY" : "SELL"} ${t.lots}`,
        });
      }
      const exitTime = snapToNearestBarTime(t.exit_unix, barTimes);
      if (exitTime !== null) {
        markers.push({
          time: exitTime as UTCTimestamp,
          position: t.side === "long" ? "aboveBar" : "belowBar",
          color: t.net_pnl_usd >= 0 ? "#6366F1" : "#F59E0B",
          shape: "circle",
          text: t.exit_reason === "take_profit" ? "TP" : t.exit_reason === "stop_loss" ? "SL" : "EXIT",
        });
      }
    }
    markers.sort((a, b) => Number(a.time) - Number(b.time));
    createSeriesMarkers(candleSeries, markers);

    // 2. Equity Curve Pane
    const equitySeries = equityChart.addSeries(AreaSeries, {
      lineColor: "#10B981",
      topColor: "rgba(16, 185, 129, 0.28)",
      bottomColor: "rgba(16, 185, 129, 0.0)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    equitySeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: pt.equity,
      }))
    );

    // 3. Drawdown % Pane (plotted negative so peaks sit at 0% and drawdowns drop downward)
    const ddSeries = ddChart.addSeries(AreaSeries, {
      lineColor: "#F43F5E",
      topColor: "rgba(244, 63, 94, 0.02)",
      bottomColor: "rgba(244, 63, 94, 0.28)",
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

    // Sync visible logical ranges between Equity and Drawdown (and Price when bar lengths align)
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
      observer.disconnect();
      unsubs.forEach((fn) => fn());
      charts.forEach((c) => c.remove());
    };
  }, [bars, equityCurve, trades]);

  return (
    <div className="min-w-0 space-y-3">
      {/* Main Price + Volume + Markers Pane */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-white/8 bg-[#0D0D11]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-semibold text-white">
              {symbol} &bull; {timeframe}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                dataSource === "massive_live"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              {dataSource === "massive_live" ? "Massive Live" : "Synthetic Data"}
            </span>
            {barsDownsampled && (
              <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
                Downsampled {originalBarCount.toLocaleString()} &rarr; {bars.length.toLocaleString()} bars
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Long
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-400" /> Short
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-indigo-400" /> Profit Exit
            </span>
          </div>
        </div>
        <div ref={priceRef} className="w-full" />
      </div>

      {/* Synced Equity & Drawdown Panes */}
      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-2xl border border-white/8 bg-[#0D0D11]">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-2">
            <span className="font-mono text-[11px] font-semibold text-zinc-300 uppercase">
              Equity Curve (USD)
            </span>
            <span className="font-mono text-[10px] text-emerald-400">Synced Axis</span>
          </div>
          <div ref={equityRef} className="w-full" />
        </div>

        <div className="min-w-0 overflow-hidden rounded-2xl border border-white/8 bg-[#0D0D11]">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-2">
            <span className="font-mono text-[11px] font-semibold text-zinc-300 uppercase">
              Drawdown (%)
            </span>
            <span className="font-mono text-[10px] text-rose-400">Peak-to-Trough</span>
          </div>
          <div ref={ddRef} className="w-full" />
        </div>
      </div>
    </div>
  );
}
