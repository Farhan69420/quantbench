"use client";

import React from "react";

export type SquircleIconVariant =
  | "layers"
  | "stack"
  | "spark"
  | "bolt"
  | "gauge"
  | "shield"
  | "chart"
  | "window"
  | "grid"
  | "atom";

interface SquircleIconTileProps {
  variant: SquircleIconVariant;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Tactile white squircle architectural icon tile with faint inner grid
 * and signature violet (#7C3AED) accents matching the reference icon sheet.
 */
export default function SquircleIconTile({
  variant,
  size = "md",
  className = "",
}: SquircleIconTileProps) {
  const dim =
    size === "sm"
      ? "h-8 w-8 rounded-[10px]"
      : size === "lg"
      ? "h-12 w-12 rounded-[15px]"
      : "h-10 w-10 rounded-[13px]";

  const svgDim = size === "sm" ? "h-5 w-5" : size === "lg" ? "h-7 w-7" : "h-6 w-6";

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-black/8 bg-gradient-to-b from-white via-[#FAFAFD] to-[#ECEEF5] shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-1px_2px_rgba(124,58,237,0.08)] ${dim} ${className}`}
    >
      {/* Faint architectural wireframe grid inside each squircle */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
          backgroundSize: "10px 10px",
        }}
      />

      <svg
        viewBox="0 0 32 32"
        fill="none"
        className={`relative z-10 ${svgDim}`}
        aria-hidden="true"
      >
        {variant === "layers" && (
          <>
            <path
              d="M6 17.5L16 12L26 17.5L16 23L6 17.5Z"
              fill="#FFFFFF"
              stroke="#94A3B8"
              strokeWidth="1.2"
            />
            <path
              d="M6 13.5L16 8L26 13.5L16 19L6 13.5Z"
              fill="#FFFFFF"
              stroke="#64748B"
              strokeWidth="1.2"
            />
            <circle cx="16" cy="11.5" r="2.2" fill="#7C3AED" />
            <path d="M20.5 18L26 20.4L22.6 21.8L21.3 25.2L20.5 18Z" fill="#7C3AED" />
          </>
        )}

        {variant === "stack" && (
          <>
            <path
              d="M7 20.5L16 15.8L25 20.5L16 25.2L7 20.5Z"
              fill="#F8FAFC"
              stroke="#94A3B8"
              strokeWidth="1.15"
            />
            <path
              d="M7 16.5L16 11.8L25 16.5L16 21.2L7 16.5Z"
              fill="#FFFFFF"
              stroke="#64748B"
              strokeWidth="1.15"
            />
            <path
              d="M7 12.5L16 7.8L25 12.5L16 17.2L7 12.5Z"
              fill="#FFFFFF"
              stroke="#475569"
              strokeWidth="1.2"
            />
            <circle cx="16" cy="8.2" r="2.1" fill="#7C3AED" />
          </>
        )}

        {variant === "spark" && (
          <>
            <circle cx="16" cy="16.5" r="7.5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            <path
              d="M10.5 6.5L11.7 9.6L14.8 10.8L11.7 12L10.5 15.1L9.3 12L6.2 10.8L9.3 9.6L10.5 6.5Z"
              fill="#7C3AED"
            />
            <path d="M19 18L25.2 20.5L21.8 22L20.4 25.4L19 18Z" fill="#7C3AED" />
          </>
        )}

        {variant === "bolt" && (
          <>
            <path
              d="M17.5 6L9.5 17.2H15.8L14.2 26L22.5 14.5H16.2L17.5 6Z"
              fill="#FFFFFF"
              stroke="#64748B"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M10 6.5L11 9L13.5 10L11 11L10 13.5L9 11L6.5 10L9 9L10 6.5Z"
              fill="#7C3AED"
            />
            <circle cx="22.8" cy="22.2" r="2.4" fill="#7C3AED" />
          </>
        )}

        {variant === "gauge" && (
          <>
            <circle cx="15.5" cy="16" r="8.5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            <path d="M15.5 10V11.8M21.5 16H19.7M9.5 16H11.3" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M15.5 16L20 12.2" stroke="#7C3AED" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="15.5" cy="16" r="1.8" fill="#475569" />
            <path d="M23.5 17.5L20.8 22.5H23.2L22.4 26.5L26.5 21H23.9L23.5 17.5Z" fill="#7C3AED" />
          </>
        )}

        {variant === "shield" && (
          <>
            <rect x="6.5" y="8" width="19" height="14" rx="3" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            <circle cx="9.8" cy="11" r="0.9" fill="#EF4444" />
            <circle cx="12.4" cy="11" r="0.9" fill="#F59E0B" />
            <circle cx="15" cy="11" r="0.9" fill="#10B981" />
            <circle cx="22.5" cy="21" r="4.2" fill="#7C3AED" />
            <path d="M20.7 21L22 22.3L24.5 19.7" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {variant === "chart" && (
          <>
            <rect x="6.5" y="7.5" width="19" height="15" rx="3" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            <path d="M10 18.5L13.5 14.5L17 16.5L21.5 11.5" stroke="#7C3AED" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="21.5" cy="11.5" r="2" fill="#7C3AED" />
            <path d="M19.5 19L25.5 21.5L22.2 22.8L20.8 26L19.5 19Z" fill="#7C3AED" />
          </>
        )}

        {variant === "window" && (
          <>
            <rect x="6.5" y="8.5" width="19" height="14.5" rx="3" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            <path d="M10.5 13.5H19.5M10.5 17H16.5" stroke="#7C3AED" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M20 17.5L26 20L22.6 21.3L21.2 24.7L20 17.5Z" fill="#7C3AED" />
          </>
        )}

        {variant === "grid" && (
          <>
            <rect x="6.5" y="8.5" width="19" height="15" rx="3" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
            {[
              [10, 12, "#C4B5FD"],
              [14.5, 12, "#A78BFA"],
              [19, 12, "#7C3AED"],
              [10, 16.5, "#94A3B8"],
              [14.5, 16.5, "#7C3AED"],
              [19, 16.5, "#6D28D9"],
            ].map(([cx, cy, fill], idx) => (
              <rect
                key={idx}
                x={Number(cx)}
                y={Number(cy)}
                width="3"
                height="3"
                rx="1"
                fill={String(fill)}
              />
            ))}
          </>
        )}

        {variant === "atom" && (
          <>
            <rect x="7.5" y="7.5" width="17" height="17" rx="2.5" fill="#FFFFFF" stroke="#7C3AED" strokeWidth="1.15" />
            <ellipse cx="16" cy="16" rx="6" ry="2.6" transform="rotate(35 16 16)" stroke="#94A3B8" strokeWidth="1.1" />
            <ellipse cx="16" cy="16" rx="6" ry="2.6" transform="rotate(-35 16 16)" stroke="#94A3B8" strokeWidth="1.1" />
            <circle cx="16" cy="16" r="1.8" fill="#7C3AED" />
            <rect x="6.3" y="6.3" width="2.4" height="2.4" fill="#7C3AED" />
            <rect x="23.3" y="6.3" width="2.4" height="2.4" fill="#7C3AED" />
            <rect x="6.3" y="23.3" width="2.4" height="2.4" fill="#7C3AED" />
            <rect x="23.3" y="23.3" width="2.4" height="2.4" fill="#7C3AED" />
          </>
        )}
      </svg>
    </span>
  );
}
