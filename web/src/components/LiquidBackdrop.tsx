"use client";

import React, { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

interface LiquidBackdropProps {
  intensity?: "hero" | "dashboard";
}

/**
 * Cosmic violet luminous orbital arc backdrop + subtle 3D perspective wireframe grid +
 * liquid-glass cursor refraction spotlight (inspired by Customy + Fitonist dark fintech aesthetic).
 */
export default function LiquidBackdrop({ intensity = "dashboard" }: LiquidBackdropProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [cursor, setCursor] = useState<{ x: number; y: number }>({ x: 50, y: 22 });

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
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#04030A]"
    >
      {/* Subtle architectural dashed grid */}
      <div className="absolute inset-0 bg-dashed-grid opacity-55" />

      {/* 3D Perspective Grid Floor */}
      <div
        className={`absolute inset-x-0 top-0 h-[56vh] ${
          isHero ? "opacity-45" : "opacity-28"
        }`}
      >
        <div className="perspective-grid-plane h-full w-full" />
      </div>

      {/* Sweeping Cosmic Luminous Orbital Light Arcs (Customy Reference Signature) */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className={`absolute inset-0 h-full w-full ${
          isHero ? "opacity-95" : "opacity-65"
        }`}
      >
        <defs>
          <radialGradient id="cosmicCoreGlow" cx="22%" cy="10%" r="55%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.42" />
            <stop offset="22%" stopColor="#A78BFA" stopOpacity="0.34" />
            <stop offset="52%" stopColor="#6D28D9" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#04030A" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="rightArcGlow" cx="88%" cy="46%" r="48%">
            <stop offset="0%" stopColor="#F5F3FF" stopOpacity="0.35" />
            <stop offset="28%" stopColor="#8B5CF6" stopOpacity="0.26" />
            <stop offset="60%" stopColor="#4C1D95" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#04030A" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="plasmaRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="30%" stopColor="#C4B5FD" stopOpacity="0.82" />
            <stop offset="65%" stopColor="#7C3AED" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.05" />
          </linearGradient>

          <linearGradient id="plasmaRibbonRight" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="35%" stopColor="#DDD6FE" stopOpacity="0.72" />
            <stop offset="70%" stopColor="#7C3AED" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#04030A" stopOpacity="0" />
          </linearGradient>

          <filter id="arcBlurWide" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="28" />
          </filter>
          <filter id="arcBlurSoft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        {/* Deep atmospheric violet blooms */}
        <rect width="1440" height="900" fill="url(#cosmicCoreGlow)" />
        <rect width="1440" height="900" fill="url(#rightArcGlow)" />

        {/* Upper-left sweeping luminous orbital arc (glow + crisp plasma core) */}
        <path
          d="M -120 190 C 160 175, 420 65, 590 -70"
          fill="none"
          stroke="url(#plasmaRibbon)"
          strokeWidth="56"
          filter="url(#arcBlurWide)"
          opacity="0.7"
        />
        <path
          d="M -120 190 C 160 175, 420 65, 590 -70"
          fill="none"
          stroke="url(#plasmaRibbon)"
          strokeWidth="12"
          filter="url(#arcBlurSoft)"
          opacity="0.85"
        />
        <path
          d="M -120 190 C 160 175, 420 65, 590 -70"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          opacity="0.85"
        />

        {/* Right sweeping orbital energy arc behind dashboard */}
        <path
          d="M 1540 165 C 1320 345, 1180 540, 1265 940"
          fill="none"
          stroke="url(#plasmaRibbonRight)"
          strokeWidth="62"
          filter="url(#arcBlurWide)"
          opacity="0.62"
        />
        <path
          d="M 1540 165 C 1320 345, 1180 540, 1265 940"
          fill="none"
          stroke="url(#plasmaRibbonRight)"
          strokeWidth="10"
          filter="url(#arcBlurSoft)"
          opacity="0.78"
        />
        <path
          d="M 1540 165 C 1320 345, 1180 540, 1265 940"
          fill="none"
          stroke="#F5F3FF"
          strokeWidth="2"
          opacity="0.7"
        />

        {/* Subtle lower emerald-cyan accent aura */}
        <ellipse
          cx="220"
          cy="860"
          rx="420"
          ry="210"
          fill="#4F46E5"
          opacity="0.12"
          filter="url(#arcBlurWide)"
        />
      </svg>

      {/* Interactive Cursor Refraction Spotlight */}
      {!reducedMotion && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(640px circle at ${cursor.x}% ${cursor.y}%, rgba(167,139,250,0.11), rgba(99,102,241,0.045) 36%, transparent 66%)`,
          }}
        />
      )}
    </div>
  );
}
