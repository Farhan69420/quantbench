"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { EXAMPLE_CHALLENGE_RULES, generateMonteCarloPaths } from "@/lib/demoSampleRun";

const FOLDS = [
  { label: "Fold 1", trainStart: 0, trainWidth: 46, embargoWidth: 4, testWidth: 14, range: "Months 1–12 train · Months 13–15 unseen" },
  { label: "Fold 2", trainStart: 12, trainWidth: 46, embargoWidth: 4, testWidth: 14, range: "Months 4–15 train · Months 16–18 unseen" },
  { label: "Fold 3", trainStart: 24, trainWidth: 46, embargoWidth: 4, testWidth: 14, range: "Months 7–18 train · Months 19–21 unseen" },
  { label: "Fold 4", trainStart: 36, trainWidth: 46, embargoWidth: 4, testWidth: 14, range: "Months 10–21 train · Months 22–24 unseen" },
];

export function WalkForwardScrollStrip({
  theme = "light",
}: {
  theme?: "light" | "dark";
}) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [scrollProgress, setScrollProgress] = useState<number>(1);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setReducedMotion(true);
      setScrollProgress(1);
      return;
    }

    let rafId = 0;
    const measure = () => {
      rafId = 0;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const raw = (vh * 0.9 - rect.top) / (vh * 0.65);
      const clamped = Math.max(0, Math.min(1, raw));
      setScrollProgress(clamped);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(measure);
      }
    };

    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const isDark = theme === "dark";

  return (
    <div
      ref={sectionRef}
      data-no-marker="true"
      className="landing-glass landing-card-hover rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--l-rule)] pb-3">
        <h3 className="font-archivo text-[17px] font-bold text-[var(--l-ink)]">
          Purged walk-forward windows
        </h3>
        <div className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--l-ink-70)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: isDark ? "rgba(226,232,240,0.3)" : "rgba(20,33,61,0.25)" }}
            />
            Train (12m)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: isDark ? "rgba(226,232,240,0.58)" : "rgba(20,33,61,0.55)" }}
            />
            Embargo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--l-accent)]" />
            Unseen test (3m)
          </span>
        </div>
      </div>

      <div className="mt-4 space-y-3.5">
        {FOLDS.map((fold, idx) => {
          const factor = reducedMotion ? 1 : Math.min(1, Math.max(0, scrollProgress * 1.15 - idx * 0.08));
          const leftOffset = fold.trainStart * factor;
          return (
            <div key={fold.label} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-plex-mono font-semibold text-[var(--l-ink)]">
                  {fold.label}
                </span>
                <span className="text-[var(--l-ink-70)]">{fold.range}</span>
              </div>
              <div
                className="relative h-7 w-full overflow-hidden rounded-md"
                style={{ backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(20,33,61,0.05)" }}
              >
                <div
                  className="absolute top-1 bottom-1 flex items-center will-change-transform"
                  style={{
                    left: 0,
                    width: `${fold.trainWidth + fold.embargoWidth + fold.testWidth}%`,
                    transform: `translate3d(${leftOffset}%, 0, 0)`,
                  }}
                >
                  <div
                    className="h-full rounded-l"
                    style={{
                      width: `${(fold.trainWidth / 64) * 100}%`,
                      backgroundColor: isDark ? "rgba(226,232,240,0.26)" : "rgba(20,33,61,0.22)",
                    }}
                  />
                  <div
                    className="h-full"
                    style={{
                      width: `${(fold.embargoWidth / 64) * 100}%`,
                      backgroundColor: isDark ? "rgba(226,232,240,0.58)" : "rgba(20,33,61,0.55)",
                    }}
                  />
                  <div
                    className="h-full rounded-r bg-[var(--l-accent)]"
                    style={{ width: `${(fold.testWidth / 64) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-[13px] text-[var(--l-ink-70)]">
        Parameters are selected inside each train window, an embargo gap purges overlapping trades, and metrics are scored strictly on the unseen test window.
      </p>
    </div>
  );
}

export function MonteCarloPathsCanvas({
  theme = "light",
}: {
  theme?: "light" | "dark";
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState<number>(520);
  const [progress, setProgress] = useState<number>(0);
  const [inView, setInView] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  const mc = useMemo(() => generateMonteCarloPaths(48, 1.15, EXAMPLE_CHALLENGE_RULES), []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setReducedMotion(true);
      setProgress(1);
      setInView(true);
      return;
    }

    const el = wrapperRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || reducedMotion) return;
    let rafId = 0;
    const start = performance.now();
    const duration = 1500;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setProgress(1 - Math.pow(1 - t, 3));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [inView, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isDark = theme === "dark";
    const gainColor = isDark ? "#10B981" : "#0E8A6D";
    const lossColor = isDark ? "#F43F5E" : "#D1383D";
    const axisInk = isDark ? "rgba(226, 232, 240, 0.65)" : "rgba(20, 33, 61, 0.58)";

    const height = 228;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const padLeft = 10;
    const padRight = 56;
    const padTop = 14;
    const padBottom = 18;
    const plotW = Math.max(100, width - padLeft - padRight);
    const plotH = height - padTop - padBottom;

    const minY = -12;
    const maxY = 14;
    const toY = (v: number) => padTop + (1 - (v - minY) / (maxY - minY)) * plotH;

    // 0% line
    const y0 = Math.round(toY(0)) + 0.5;
    ctx.strokeStyle = isDark ? "rgba(226, 232, 240, 0.16)" : "rgba(20, 33, 61, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y0);
    ctx.lineTo(padLeft + plotW, y0);
    ctx.stroke();

    // +8% target line
    const yTarget = Math.round(toY(EXAMPLE_CHALLENGE_RULES.profitTargetPct)) + 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = isDark ? "rgba(16, 185, 129, 0.55)" : "rgba(14, 138, 109, 0.5)";
    ctx.beginPath();
    ctx.moveTo(padLeft, yTarget);
    ctx.lineTo(padLeft + plotW, yTarget);
    ctx.stroke();
    ctx.restore();

    // -8% red drawdown floor
    const yFloor = Math.round(toY(-EXAMPLE_CHALLENGE_RULES.maxDrawdownPct)) + 0.5;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = lossColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padLeft, yFloor);
    ctx.lineTo(padLeft + plotW, yFloor);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = isDark ? "rgba(244, 63, 94, 0.1)" : "rgba(209, 56, 61, 0.05)";
    ctx.fillRect(padLeft, yFloor, plotW, Math.max(0, padTop + plotH - yFloor));

    ctx.font = '500 13px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.fillStyle = gainColor;
    ctx.fillText("+8%", padLeft + plotW + 8, yTarget + 4);
    ctx.fillStyle = axisInk;
    ctx.fillText("0%", padLeft + plotW + 8, y0 + 4);
    ctx.fillStyle = lossColor;
    ctx.fillText("-8%", padLeft + plotW + 8, yFloor + 4);

    // Simulated paths
    const stepsTotal = (mc.paths[0]?.points.length ?? 1) - 1;
    const drawLimit = Math.max(1, Math.floor(stepsTotal * progress));
    const ordered = [...mc.paths].sort((a, b) => Number(a.breached) - Number(b.breached));

    for (const path of ordered) {
      const hasBreachedByNow =
        path.breached && path.breachStep !== null && drawLimit >= path.breachStep;

      ctx.beginPath();
      for (let s = 0; s <= drawLimit; s++) {
        const x = padLeft + (s / stepsTotal) * plotW;
        const val = Math.max(minY, Math.min(maxY, path.points[s]!));
        const y = toY(val);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      if (hasBreachedByNow) {
        ctx.strokeStyle = isDark ? "rgba(244, 63, 94, 0.72)" : "rgba(209, 56, 61, 0.62)";
        ctx.lineWidth = 1.45;
      } else if (path.passed && drawLimit === stepsTotal) {
        ctx.strokeStyle = isDark ? "rgba(16, 185, 129, 0.56)" : "rgba(14, 138, 109, 0.52)";
        ctx.lineWidth = 1.35;
      } else {
        ctx.strokeStyle = isDark ? "rgba(226, 232, 240, 0.24)" : "rgba(20, 33, 61, 0.2)";
        ctx.lineWidth = 1.1;
      }
      ctx.stroke();
    }
  }, [width, progress, mc, theme]);

  return (
    <div
      ref={wrapperRef}
      data-cursor-expand="true"
      data-no-marker="true"
      className="landing-glass landing-card-hover rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--l-rule)] pb-3">
        <h3 className="font-archivo text-[17px] font-bold text-[var(--l-ink)]">
          Monte Carlo drawdown paths
        </h3>
        <div className="flex items-center gap-4 font-plex-mono text-[13px] tabular-nums">
          <span className={theme === "dark" ? "text-[#10B981]" : "text-[#0E8A6D]"}>
            {mc.passCount} passed
          </span>
          <span className={theme === "dark" ? "text-[#F43F5E]" : "text-[#D1383D]"}>
            {mc.breachCount} breached
          </span>
        </div>
      </div>

      <div className="mt-3 w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Monte Carlo equity paths where paths crossing the minus 8 percent drawdown limit turn red"
          className="block w-full"
        />
      </div>

      <p className="mt-3 text-[13px] text-[var(--l-ink-70)]">
        48 resampled paths from the saved synthetic trade list at 1.15% risk. Pass odds are simulations from past trades, not predictions. No affiliation with FTMO.
      </p>
    </div>
  );
}
