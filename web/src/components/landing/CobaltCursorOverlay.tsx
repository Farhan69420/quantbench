"use client";

import React, { useEffect, useRef, useState } from "react";

interface Ripple {
  id: number;
  x: number;
  y: number;
}

interface BgMarker {
  id: number;
  x: number;
  y: number;
}

const INTERACTIVE_SELECTOR =
  'a, button, input[type="range"], summary, [role="button"], [data-cursor-expand="true"]';
const BLOCK_MARKER_SELECTOR =
  'a, button, input, select, textarea, summary, details, label, [role="button"], [data-no-marker="true"]';

export default function CobaltCursorOverlay({
  theme = "light",
}: {
  theme?: "light" | "dark";
}) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [markers, setMarkers] = useState<BgMarker[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fineQuery = window.matchMedia("(pointer: fine)");

    const syncCapabilities = () => {
      setEnabled(!reducedQuery.matches);
      setIsFinePointer(fineQuery.matches);
    };

    syncCapabilities();
    reducedQuery.addEventListener("change", syncCapabilities);
    fineQuery.addEventListener("change", syncCapabilities);

    return () => {
      reducedQuery.removeEventListener("change", syncCapabilities);
      fineQuery.removeEventListener("change", syncCapabilities);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let rafId = 0;
    let hidden = document.hidden;

    const target = { x: -120, y: -120, visible: false, expanded: false, pressed: false };
    const current = { x: -120, y: -120, size: 18, opacity: 0 };

    const updateRingDom = () => {
      const el = ringRef.current;
      if (!el) return;
      el.style.transform = `translate3d(${current.x - current.size / 2}px, ${current.y - current.size / 2}px, 0)`;
      el.style.width = `${current.size}px`;
      el.style.height = `${current.size}px`;
      el.style.opacity = current.opacity.toFixed(3);
    };

    const tick = () => {
      if (hidden || !isFinePointer) return;
      const desiredSize = target.pressed ? 12 : target.expanded ? 34 : 18;
      const desiredOpacity = target.visible ? (target.expanded ? 0.88 : 0.65) : 0;

      current.x += (target.x - current.x) * 0.24;
      current.y += (target.y - current.y) * 0.24;
      current.size += (desiredSize - current.size) * 0.24;
      current.opacity += (desiredOpacity - current.opacity) * 0.22;

      updateRingDom();
      rafId = window.requestAnimationFrame(tick);
    };

    if (isFinePointer) {
      rafId = window.requestAnimationFrame(tick);
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!target.visible) {
        current.x = e.clientX;
        current.y = e.clientY;
      }
      target.x = e.clientX;
      target.y = e.clientY;
      target.visible = true;
      const el = e.target as HTMLElement | null;
      target.expanded = Boolean(el?.closest(INTERACTIVE_SELECTOR));
    };

    const onPointerLeave = () => {
      target.visible = false;
      target.expanded = false;
      target.pressed = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      const x = e.clientX;
      const y = e.clientY;

      if (e.pointerType === "mouse") {
        target.x = x;
        target.y = y;
        target.pressed = true;
      }

      const rippleId = nextIdRef.current++;
      setRipples((prev) => [...prev.slice(-5), { id: rippleId, x, y }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== rippleId));
      }, 370);

      // Drop small fading marker only when clicking empty background (max 8 on screen)
      const targetEl = e.target as HTMLElement | null;
      if (e.pointerType === "mouse" && !targetEl?.closest(BLOCK_MARKER_SELECTOR)) {
        const markerId = nextIdRef.current++;
        setMarkers((prev) => [...prev.slice(-7), { id: markerId, x, y }]);
        window.setTimeout(() => {
          setMarkers((prev) => prev.filter((m) => m.id !== markerId));
        }, 980);
      }
    };

    const onPointerUp = () => {
      target.pressed = false;
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (hidden) {
        cancelAnimationFrame(rafId);
      } else if (isFinePointer) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, isFinePointer]);

  if (!enabled) return null;

  const accentColor = theme === "dark" ? "#5B82FF" : "#2447D8";
  const ringFill = theme === "dark" ? "rgba(91, 130, 255, 0.1)" : "rgba(36, 71, 216, 0.05)";

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {/* Eased trailing cobalt ring (fine pointers only; native cursor stays visible) */}
      {isFinePointer && (
        <div
          ref={ringRef}
          className="fixed top-0 left-0 rounded-full border-[1.5px] will-change-transform"
          style={{
            width: 18,
            height: 18,
            opacity: 0,
            borderColor: accentColor,
            backgroundColor: ringFill,
          }}
        />
      )}

      {/* Click / tap expanding ripples (~350ms) */}
      {ripples.map((r) => (
        <span
          key={r.id}
          className="landing-click-ripple fixed rounded-full border-[1.5px]"
          style={{
            left: r.x,
            top: r.y,
            width: 28,
            height: 28,
            borderColor: accentColor,
          }}
        />
      ))}

      {/* Empty-background click markers (fade within 1s, max 8) */}
      {markers.map((m) => (
        <span
          key={m.id}
          className="landing-bg-marker fixed flex items-center justify-center"
          style={{
            left: m.x,
            top: m.y,
            width: 16,
            height: 16,
          }}
        >
          <span
            className="h-[1px] w-3 opacity-75"
            style={{ backgroundColor: accentColor }}
          />
          <span
            className="absolute h-3 w-[1px] opacity-75"
            style={{ backgroundColor: accentColor }}
          />
          <span
            className="absolute h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
        </span>
      ))}
    </div>
  );
}
