"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { LogOut, Menu, X } from "lucide-react";
import type { AuthUser } from "@/lib/types";
import {
  AnimatedActivity,
  AnimatedAward,
  AnimatedChevronDown,
  AnimatedChevronRight,
  AnimatedCollapseLeft,
  AnimatedExpandRight,
  AnimatedFolder,
  AnimatedHistory,
  AnimatedHome,
  AnimatedLayers,
  AnimatedRefreshCw,
  AnimatedSearch,
  AnimatedSliders,
  AnimatedSparkles,
  AnimatedTrendingUp,
} from "@/components/animate-ui/icons";

export type WorkbenchSection =
  | "agent"
  | "overview"
  | "charts"
  | "propfirm"
  | "journal"
  | "execution";

interface WorkbenchSidebarProps {
  activeSection: WorkbenchSection;
  onSelectSection: (section: WorkbenchSection) => void;
  symbols: readonly string[];
  activeSymbol: string;
  onSelectSymbol: (sym: string) => void;
  groqConfigured: boolean;
  onRefresh: () => void;
  runCount: number;
  user?: AuthUser | null;
  onSignOut?: () => void;
}

export default function WorkbenchSidebar({
  activeSection,
  onSelectSection,
  symbols,
  activeSymbol,
  onSelectSymbol,
  groqConfigured,
  onRefresh,
  runCount,
  user,
  onSignOut,
}: WorkbenchSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [marketsOpen, setMarketsOpen] = useState<boolean>(true);
  const [query, setQuery] = useState<string>("");

  const navItems: Array<{
    id: WorkbenchSection;
    label: string;
    group: "workspace" | "more";
    badge?: string;
    renderIcon: () => React.ReactNode;
  }> = useMemo(
    () => [
      {
        id: "agent",
        label: "Strategy Agent",
        group: "workspace",
        renderIcon: () => <AnimatedSparkles size={16} className="text-violet-300" />,
      },
      {
        id: "overview",
        label: "Overview KPIs",
        group: "workspace",
        renderIcon: () => <AnimatedActivity size={16} className="text-sky-300" />,
      },
      {
        id: "charts",
        label: "Interactive Chart",
        group: "workspace",
        renderIcon: () => <AnimatedTrendingUp size={16} className="text-emerald-300" />,
      },
      {
        id: "propfirm",
        label: "Prop Firm Lab",
        group: "workspace",
        renderIcon: () => <AnimatedAward size={16} className="text-amber-300" />,
      },
      {
        id: "journal",
        label: "Trade Journal",
        group: "more",
        badge: runCount > 0 ? String(runCount) : undefined,
        renderIcon: () => <AnimatedHistory size={16} className="text-zinc-300" />,
      },
      {
        id: "execution",
        label: "Execution & Risk",
        group: "more",
        renderIcon: () => <AnimatedSliders size={16} className="text-zinc-300" />,
      },
    ],
    [runCount]
  );

  const q = query.trim().toLowerCase();
  const filteredWorkspace = navItems.filter(
    (i) => i.group === "workspace" && (!q || i.label.toLowerCase().includes(q))
  );
  const filteredMore = navItems.filter(
    (i) => i.group === "more" && (!q || i.label.toLowerCase().includes(q))
  );
  const filteredSymbols = symbols.filter((s) => !q || s.toLowerCase().includes(q));

  const handleSelectNav = (section: WorkbenchSection) => {
    onSelectSection(section);
    setMobileOpen(false);
  };

  const handlePickSymbol = (sym: string) => {
    onSelectSymbol(sym);
    setMobileOpen(false);
  };

  const renderSidebarInner = (isCompact: boolean) => (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div className="space-y-4 overflow-y-auto pr-0.5">
        {/* Top Brand Row (Mirrors "Studio workspace" + Collapse Arrow) */}
        <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 text-white transition hover:opacity-90"
            title="QuantBench Home"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.07] text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <AnimatedLayers size={16} />
            </span>
            {!isCompact && (
              <span className="truncate text-[14px] font-semibold tracking-tight text-white">
                QuantBench
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => {
              if (mobileOpen) {
                setMobileOpen(false);
              } else {
                setCollapsed((v) => !v);
              }
            }}
            aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
            title={isCompact ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" />
            ) : isCompact ? (
              <AnimatedExpandRight size={15} />
            ) : (
              <AnimatedCollapseLeft size={15} />
            )}
          </button>
        </div>

        {/* Frosted Search Input (Mirrors "Find a page") */}
        {!isCompact && (
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400">
              <AnimatedSearch size={14} animateOnHover={false} />
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a section or feed…"
              className="w-full rounded-2xl border border-white/10 bg-white/[0.06] py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-400 outline-none transition focus:border-violet-400/45 focus:bg-white/[0.09]"
            />
          </div>
        )}

        {/* Workspace Group */}
        <div className="space-y-1">
          {!isCompact && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">Workspace</div>
          )}

          <Link
            href="/"
            title="Home"
            className={`flex items-center gap-2.5 rounded-2xl px-2.5 py-2 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white ${
              isCompact ? "justify-center" : ""
            }`}
          >
            <AnimatedHome size={16} className="text-zinc-300" />
            {!isCompact && <span>Home</span>}
          </Link>

          {/* Collapsible Markets Folder (Mirrors "Projects" accordion) */}
          {!isCompact ? (
            <div>
              <button
                type="button"
                onClick={() => setMarketsOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-2xl px-2.5 py-2 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <AnimatedFolder size={16} className="text-zinc-300" />
                  <span>Markets</span>
                </span>
                {marketsOpen ? (
                  <AnimatedChevronDown size={14} className="text-zinc-400" />
                ) : (
                  <AnimatedChevronRight size={14} className="text-zinc-400" />
                )}
              </button>

              <AnimatePresence initial={false}>
                {marketsOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-0.5 space-y-0.5 overflow-hidden pl-4"
                  >
                    {filteredSymbols.map((sym) => {
                      const isActiveSym = sym === activeSymbol;
                      return (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => handlePickSymbol(sym)}
                          className={`flex w-full items-center justify-between rounded-2xl px-3 py-1.5 font-mono text-xs transition ${
                            isActiveSym
                              ? "border border-white/12 bg-white/[0.10] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                              : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                          }`}
                        >
                          <span>{sym}</span>
                          {isActiveSym && (
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_#34d399]" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : null}

          {filteredWorkspace.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-center justify-between rounded-2xl px-2.5 py-2 text-[13px] transition ${
                  active
                    ? "border border-white/12 bg-white/[0.11] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                    : "font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                } ${isCompact ? "justify-center" : ""}`}
              >
                <span className="flex items-center gap-2.5">
                  {item.renderIcon()}
                  {!isCompact && <span>{item.label}</span>}
                </span>
                {!isCompact && active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* More Group */}
        <div className="space-y-1 border-t border-white/8 pt-3">
          {!isCompact && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">More</div>
          )}

          {filteredMore.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-center justify-between rounded-2xl px-2.5 py-2 text-[13px] transition ${
                  active
                    ? "border border-white/12 bg-white/[0.11] font-semibold text-white"
                    : "font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                } ${isCompact ? "justify-center" : ""}`}
              >
                <span className="flex items-center gap-2.5">
                  {item.renderIcon()}
                  {!isCompact && <span>{item.label}</span>}
                </span>
                {!isCompact && item.badge && (
                  <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            title="Refresh Workbench"
            onClick={onRefresh}
            className={`flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white ${
              isCompact ? "justify-center" : ""
            }`}
          >
            <AnimatedRefreshCw size={16} className="text-zinc-300" />
            {!isCompact && <span>Refresh Engine</span>}
          </button>
        </div>
      </div>

      {/* Bottom User Account Profile + Sign Out Footer */}
      <div className="mt-3 border-t border-white/10 pt-3">
        <div
          className={`flex items-center gap-2.5 rounded-2xl px-2 py-1.5 transition hover:bg-white/[0.05] ${
            isCompact ? "justify-center" : "justify-between"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-violet-300/35 bg-gradient-to-br from-violet-500/30 to-sky-500/25 font-mono text-xs font-semibold text-white uppercase">
              {(user?.full_name || user?.email || "QB").slice(0, 2)}
              <span
                className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#14151c] ${
                  groqConfigured ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
            </span>
            {!isCompact && (
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {user?.full_name || "Quant Trader"}
                </div>
                <div className="truncate font-mono text-[10px] text-zinc-400">
                  {user?.email || (groqConfigured ? "Groq Ready" : "BYOK Mode")}
                </div>
              </div>
            )}
          </div>
          {!isCompact && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Compact Floating Trigger Bar (Replaces top navbar on small screens) */}
      <div className="sticky top-3 z-30 mx-3 mb-2 flex items-center justify-between rounded-2xl px-3.5 py-2.5 liquid-sidebar lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open workspace sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 bg-white/[0.07] text-white"
          >
            <Menu className="h-4 w-4" />
          </button>
          <Link href="/" className="text-sm font-semibold tracking-tight text-white">
            QuantBench
          </Link>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-200">
          <span
            className={`h-2 w-2 rounded-full ${
              groqConfigured ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-amber-400"
            }`}
          />
          <span>{activeSymbol}</span>
        </div>
      </div>

      {/* Mobile Slide-Over Floating Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -290, opacity: 0.5 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -290, opacity: 0 }}
              transition={{ type: "spring", stiffness: 340, damping: 32 }}
              className="liquid-sidebar absolute top-3 bottom-3 left-3 w-[264px] rounded-[28px]"
            >
              {renderSidebarInner(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Floating Translucent Liquid-Glass Sidebar */}
      <aside
        aria-label="Workbench navigation sidebar"
        className={`hidden shrink-0 transition-[width] duration-300 lg:block ${
          collapsed ? "w-[74px]" : "w-[248px]"
        }`}
      >
        <div className="liquid-sidebar sticky top-4 h-[calc(100vh-2rem)] rounded-[28px]">
          {renderSidebarInner(collapsed)}
        </div>
      </aside>
    </>
  );
}
