"use client";

import React, { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

interface LiquidBackdropProps {
  intensity?: "hero" | "dashboard";
}

/**
 * Shared 3D perspective wireframe grid + liquid glass aurora refraction +
 * subtle cursor spotlight backdrop for both the Landing Page and Workbench Dashboard.
 */
export default function LiquidBackdrop({ intensity = "dashboard" }: LiquidBackdropProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [cursor, setCursor] = useState<{ x: number; y: number }>({ x: 50, y: 24 });

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth) * 100;
        const y = (e.clientY / window.innerHeight) * 100;
        setCursor({ x, y });
        raf = 0;
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  const isHero = intensity === "hero";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#060609]"
    >
      {/* Subtle architectural grid */}
      <div className="absolute inset-0 bg-dashed-grid opacity-70" />

      {/* 3D Perspective Grid Plane (upper horizon + lower depth floor) */}
      <div
        className={`absolute inset-x-0 top-0 h-[58vh] ${
          isHero ? "opacity-55" : "opacity-35"
        }`}
      >
        <div className="perspective-grid-plane h-full w-full" />
      </div>

      {/* Liquid Aurora Orbs (Lavender, Ice Cyan, Mint, Soft Gold) */}
      <div
        className={`absolute -top-36 left-1/2 -translate-x-1/2 rounded-full blur-[120px] ${
          isHero ? "h-[520px] w-[960px] opacity-85" : "h-[420px] w-[820px] opacity-55"
        }`}
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(196,181,253,0.22) 0%, rgba(125,211,252,0.12) 42%, rgba(110,231,183,0.08) 68%, transparent 78%)",
        }}
      />

      <div
        className={`absolute right-[-12%] bottom-[-15%] rounded-full blur-[130px] ${
          isHero ? "h-[460px] w-[560px] opacity-65" : "h-[380px] w-[460px] opacity-40"
        }`}
        style={{
          background:
            "radial-gradient(circle at center, rgba(110,231,183,0.16) 0%, rgba(253,230,138,0.09) 45%, transparent 75%)",
        }}
      />

      <div
        className="absolute bottom-[10%] left-[-10%] h-[400px] w-[440px] rounded-full opacity-40 blur-[120px]"
        style={{
          background:
            "radial-gradient(circle at center, rgba(196,181,253,0.18) 0%, rgba(244,114,182,0.08) 48%, transparent 75%)",
        }}
      />

      {/* Interactive Cursor Refraction Spotlight */}
      {!reducedMotion && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(620px circle at ${cursor.x}% ${cursor.y}%, rgba(196,181,253,0.085), rgba(125,211,252,0.04) 35%, transparent 65%)`,
          }}
        />
      )}
    </div>
  );
}
