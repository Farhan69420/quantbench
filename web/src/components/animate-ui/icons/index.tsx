"use client";

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowLeftToLine,
  ArrowRightFromLine,
  ArrowUpRight,
  Award,
  Bot,
  ChevronDown,
  ChevronRight,
  Compass,
  Cpu,
  Crosshair,
  Eye,
  EyeOff,
  Folder,
  GitBranch,
  Globe,
  History,
  Home,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  type LucideIcon,
} from "lucide-react";

type MotionKind = "scale" | "rotate" | "tilt" | "bounce" | "pulse" | "nudge";

export interface AnimatedLucideProps extends Omit<HTMLMotionProps<"span">, "children"> {
  icon: LucideIcon;
  size?: number;
  strokeWidth?: number;
  iconClassName?: string;
  motionKind?: MotionKind;
  animateOnHover?: boolean;
}

const HOVER_VARIANTS: Record<MotionKind, HTMLMotionProps<"span">["whileHover"]> = {
  scale: { scale: 1.14, transition: { type: "spring", stiffness: 420, damping: 18 } },
  rotate: { rotate: 180, transition: { type: "spring", stiffness: 260, damping: 18 } },
  tilt: { rotate: -12, scale: 1.08, transition: { type: "spring", stiffness: 380, damping: 16 } },
  bounce: { y: -2, scale: 1.08, transition: { type: "spring", stiffness: 420, damping: 14 } },
  pulse: { scale: [1, 1.16, 1.05], transition: { duration: 0.45 } },
  nudge: { x: 2, transition: { type: "spring", stiffness: 420, damping: 18 } },
};

/**
 * Animate-UI-style Framer Motion wrapper around Lucide icons with spring micro-interactions.
 */
export function AnimatedLucideIcon({
  icon: Icon,
  size = 16,
  strokeWidth = 1.9,
  className = "",
  iconClassName = "",
  motionKind = "scale",
  animateOnHover = true,
  ...rest
}: AnimatedLucideProps) {
  return (
    <motion.span
      whileHover={animateOnHover ? HOVER_VARIANTS[motionKind] : undefined}
      whileTap={animateOnHover ? { scale: 0.92 } : undefined}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      {...rest}
    >
      <Icon size={size} strokeWidth={strokeWidth} className={iconClassName} />
    </motion.span>
  );
}

type ShortProps = Omit<AnimatedLucideProps, "icon">;

export const AnimatedHome = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Home} motionKind="bounce" {...p} />
);
export const AnimatedSparkles = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Sparkles} motionKind="pulse" {...p} />
);
export const AnimatedLayers = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Layers} motionKind="bounce" {...p} />
);
export const AnimatedSliders = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Sliders} motionKind="tilt" {...p} />
);
export const AnimatedShield = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Shield} motionKind="scale" {...p} />
);
export const AnimatedTrendingUp = (p: ShortProps) => (
  <AnimatedLucideIcon icon={TrendingUp} motionKind="nudge" {...p} />
);
export const AnimatedTrendingDown = (p: ShortProps) => (
  <AnimatedLucideIcon icon={TrendingDown} motionKind="nudge" {...p} />
);
export const AnimatedActivity = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Activity} motionKind="pulse" {...p} />
);
export const AnimatedAward = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Award} motionKind="bounce" {...p} />
);
export const AnimatedHistory = (p: ShortProps) => (
  <AnimatedLucideIcon icon={History} motionKind="tilt" {...p} />
);
export const AnimatedRefreshCw = (p: ShortProps) => (
  <AnimatedLucideIcon icon={RefreshCw} motionKind="rotate" {...p} />
);
export const AnimatedSearch = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Search} motionKind="scale" {...p} />
);
export const AnimatedFolder = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Folder} motionKind="tilt" {...p} />
);
export const AnimatedSettings = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Settings} motionKind="rotate" {...p} />
);
export const AnimatedBot = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Bot} motionKind="bounce" {...p} />
);
export const AnimatedCpu = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Cpu} motionKind="scale" {...p} />
);
export const AnimatedGlobe = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Globe} motionKind="rotate" {...p} />
);
export const AnimatedGitBranch = (p: ShortProps) => (
  <AnimatedLucideIcon icon={GitBranch} motionKind="tilt" {...p} />
);
export const AnimatedCompass = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Compass} motionKind="rotate" {...p} />
);
export const AnimatedPlay = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Play} motionKind="nudge" {...p} />
);
export const AnimatedPlus = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Plus} motionKind="rotate" {...p} />
);
export const AnimatedCollapseLeft = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ArrowLeftToLine} motionKind="scale" {...p} />
);
export const AnimatedExpandRight = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ArrowRightFromLine} motionKind="scale" {...p} />
);
export const AnimatedChevronDown = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ChevronDown} motionKind="bounce" {...p} />
);
export const AnimatedChevronRight = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ChevronRight} motionKind="nudge" {...p} />
);
export const AnimatedMaximize = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Maximize2} motionKind="scale" {...p} />
);
export const AnimatedMinimize = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Minimize2} motionKind="scale" {...p} />
);
export const AnimatedCrosshair = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Crosshair} motionKind="rotate" {...p} />
);
export const AnimatedPenTool = (p: ShortProps) => (
  <AnimatedLucideIcon icon={PenTool} motionKind="tilt" {...p} />
);
export const AnimatedMinus = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Minus} motionKind="scale" {...p} />
);
export const AnimatedSquare = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Square} motionKind="scale" {...p} />
);
export const AnimatedArrowUpRight = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ArrowUpRight} motionKind="nudge" {...p} />
);
export const AnimatedArrowDownRight = (p: ShortProps) => (
  <AnimatedLucideIcon icon={ArrowDownRight} motionKind="nudge" {...p} />
);
export const AnimatedTrash = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Trash2} motionKind="tilt" {...p} />
);
export const AnimatedUndo = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Undo2} motionKind="tilt" {...p} />
);
export const AnimatedEye = (p: ShortProps) => (
  <AnimatedLucideIcon icon={Eye} motionKind="scale" {...p} />
);
export const AnimatedEyeOff = (p: ShortProps) => (
  <AnimatedLucideIcon icon={EyeOff} motionKind="scale" {...p} />
);
