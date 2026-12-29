"use client";

import React from "react";

interface LiquidBackdropProps {
  intensity?: "landing" | "dashboard";
}

/**
 * Restrained architectural dark canvas per DESIGN.md.
 * Replaces atmospheric plasma glows with a whisper-quiet hairline top rule
 * so product surfaces, typography, and market data carry all visual weight.
 */
export default function LiquidBackdrop({ intensity = "dashboard" }: LiquidBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#08090a]"
    >
      {intensity === "landing" && (
        <div
          className="absolute inset-x-0 top-0 h-[420px]"
          style={{
            background:
              "radial-gradient(60% 100% at 50% 0%, rgba(94, 106, 210, 0.08) 0%, rgba(8, 9, 10, 0) 100%)",
          }}
        />
      )}
    </div>
  );
}
