"use client";

import React from "react";
import { GlyphBackground } from "@/components/animate-ui/backgrounds/glyph";

interface LiquidBackdropProps {
  intensity?: "hero" | "landing" | "dashboard";
}

const COLORS = {
  text: "",
  white: "#ffffff",
  blue: "#3b9eff",
  violet: "#a78bfa",
  emerald: "#34d399",
  amber: "#fbbf24",
  rose: "#fb7185",
} as const;

export default function LiquidBackdrop({ intensity = "dashboard" }: LiquidBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#121212]"
    >
      {/* Interactive Animate-UI Glyph Matrix Background */}
      <GlyphBackground
        className="absolute inset-0 bg-[#121212] text-white"
        glowColor={intensity === "dashboard" ? COLORS.blue : COLORS.violet}
        shapeColor={intensity === "dashboard" ? COLORS.violet : COLORS.blue}
        fontSize={10}
        interactive={true}
      />

      {/* Soft top-edge ambient vignette so liquid-glass cards read cleanly */}
      <div
        className="absolute inset-0"
        style={{
          background:
            intensity !== "dashboard"
              ? "radial-gradient(62% 48% at 50% 0%, rgba(167, 139, 250, 0.14) 0%, rgba(18, 18, 18, 0.12) 55%, rgba(12, 12, 15, 0.55) 100%)"
              : "radial-gradient(75% 55% at 50% 0%, rgba(59, 158, 255, 0.08) 0%, rgba(18, 18, 18, 0.16) 60%, rgba(12, 12, 15, 0.55) 100%)",
        }}
      />
    </div>
  );
}
