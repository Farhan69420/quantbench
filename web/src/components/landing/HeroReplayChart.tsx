"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  EXAMPLE_CHALLENGE_RULES,
  SAMPLE_REPLAY_TRADES,
  SAMPLE_SYNTHETIC_BARS,
  TOTAL_SAMPLE_BARS,
  simulateEquityAtRisk,
} from "@/lib/demoSampleRun";

export default function HeroReplayChart() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [riskPct, setRiskPct] = useState<number>(1.0);
  const [visibleBars, setVisibleBars] = useState<number>(18);
  const [playing, setPlaying] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [canvasWidth, setCanvasWidth] = useState<number>(960);

  // Respect prefers-reduced-motion: show complete chart immediately
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (mq.matches) {
        setReducedMotion(true);
        setVisibleBars(TOTAL_SAMPLE_BARS);
        setPlaying(false);
      } else {
        setReducedMotion(false);
      }
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Measure container width cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setCanvasWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Single-pass replay loop (plays once automatically, stops at final candle)
  useEffect(() => {
    if (!playing || reducedMotion) return;
    if (visibleBars >= TOTAL_SAMPLE_BARS) {
      setPlaying(false);
      return;
    }

    let rafId = 0;
    let lastStep = performance.now();
    const msPerCandle = 46; // ~5.5 seconds total playback

    const step = (now: number) => {
      if (document.hidden) {
        lastStep = now;
        rafId = window.requestAnimationFrame(step);
        return;
      }
      if (now - lastStep >= msPerCandle) {
        const advance = Math.max(1, Math.floor((now - lastStep) / msPerCandle));
        lastStep = now;
        setVisibleBars((prev) => {
          const next = Math.min(TOTAL_SAMPLE_BARS, prev + advance);
          if (next >= TOTAL_SAMPLE_BARS) {
            setPlaying(false);
          }
          return next;
        });
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, reducedMotion, visibleBars]);

  // Recalculate equity curve and pass/breach live from the single saved synthetic trade list
  const simulation = useMemo(
    () => simulateEquityAtRisk(riskPct, Math.max(0, visibleBars - 1), EXAMPLE_CHALLENGE_RULES),
    [riskPct, visibleBars]
  );

  const fullSimulation = useMemo(
    () => simulateEquityAtRisk(riskPct, TOTAL_SAMPLE_BARS - 1, EXAMPLE_CHALLENGE_RULES),
    [riskPct]
  );

  // Draw crisp 2D canvas (candles + trade markers + equity curve + red drawdown floor)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isCompact = canvasWidth < 640;
    const height = isCompact ? 270 : 324;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(canvasWidth * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, canvasWidth, height);

    const padLeft = isCompact ? 12 : 18;
    const padRight = isCompact ? 62 : 76;
    const padTop = 16;
    const padBottom = 22;
    const plotW = Math.max(120, canvasWidth - padLeft - padRight);

    const candleTop = padTop;
    const candleH = Math.floor((height - padTop - padBottom) * 0.56);
    const dividerY = candleTop + candleH + 14;
    const eqTop = dividerY + 12;
    const eqH = Math.max(64, height - eqTop - padBottom);

    const barsToShow = Math.max(1, Math.min(TOTAL_SAMPLE_BARS, visibleBars));
    const slotW = plotW / TOTAL_SAMPLE_BARS;

    // Price scale computed across full dataset so chart stays completely steady while candles print
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    for (const b of SAMPLE_SYNTHETIC_BARS) {
      if (b.low < minPrice) minPrice = b.low;
      if (b.high > maxPrice) maxPrice = b.high;
    }
    const priceSpan = Math.max(1, maxPrice - minPrice);
    const pricePad = priceSpan * 0.08;
    const pMin = minPrice - pricePad;
    const pMax = maxPrice + pricePad;
    const priceToY = (p: number) =>
      candleTop + (1 - (p - pMin) / (pMax - pMin)) * candleH;

    // Horizontal grid lines for candle pane
    ctx.strokeStyle = "rgba(20, 33, 61, 0.075)";
    ctx.lineWidth = 1;
    ctx.font = '500 13px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillStyle = "rgba(20, 33, 61, 0.62)";
    ctx.textAlign = "left";

    const priceTicks = 3;
    for (let i = 0; i <= priceTicks; i++) {
      const frac = i / priceTicks;
      const y = Math.round(candleTop + frac * candleH) + 0.5;
      const val = pMax - frac * (pMax - pMin);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(0), padLeft + plotW + 10, y + 4);
    }

    // Draw candles one by one up to barsToShow
    const bodyW = Math.max(2, Math.min(6, slotW * 0.64));
    for (let i = 0; i < barsToShow; i++) {
      const bar = SAMPLE_SYNTHETIC_BARS[i]!;
      const x = padLeft + (i + 0.5) * slotW;
      const oY = priceToY(bar.open);
      const cY = priceToY(bar.close);
      const hY = priceToY(bar.high);
      const lY = priceToY(bar.low);
      const bull = bar.close >= bar.open;
      const color = bull ? "#0E8A6D" : "#D1383D";

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, hY);
      ctx.lineTo(x, lY);
      ctx.stroke();

      ctx.fillStyle = color;
      const top = Math.min(oY, cY);
      const h = Math.max(1.5, Math.abs(cY - oY));
      ctx.fillRect(x - bodyW / 2, top, bodyW, h);
    }

    // Draw trade markers as candles print past entry/exit bars
    for (const trade of SAMPLE_REPLAY_TRADES) {
      if (trade.entryBar < barsToShow) {
        const eb = SAMPLE_SYNTHETIC_BARS[trade.entryBar]!;
        const x = padLeft + (trade.entryBar + 0.5) * slotW;
        const isLong = trade.side === "long";
        const y = isLong ? priceToY(eb.low) + 8 : priceToY(eb.high) - 8;

        ctx.fillStyle = isLong ? "#0E8A6D" : "#D1383D";
        ctx.beginPath();
        if (isLong) {
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x - 4, y + 3);
          ctx.lineTo(x + 4, y + 3);
        } else {
          ctx.moveTo(x, y + 5);
          ctx.lineTo(x - 4, y - 3);
          ctx.lineTo(x + 4, y - 3);
        }
        ctx.closePath();
        ctx.fill();
      }

      if (trade.exitBar < barsToShow) {
        const xb = SAMPLE_SYNTHETIC_BARS[trade.exitBar]!;
        const x = padLeft + (trade.exitBar + 0.5) * slotW;
        const y = priceToY(xb.close);
        const win = trade.rMultiple > 0;
        ctx.strokeStyle = win ? "#0E8A6D" : "#D1383D";
        ctx.fillStyle = "#FFFFFF";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Thin divider rule between price and equity pane
    ctx.strokeStyle = "rgba(20, 33, 61, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, dividerY + 0.5);
    ctx.lineTo(padLeft + plotW + padRight, dividerY + 0.5);
    ctx.stroke();

    // Equity pane bounds: always frame -11% to +16% (or wider if curve exceeds)
    const maxRet = Math.max(12, ...fullSimulation.returnPctByBar) + 2;
    const minRet = Math.min(-10.5, ...fullSimulation.returnPctByBar) - 1.5;
    const retToY = (r: number) =>
      eqTop + (1 - (r - minRet) / (maxRet - minRet)) * eqH;

    // 0% baseline
    const zeroY = Math.round(retToY(0)) + 0.5;
    ctx.strokeStyle = "rgba(20, 33, 61, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, zeroY);
    ctx.lineTo(padLeft + plotW, zeroY);
    ctx.stroke();
    ctx.fillStyle = "rgba(20, 33, 61, 0.58)";
    ctx.fillText("0%", padLeft + plotW + 10, zeroY + 4);

    // +8% example target line
    const targetY = Math.round(retToY(EXAMPLE_CHALLENGE_RULES.profitTargetPct)) + 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(14, 138, 109, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, targetY);
    ctx.lineTo(padLeft + plotW, targetY);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#0E8A6D";
    ctx.fillText("+8%", padLeft + plotW + 10, targetY + 4);

    // -8% RED drawdown floor (prominent)
    const floorY = Math.round(retToY(-EXAMPLE_CHALLENGE_RULES.maxDrawdownPct)) + 0.5;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#D1383D";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padLeft, floorY);
    ctx.lineTo(padLeft + plotW, floorY);
    ctx.stroke();
    ctx.restore();

    // Subtle red tint below drawdown floor
    ctx.fillStyle = "rgba(209, 56, 61, 0.06)";
    ctx.fillRect(padLeft, floorY, plotW, Math.max(0, eqTop + eqH - floorY));

    ctx.fillStyle = "#D1383D";
    ctx.fillText("-8%", padLeft + plotW + 10, floorY + 4);

    // Label floor inside plot left edge
    ctx.fillStyle = "rgba(209, 56, 61, 0.88)";
    ctx.fillText("Drawdown floor (-8%)", padLeft + 6, floorY - 6);

    // Equity line (splits into red if breached)
    const breachIdx = simulation.breachedAtBar;
    const eqLen = simulation.returnPctByBar.length;

    if (eqLen > 1) {
      // Safe segment up to breach (or all bars if never breached)
      const safeEnd = breachIdx !== null ? Math.min(breachIdx, eqLen - 1) : eqLen - 1;
      ctx.beginPath();
      for (let i = 0; i <= safeEnd; i++) {
        const x = padLeft + (i + 0.5) * slotW;
        const y = retToY(simulation.returnPctByBar[i]!);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = simulation.status === "pass" ? "#0E8A6D" : "#14213D";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Post-breach segment in red
      if (breachIdx !== null && breachIdx < eqLen) {
        ctx.beginPath();
        for (let i = breachIdx; i < eqLen; i++) {
          const x = padLeft + (i + 0.5) * slotW;
          const y = retToY(simulation.returnPctByBar[i]!);
          if (i === breachIdx) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = "#D1383D";
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // Mark breach point
        const bx = padLeft + (breachIdx + 0.5) * slotW;
        const by = retToY(simulation.returnPctByBar[breachIdx]!);
        ctx.fillStyle = "#D1383D";
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [canvasWidth, visibleBars, simulation, fullSimulation]);

  const handleTogglePlay = () => {
    if (visibleBars >= TOTAL_SAMPLE_BARS) {
      setVisibleBars(1);
      setPlaying(true);
    } else {
      setPlaying((prev) => !prev);
    }
  };

  const handleRestart = () => {
    setVisibleBars(1);
    setPlaying(true);
  };

  const isComplete = visibleBars >= TOTAL_SAMPLE_BARS;
  const verdictText =
    simulation.status === "breach"
      ? "Breached -8% drawdown limit"
      : simulation.status === "pass"
      ? "Passed +8% example target"
      : isComplete
      ? "Survived drawdown, below +8% target"
      : "Replaying sample trades";

  const verdictColor =
    simulation.status === "breach"
      ? "text-[#D1383D]"
      : simulation.status === "pass"
      ? "text-[#0E8A6D]"
      : "text-[#14213D]";

  return (
    <div
      data-cursor-expand="true"
      data-no-marker="true"
      className="landing-glass w-full overflow-hidden rounded-xl"
    >
      {/* Top Bar: Instrument label, replay telemetry, Pause & Restart */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#14213D]/10 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
          <span className="font-semibold text-[#14213D]">
            Synthetic sample · XAUUSD 15m
          </span>
          <span className="font-plex-mono tabular-nums text-[#14213D]/70">
            Candle {visibleBars}/{TOTAL_SAMPLE_BARS}
          </span>
          <span className="font-plex-mono tabular-nums text-[#14213D]/70">
            Trades {simulation.completedTradesCount}/{SAMPLE_REPLAY_TRADES.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={playing ? "Pause replay" : "Resume replay"}
            className="landing-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? "Pause" : isComplete ? "Replay" : "Resume"}</span>
          </button>
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart replay"
            className="landing-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Main Flat Canvas: Candlesticks + Trade Markers + Equity Curve & Red Floor */}
      <div ref={containerRef} className="w-full bg-white/55">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Synthetic sample replay chart showing candlesticks, trade markers, equity curve, and an 8 percent drawdown floor"
          className="block w-full"
        />
      </div>

      {/* Bottom Interactive Risk Slider + Live Recalculated Pass/Breach Bar */}
      <div className="flex flex-col gap-3 border-t border-[#14213D]/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <label
            htmlFor="hero-risk-slider"
            className="text-[13px] font-medium text-[#14213D]"
          >
            Risk per trade
          </label>
          <input
            id="hero-risk-slider"
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={riskPct}
            onChange={(e) => setRiskPct(Number(e.target.value))}
            aria-label="Risk per trade percentage"
            className="landing-range w-36 sm:w-44"
          />
          <span className="font-plex-mono min-w-[44px] text-[14px] font-semibold tabular-nums text-[#2447D8]">
            {riskPct.toFixed(1)}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] sm:text-[14px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[#14213D]/65">Return</span>
            <span
              className={`font-plex-mono font-semibold tabular-nums ${
                simulation.finalReturnPct >= 0 ? "text-[#0E8A6D]" : "text-[#D1383D]"
              }`}
            >
              {simulation.finalReturnPct >= 0 ? "+" : ""}
              {simulation.finalReturnPct.toFixed(1)}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#14213D]/65">Max drawdown</span>
            <span
              className={`font-plex-mono font-semibold tabular-nums ${
                simulation.maxDrawdownPct >= EXAMPLE_CHALLENGE_RULES.maxDrawdownPct
                  ? "text-[#D1383D]"
                  : "text-[#14213D]"
              }`}
            >
              -{simulation.maxDrawdownPct.toFixed(1)}%
            </span>
          </div>

          <div
            className={`font-semibold ${verdictColor}`}
            data-testid="replay-verdict"
          >
            {verdictText}
          </div>
        </div>
      </div>

      {/* Honest example-limits & synthetic-data footnote (>= 13px) */}
      <div className="border-t border-[#14213D]/8 bg-[#F7F9FC]/65 px-4 py-2 text-[13px] text-[#14213D]/65 sm:px-5">
        Recalculated from one saved synthetic trade list against example rules ($100,000 account, +8% target, -8% max drawdown). No affiliation with FTMO.
      </div>
    </div>
  );
}
