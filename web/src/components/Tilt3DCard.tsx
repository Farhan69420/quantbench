"use client";

import React, { useRef, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";

interface Tilt3DCardProps {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  maxTilt?: number;
  glareColor?: string;
  id?: string;
}

/**
 * Hardware-accelerated 3D magnetic tilt card with live cursor specular glass reflection.
 */
export function Tilt3DCard({
  children,
  className = "",
  wrapperClassName = "",
  maxTilt = 9,
  glareColor = "rgba(167, 139, 250, 0.22)",
  id,
}: Tilt3DCardProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const ref = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 24, mass: 0.5 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 24, mass: 0.5 });
  const smoothGlareX = useSpring(glareX, { stiffness: 220, damping: 28 });
  const smoothGlareY = useSpring(glareY, { stiffness: 220, damping: 28 });

  const glareBg = useMotionTemplate`radial-gradient(360px circle at ${smoothGlareX}% ${smoothGlareY}%, ${glareColor}, transparent 72%)`;

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawY.set((px - 0.5) * maxTilt * 2);
    rawX.set((0.5 - py) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
  };

  const handleLeave = () => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
    glareX.set(50);
    glareY.set(50);
  };

  return (
    <div id={id} style={{ perspective: "1200px" }} className={`min-w-0 ${wrapperClassName}`}>
      <motion.div
        ref={ref}
        onMouseEnter={() => setHovered(true)}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={
          reducedMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
        }
        className={`relative overflow-hidden transition-shadow duration-300 ${className}`}
      >
        {/* Specular liquid-glass light reflection following pointer */}
        {!reducedMotion && (
          <motion.div
            aria-hidden="true"
            style={{ background: glareBg, opacity: hovered ? 1 : 0 }}
            className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          />
        )}
        <div className="relative z-20" style={{ transform: "translateZ(16px)" }}>
          {children}
        </div>
      </motion.div>
    </div>
  );
}

interface Scroll3DStageProps {
  children: React.ReactNode;
  className?: string;
  startRotateX?: number;
  startScale?: number;
  startY?: number;
}

/**
 * Scroll-driven 3D keynote stage: smoothly unfolds from tilted 3D perspective
 * upright into crisp focus as the visitor scrolls through the presentation.
 */
export function Scroll3DStage({
  children,
  className = "",
  startRotateX = 16,
  startScale = 0.93,
  startY = 48,
}: Scroll3DStageProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "center center"],
  });

  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.4 });
  const rotateX = useTransform(smooth, [0, 1], [startRotateX, 0]);
  const scale = useTransform(smooth, [0, 1], [startScale, 1]);
  const y = useTransform(smooth, [0, 1], [startY, 0]);
  const opacity = useTransform(smooth, [0, 0.35, 1], [0.25, 0.85, 1]);

  return (
    <div
      ref={containerRef}
      style={{ perspective: "1500px" }}
      className={`overflow-x-clip ${className}`}
    >
      <motion.div
        style={
          reducedMotion
            ? undefined
            : {
                rotateX,
                scale,
                y,
                opacity,
                transformStyle: "preserve-3d",
                transformOrigin: "center bottom",
              }
        }
      >
        {children}
      </motion.div>
    </div>
  );
}
