"use client";

import React, { useEffect, useRef } from "react";

interface BgCandle {
  open: number;
  high: number;
  low: number;
  close: number;
  bull: boolean;
}

function generateDecorativeSeries(count: number): {
  candles: BgCandle[];
  equity: number[];
} {
  const candles: BgCandle[] = [];
  const equity: number[] = [];
  let price = 0.52;
  let eq = 0.55;
  let seed = 133791;

  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.11) * 0.022 + Math.cos(i * 0.043) * 0.015;
    const rawDrift = (nextRand() - 0.49) * 0.072 + wave * 0.42;
    // Guarantee bold, legible candle bodies (never flat micro-slivers)
    const drift =
      Math.abs(rawDrift) < 0.016
        ? (rawDrift >= 0 ? 1 : -1) * (0.016 + nextRand() * 0.018)
        : rawDrift;
    const open = price;
    const close = Math.max(0.16, Math.min(0.84, open + drift));
    const wickUp = 0.015 + nextRand() * 0.045;
    const wickDown = 0.015 + nextRand() * 0.045;
    const high = Math.min(0.94, Math.max(open, close) + wickUp);
    const low = Math.max(0.06, Math.min(open, close) - wickDown);
    const bull = close >= open;
    candles.push({ open, high, low, close, bull });
    price = close;

    const eqStep = (bull ? 0.0052 : -0.0034) + (nextRand() - 0.48) * 0.006;
    eq = Math.max(0.2, Math.min(0.82, eq + eqStep));
    equity.push(eq);
  }

  return { candles, equity };
}

export default function LiveMarketFieldCanvas({
  theme = "light",
}: {
  theme?: "light" | "dark";
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<"light" | "dark">(theme);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    themeRef.current = theme;
    redrawRef.current?.();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedMotionQuery.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let isMobile = width < 768;

    const series = generateDecorativeSeries(220);

    // Eased cursor tracking
    const targetPointer = { x: -1000, y: -1000, active: false };
    const pointer = { x: -1000, y: -1000, alpha: 0 };

    let driftOffset = 0;
    let rafId = 0;
    let lastTime = performance.now();
    let lastDrawTime = 0;
    let lastPointerMoveAt = 0;
    let hidden = document.hidden;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      isMobile = width < 768;
      if (isMobile) {
        targetPointer.active = false;
        pointer.alpha = 0;
      }
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (dtSec: number) => {
      const isDark = themeRef.current === "dark";
      ctx.clearRect(0, 0, width, height);

      if (!reducedMotion) {
        driftOffset += dtSec * (isMobile ? 6.5 : 11.5);
        const lerp = Math.min(1, dtSec * 10);
        if (targetPointer.active) {
          if (pointer.alpha < 0.01) {
            pointer.x = targetPointer.x;
            pointer.y = targetPointer.y;
          } else {
            pointer.x += (targetPointer.x - pointer.x) * lerp;
            pointer.y += (targetPointer.y - pointer.y) * lerp;
          }
          pointer.alpha += (1 - pointer.alpha) * Math.min(1, dtSec * 8);
        } else {
          pointer.alpha += (0 - pointer.alpha) * Math.min(1, dtSec * 6);
        }
      }

      const radius = 190;
      const radiusSq = radius * radius;
      const cellSize = isMobile ? 68 : 52;
      const cols = Math.ceil(width / cellSize) + 1;
      const rows = Math.ceil(height / cellSize) + 1;

      const hasPointer = !reducedMotion && pointer.alpha > 0.015;
      const px = pointer.x;
      const py = pointer.y;

      // 1. Fine chart grid — bends gently toward cursor within ~190px
      ctx.lineWidth = 1;
      ctx.strokeStyle = isDark
        ? "rgba(226, 232, 240, 0.055)"
        : "rgba(20, 33, 61, 0.055)";

      const bendPoint = (x: number, y: number): [number, number] => {
        if (!hasPointer) return [x, y];
        const dx = px - x;
        const dy = py - y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= radiusSq || distSq < 0.001) return [x, y];
        const dist = Math.sqrt(distSq);
        const pull = (1 - dist / radius) * (1 - dist / radius) * 12 * pointer.alpha;
        return [x + (dx / dist) * pull, y + (dy / dist) * pull];
      };

      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const baseX = c * cellSize;
        if (hasPointer && Math.abs(baseX - px) <= radius + cellSize) {
          for (let r = 0; r <= rows; r++) {
            const [bx, by] = bendPoint(baseX, r * cellSize);
            if (r === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
        } else {
          ctx.moveTo(baseX, 0);
          ctx.lineTo(baseX, height);
        }
      }

      for (let r = 0; r <= rows; r++) {
        const baseY = r * cellSize;
        if (hasPointer && Math.abs(baseY - py) <= radius + cellSize) {
          for (let c = 0; c <= cols; c++) {
            const [bx, by] = bendPoint(c * cellSize, baseY);
            if (c === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
        } else {
          ctx.moveTo(0, baseY);
          ctx.lineTo(width, baseY);
        }
      }
      ctx.stroke();

      // Highlight nearby grid intersections subtly around the cursor
      if (hasPointer) {
        const startC = Math.max(0, Math.floor((px - radius) / cellSize));
        const endC = Math.min(cols, Math.ceil((px + radius) / cellSize));
        const startR = Math.max(0, Math.floor((py - radius) / cellSize));
        const endR = Math.min(rows, Math.ceil((py + radius) / cellSize));
        for (let c = startC; c <= endC; c++) {
          for (let r = startR; r <= endR; r++) {
            const gx = c * cellSize;
            const gy = r * cellSize;
            const dist = Math.hypot(px - gx, py - gy);
            if (dist < radius) {
              const strength = (1 - dist / radius) * pointer.alpha;
              const [bx, by] = bendPoint(gx, gy);
              ctx.fillStyle = isDark
                ? `rgba(91, 130, 255, ${(0.28 * strength).toFixed(3)})`
                : `rgba(36, 71, 216, ${(0.2 * strength).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(bx, by, 1.4 + strength * 1.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // 2. Larger, bold drifting decorative candlesticks
      const candleSpacing = isMobile ? 34 : 30;
      const visibleCount = Math.ceil(width / candleSpacing) + 4;
      const totalSeries = series.candles.length;
      const shiftPx = driftOffset % (totalSeries * candleSpacing);
      const firstIndex = Math.floor(shiftPx / candleSpacing);
      const subPixel = shiftPx % candleSpacing;

      const chartTop = height * 0.08;
      const chartHeight = height * 0.84;

      for (let i = 0; i < visibleCount; i++) {
        const idx = (firstIndex + i) % totalSeries;
        const bar = series.candles[idx];
        if (!bar) continue;
        const x = i * candleSpacing - subPixel;
        const openY = chartTop + (1 - bar.open) * chartHeight;
        const closeY = chartTop + (1 - bar.close) * chartHeight;
        const highY = chartTop + (1 - bar.high) * chartHeight;
        const lowY = chartTop + (1 - bar.low) * chartHeight;
        const midY = (openY + closeY) * 0.5;

        let proximity = 0;
        if (hasPointer) {
          const d = Math.hypot(x - px, midY - py);
          if (d < radius) {
            proximity = (1 - d / radius) * pointer.alpha;
          }
        }

        const scaleBoost = 1 + proximity * 0.36;
        const bodyWidth = (isMobile ? 14 : 15) * scaleBoost;
        const halfBody = Math.max(6, Math.abs(closeY - openY) * 0.5 * scaleBoost);
        const topY = midY - halfBody;
        const bodyH = halfBody * 2;

        const baseAlpha = isDark ? (isMobile ? 0.16 : 0.21) : isMobile ? 0.13 : 0.17;
        const alpha = Math.min(isDark ? 0.62 : 0.52, baseAlpha + proximity * 0.34);
        const wickAlpha = Math.min(isDark ? 0.65 : 0.55, baseAlpha * 1.05 + proximity * 0.3);

        const bullRgb = isDark ? "16, 185, 129" : "14, 138, 109";
        const bearRgb = isDark ? "244, 63, 94" : "209, 56, 61";

        const color = `rgba(${bar.bull ? bullRgb : bearRgb}, ${alpha.toFixed(3)})`;
        const wickColor = `rgba(${bar.bull ? bullRgb : bearRgb}, ${wickAlpha.toFixed(3)})`;

        // Crisp wick
        ctx.strokeStyle = wickColor;
        ctx.lineWidth = 1.75 + proximity * 0.85;
        ctx.beginPath();
        ctx.moveTo(x, highY);
        ctx.lineTo(x, lowY);
        ctx.stroke();

        // Larger candle body with subtle rounded corners
        ctx.fillStyle = color;
        const bx = x - bodyWidth * 0.5;
        if (typeof ctx.roundRect === "function") {
          ctx.beginPath();
          ctx.roundRect(bx, topY, bodyWidth, bodyH, 2.5);
          ctx.fill();
        } else {
          ctx.fillRect(bx, topY, bodyWidth, bodyH);
        }
      }

      // 3. Slow drifting decorative equity line
      ctx.beginPath();
      for (let i = 0; i < visibleCount; i++) {
        const idx = (firstIndex + i) % totalSeries;
        const eqVal = series.equity[idx] ?? 0.5;
        const x = i * candleSpacing - subPixel;
        const y = chartTop + (1 - eqVal) * chartHeight;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isDark
        ? "rgba(91, 130, 255, 0.28)"
        : "rgba(36, 71, 216, 0.2)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // 4. Cursor-linked crosshair + decorative axis readouts (unlabeled, purely decorative)
      if (hasPointer) {
        const crossAlpha = (0.34 * pointer.alpha).toFixed(3);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isDark
          ? `rgba(91, 130, 255, ${crossAlpha})`
          : `rgba(36, 71, 216, ${crossAlpha})`;
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.moveTo(Math.max(0, px - radius), py);
        ctx.lineTo(Math.min(width, px + radius), py);
        ctx.moveTo(px, Math.max(0, py - radius));
        ctx.lineTo(px, Math.min(height, py + radius));
        ctx.stroke();
        ctx.restore();

        const normY = (1 - py / Math.max(1, height)) * 100;
        const normX = (px / Math.max(1, width)) * 100;
        ctx.font = '500 13px "IBM Plex Mono", ui-monospace, monospace';
        ctx.fillStyle = isDark
          ? `rgba(238, 242, 250, ${(0.45 * pointer.alpha).toFixed(3)})`
          : `rgba(20, 33, 61, ${(0.36 * pointer.alpha).toFixed(3)})`;
        ctx.textAlign = "left";
        ctx.fillText(normY.toFixed(1), Math.min(width - 48, px + 10), Math.max(18, py - 8));
        ctx.fillText(normX.toFixed(0), Math.min(width - 36, px + 10), Math.min(height - 10, py + 18));
      }
    };

    redrawRef.current = () => drawFrame(0);

    const tick = (now: number) => {
      if (hidden || reducedMotion) return;
      const pointerRecentlyMoved = now - lastPointerMoveAt < 350;
      const minIntervalMs = pointerRecentlyMoved ? 14 : 32;
      if (now - lastDrawTime >= minIntervalMs) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        lastDrawTime = now;
        drawFrame(dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      cancelAnimationFrame(rafId);
      if (reducedMotion) {
        drawFrame(0);
        return;
      }
      if (!hidden) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || isMobile) return;
      targetPointer.x = e.clientX;
      targetPointer.y = e.clientY;
      targetPointer.active = true;
      lastPointerMoveAt = performance.now();
    };

    const onPointerLeave = () => {
      targetPointer.active = false;
    };

    const onVisibilityChange = () => {
      hidden = document.hidden;
      if (hidden) {
        cancelAnimationFrame(rafId);
      } else {
        startLoop();
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startLoop();
    };

    const onResize = () => {
      resize();
      if (reducedMotion) drawFrame(0);
    };

    resize();
    startLoop();

    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);

    return () => {
      redrawRef.current = null;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 will-change-transform"
      style={{ transform: "translateZ(0)" }}
    />
  );
}
