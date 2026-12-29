"use client";

import React, { useEffect, useRef } from "react";

export interface GlyphBackgroundProps {
  className?: string;
  glowColor?: string;
  shapeColor?: string;
  fontSize?: number;
  interactive?: boolean;
}

const GLYPHS = ["·", "∙", ":", "+", "×", "◇", "○", "□", "△", "▪"] as const;

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [167, 139, 250];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function GlyphBackground({
  className = "",
  glowColor = "#a78bfa",
  shapeColor = "#3b9eff",
  fontSize = 10,
  interactive = true,
}: GlyphBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = Math.max(8, Math.min(24, Number(fontSize) || 10));
    const cell = Math.round(size * 2.2);
    const [gr, gg, gb] = hexToRgb(glowColor || "#a78bfa");
    const [sr, sg, sb] = hexToRgb(shapeColor || "#3b9eff");

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let rafId = 0;

    const pointer = { x: -9999, y: -9999, active: false };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(width / cell) + 1;
      rows = Math.ceil(height / cell) + 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    resize();
    window.addEventListener("resize", resize);
    if (interactive) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerleave", onPointerLeave);
    }

    const draw = (timeMs: number) => {
      const t = timeMs * 0.00075;
      ctx.clearRect(0, 0, width, height);
      ctx.font = `500 ${size}px var(--font-mono), ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const radius = 190;
      const radiusSq = radius * radius;

      for (let r = 0; r < rows; r++) {
        const y = r * cell + cell * 0.5;
        for (let c = 0; c < cols; c++) {
          const x = c * cell + cell * 0.5;

          // Subtle flowing mathematical glyph wave
          const wave =
            Math.sin(c * 0.22 + t * 1.4) * Math.cos(r * 0.19 - t * 1.1) +
            Math.sin((c + r) * 0.12 + t * 0.9) * 0.5;
          const normWave = (wave + 1.5) / 3; // 0..1

          let prox = 0;
          if (interactive && pointer.active) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < radiusSq) {
              prox = 1 - Math.sqrt(distSq) / radius;
              prox = prox * prox;
            }
          }

          const glyphIdx = Math.min(
            GLYPHS.length - 1,
            Math.max(
              0,
              Math.floor((normWave * 0.55 + prox * 0.85) * (GLYPHS.length - 1))
            )
          );
          const ch = GLYPHS[glyphIdx] ?? "·";

          if (prox > 0.06) {
            // Interactive cursor glow blends shapeColor -> glowColor
            const blend = Math.min(1, prox * 1.35);
            const cr = Math.round(sr + (gr - sr) * blend);
            const cg = Math.round(sg + (gg - sg) * blend);
            const cb = Math.round(sb + (gb - sb) * blend);
            const alpha = Math.min(0.92, 0.24 + prox * 0.72);
            ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
          } else {
            // Ambient dark glyph matrix with very subtle shimmer
            const alpha = 0.065 + normWave * 0.105;
            if (normWave > 0.74) {
              ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, ${(alpha * 1.35).toFixed(3)})`;
            } else {
              ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
            }
          }

          ctx.fillText(ch, x, y);
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    if (reducedMotion) {
      draw(0);
    } else {
      rafId = window.requestAnimationFrame(draw);
    }

    return () => {
      window.removeEventListener("resize", resize);
      if (interactive) {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerleave", onPointerLeave);
      }
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [fontSize, glowColor, interactive, shapeColor]);

  return (
    <div className={`pointer-events-none overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

export default GlyphBackground;
