"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { evaluatePropFirmApi } from "@/lib/api";
import { DEMO_RUN_ID, evaluateDemoPropFirm } from "@/lib/demoSampleRun";
import type { PropFirmConfig, PropFirmEvaluationResult } from "@/lib/types";
import { AnimatedAward } from "@/components/animate-ui/icons";

interface PropFirmChallengeCardProps {
  runId: string | null;
  defaultRiskPct: number;
  defaultLeverage: number;
}

const PROP_PRESETS: Record<string, PropFirmConfig> = {
  ftmo_2step: {
    preset_name: "FTMO 2-Step ($100k)",
    account_size_usd: 100000,
    steps: 2,
    phase1_target_pct: 10,
    phase2_target_pct: 5,
    max_daily_loss_pct: 5,
    max_overall_loss_pct: 10,
    trailing_drawdown: false,
    min_trading_days: 4,
    max_days: 60,
    leverage: 100,
    risk_per_trade_pct: 1.0,
    simulations: 2000,
    seed: 42,
  },
  fundednext_1step: {
    preset_name: "1-Step Stellar ($100k)",
    account_size_usd: 100000,
    steps: 1,
    phase1_target_pct: 10,
    phase2_target_pct: 0,
    max_daily_loss_pct: 4,
    max_overall_loss_pct: 6,
    trailing_drawdown: true,
    min_trading_days: 5,
    max_days: 60,
    leverage: 30,
    risk_per_trade_pct: 0.75,
    simulations: 2000,
    seed: 42,
  },
  apex_trailing: {
    preset_name: "Trailing Eval ($50k)",
    account_size_usd: 50000,
    steps: 1,
    phase1_target_pct: 6,
    phase2_target_pct: 0,
    max_daily_loss_pct: 3,
    max_overall_loss_pct: 5,
    trailing_drawdown: true,
    min_trading_days: 3,
    max_days: 45,
    leverage: 50,
    risk_per_trade_pct: 0.75,
    simulations: 2000,
    seed: 42,
  },
};

function SemiCircleGauge({
  valuePct,
  rating,
}: {
  valuePct: number;
  rating: PropFirmEvaluationResult["risk_rating"];
}) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const r = 74;
  const halfCircumference = Math.PI * r;
  const dashOffset = halfCircumference * (1 - clamped / 100);

  const badgeTone =
    rating === "Strong Edge"
      ? "bg-emerald-300 text-zinc-950"
      : rating === "Moderate Odds"
      ? "bg-violet-300 text-zinc-950"
      : rating === "High Risk"
      ? "bg-amber-300 text-zinc-950"
      : "bg-rose-400 text-zinc-950";

  return (
    <div className="relative flex flex-col items-center justify-center pt-1">
      <svg viewBox="0 0 180 105" className="h-32 w-52 overflow-visible" role="img" aria-label={`Pass probability ${clamped.toFixed(1)}%`}>
        <defs>
          <linearGradient id="propArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="50%" stopColor="#A855F7" />
            <stop offset="100%" stopColor="#F0ABFC" />
          </linearGradient>
          <filter id="propArcGlow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* Background track */}
        <path
          d="M 16 92 A 74 74 0 0 1 164 92"
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Active glowing violet-pink arc */}
        <path
          d="M 16 92 A 74 74 0 0 1 164 92"
          fill="none"
          stroke="url(#propArcGrad)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={halfCircumference}
          strokeDashoffset={dashOffset}
          filter="url(#propArcGlow)"
          style={{ transition: "stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>

      <div className="-mt-12 text-center">
        <div className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
          {clamped.toFixed(1)}%
        </div>
        <div className="mt-0.5 text-[10px] font-mono tracking-wider text-zinc-400 uppercase">
          Predicted Pass Odds
        </div>
        <span
          className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeTone}`}
        >
          {rating}
        </span>
      </div>
    </div>
  );
}

export default function PropFirmChallengeCard({
  runId,
  defaultRiskPct,
  defaultLeverage,
}: PropFirmChallengeCardProps) {
  const [activePreset, setActivePreset] = useState<string>("ftmo_2step");
  const [cfg, setCfg] = useState<PropFirmConfig>({
    ...PROP_PRESETS.ftmo_2step!,
    risk_per_trade_pct: Math.min(2, Math.max(0.25, defaultRiskPct || 1.0)),
    leverage: defaultLeverage || 100,
  });
  const [result, setResult] = useState<PropFirmEvaluationResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const runEvaluation = useCallback(
    async (targetRunId: string, evalCfg: PropFirmConfig) => {
      if (targetRunId === DEMO_RUN_ID) {
        setError(null);
        setLoading(false);
        setResult(evaluateDemoPropFirm(evalCfg));
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await evaluatePropFirmApi(targetRunId, evalCfg);
        setResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Prop firm simulation failed.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (runId) {
      void runEvaluation(runId, cfg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const applyPreset = (key: string) => {
    const preset = PROP_PRESETS[key];
    if (!preset) return;
    setActivePreset(key);
    setCfg(preset);
    if (runId) {
      void runEvaluation(runId, preset);
    }
  };

  return (
    <section
      id="workbench-propfirm"
      aria-label="Prop Firm Challenge Simulator"
      className="liquid-glass relative min-w-0 overflow-hidden rounded-[28px] p-5"
    >
      {/* Header & Presets */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-violet-400/35 bg-gradient-to-br from-violet-500/25 to-fuchsia-500/15 text-violet-200 shadow-[0_0_24px_rgba(139,92,246,0.3)]">
            <AnimatedAward size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white sm:text-base">
                Prop Firm Challenge Predictor
              </h2>
              <span className="rounded-full border border-violet-300/30 bg-violet-400/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
                2,000-Path Bootstrap Monte Carlo
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Stress-tests your strategy&rsquo;s empirical trade distribution against prop-firm
              daily &amp; overall drawdown rules.
            </p>
          </div>
        </div>

        {/* Preset Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ftmo_2step", label: "FTMO 2-Step" },
            { key: "fundednext_1step", label: "1-Step Trailing" },
            { key: "apex_trailing", label: "$50k Eval" },
          ].map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition ${
                activePreset === p.key
                  ? "border-violet-300 bg-gradient-to-r from-violet-500 to-indigo-500 text-white shadow-[0_0_20px_rgba(139,92,246,0.4)]"
                  : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Grid: Parameters (Left) + Probability Arc & Analytics (Right) */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Configurable Challenge Rules */}
        <div className="space-y-3 xl:col-span-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Account ($)
              </label>
              <input
                type="number"
                step="10000"
                min="5000"
                value={cfg.account_size_usd}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, preset_name: "Custom Challenge", account_size_usd: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-violet-400/60"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Evaluation
              </label>
              <select
                value={cfg.steps}
                onChange={(e) => {
                  setActivePreset("custom");
                  const s = Number(e.target.value) as 1 | 2;
                  setCfg({
                    ...cfg,
                    preset_name: "Custom Challenge",
                    steps: s,
                    phase2_target_pct: s === 1 ? 0 : cfg.phase2_target_pct || 5,
                  });
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-400/60"
              >
                <option value={1} className="bg-[#0D0A18]">1-Step</option>
                <option value={2} className="bg-[#0D0A18]">2-Step</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Leverage
              </label>
              <select
                value={cfg.leverage}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, leverage: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-400/60"
              >
                {[10, 20, 30, 50, 100, 200].map((lev) => (
                  <option key={lev} value={lev} className="bg-[#0D0A18]">
                    1:{lev}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Phase 1 (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="30"
                value={cfg.phase1_target_pct}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, preset_name: "Custom Challenge", phase1_target_pct: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-violet-400/60"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Phase 2 (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="30"
                disabled={cfg.steps === 1}
                value={cfg.steps === 1 ? 0 : cfg.phase2_target_pct}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, preset_name: "Custom Challenge", phase2_target_pct: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-violet-400/60 disabled:opacity-40"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Risk / Trade %
              </label>
              <input
                type="number"
                step="0.25"
                min="0.1"
                max="2"
                value={cfg.risk_per_trade_pct}
                onChange={(e) => setCfg({ ...cfg, risk_per_trade_pct: Number(e.target.value) })}
                className="w-full rounded-2xl border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-violet-400/60"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-rose-300 uppercase">
                Max Daily DD %
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="20"
                value={cfg.max_daily_loss_pct}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, preset_name: "Custom Challenge", max_daily_loss_pct: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-rose-400/25 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-rose-400/60"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-rose-300 uppercase">
                Max Overall DD %
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="30"
                value={cfg.max_overall_loss_pct}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, preset_name: "Custom Challenge", max_overall_loss_pct: Number(e.target.value) });
                }}
                className="w-full rounded-2xl border border-rose-400/25 bg-black/45 px-3 py-1.5 font-mono text-xs text-white tabular-nums outline-none focus:border-rose-400/60"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] text-zinc-400 uppercase">
                Min / Max Days
              </label>
              <div className="grid grid-cols-2 gap-1">
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={cfg.min_trading_days}
                  onChange={(e) => setCfg({ ...cfg, min_trading_days: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-black/45 px-2 py-1.5 font-mono text-xs text-white tabular-nums outline-none"
                />
                <input
                  type="number"
                  min="5"
                  max="365"
                  value={cfg.max_days}
                  onChange={(e) => setCfg({ ...cfg, max_days: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-black/45 px-2 py-1.5 font-mono text-xs text-white tabular-nums outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-white/[0.025] px-3.5 py-2.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={cfg.trailing_drawdown}
                onChange={(e) => {
                  setActivePreset("custom");
                  setCfg({ ...cfg, trailing_drawdown: e.target.checked });
                }}
                className="h-3.5 w-3.5 accent-violet-400"
              />
              <span>Trailing Overall Drawdown</span>
            </label>
            <span className="font-mono text-[10px] text-zinc-500">
              {cfg.trailing_drawdown ? "High-Water-Mark Floor" : "Static Initial Balance Floor"}
            </span>
          </div>

          <button
            type="button"
            disabled={!runId || loading}
            onClick={() => runId && void runEvaluation(runId, cfg)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-500 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.42)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-white" />
            )}
            <span>{loading ? "Running 2,000 Monte Carlo Paths…" : "Predict Challenge Pass Odds"}</span>
          </button>
        </div>

        {/* Monte Carlo Gauge, Breach Breakdown & Risk Sensitivity */}
        <div className="xl:col-span-7">
          {error && (
            <div className="mb-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {!runId ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/25 p-6 text-center text-xs text-zinc-400">
              <Target className="mb-2 h-6 w-6 text-violet-300" />
              Run a backtest first to predict your probability of passing this prop firm challenge.
            </div>
          ) : loading && !result ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-white/8 bg-black/25 text-xs text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-violet-300" />
              <span className="mt-2 font-mono">Bootstrapping 2,000 evaluation paths…</span>
            </div>
          ) : result ? (
            <div className="space-y-4">
              <div className="grid items-center gap-4 rounded-2xl border border-white/8 bg-black/35 p-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <SemiCircleGauge
                    valuePct={result.pass_probability_pct}
                    rating={result.risk_rating}
                  />
                </div>

                <div className="space-y-2.5 md:col-span-7">
                  <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
                    <div className="bento-mint rounded-[18px] p-3">
                      <div className="text-[10px] font-medium text-emerald-200/75 uppercase">
                        Phase 1 Pass
                      </div>
                      <div className="mt-1 text-lg font-bold text-emerald-300 tabular-nums">
                        {result.phase1_pass_prob_pct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bento-lavender rounded-[18px] p-3">
                      <div className="text-[10px] font-medium text-violet-200/75 uppercase">
                        {result.steps === 2 ? "Phase 2 Cond." : "Median Days"}
                      </div>
                      <div className="mt-1 text-lg font-bold text-violet-200 tabular-nums">
                        {result.steps === 2
                          ? `${result.phase2_pass_prob_pct.toFixed(1)}%`
                          : result.median_days_to_pass
                          ? `${result.median_days_to_pass}d`
                          : "—"}
                      </div>
                    </div>
                    <div className="bento-peach rounded-[18px] p-3">
                      <div className="text-[10px] font-medium text-rose-200/75 uppercase">
                        Daily Breach
                      </div>
                      <div className="mt-1 text-base font-bold text-rose-300 tabular-nums">
                        {result.daily_breach_prob_pct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bento-sky rounded-[18px] p-3">
                      <div className="text-[10px] font-medium text-sky-200/75 uppercase">
                        Overall Breach
                      </div>
                      <div className="mt-1 text-base font-bold text-amber-200 tabular-nums">
                        {result.overall_breach_prob_pct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {/* Historical Compliance Pill */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2 font-mono text-[11px]">
                    <span className="flex items-center gap-1.5 text-zinc-300">
                      {result.historical_passed_phase1 ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      <span>
                        Historical Replay:{" "}
                        {result.historical_passed_phase1 ? "Phase 1 Passed" : "Did Not Pass"}
                      </span>
                    </span>
                    <span className="text-zinc-500 tabular-nums">
                      Max Daily -{result.historical_max_daily_dd_pct.toFixed(1)}% &bull; Overall -
                      {result.historical_max_overall_dd_pct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Risk Sensitivity Optimizer Bars */}
              {result.risk_sensitivity.length > 0 && (
                <div className="rounded-2xl border border-white/8 bg-black/30 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] text-zinc-400 uppercase">
                    <span>Risk-Per-Trade Pass Sensitivity ({result.sample_trades_used} trades sampled)</span>
                    {result.median_days_to_pass && (
                      <span className="text-violet-300">
                        Median Pass: {result.median_days_to_pass} trading days
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {result.risk_sensitivity.map((pt) => {
                      const active = Math.abs(pt.risk_per_trade_pct - cfg.risk_per_trade_pct) < 0.05;
                      return (
                        <button
                          key={pt.risk_per_trade_pct}
                          type="button"
                          onClick={() => {
                            const updated = { ...cfg, risk_per_trade_pct: pt.risk_per_trade_pct };
                            setCfg(updated);
                            if (runId) void runEvaluation(runId, updated);
                          }}
                          className={`rounded-xl border p-2.5 text-left font-mono transition ${
                            active
                              ? "border-violet-400/60 bg-violet-500/20"
                              : "border-white/8 bg-white/[0.025] hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-zinc-400">
                            <span>{pt.risk_per_trade_pct.toFixed(1)}% risk</span>
                            {active && <CheckCircle2 className="h-3 w-3 text-violet-300" />}
                          </div>
                          <div className="mt-1 text-base font-semibold text-white tabular-nums">
                            {pt.pass_probability_pct.toFixed(1)}%
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-300"
                              style={{ width: `${Math.min(100, pt.pass_probability_pct)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actionable Fintech Insight */}
              <div className="flex items-start gap-2.5 rounded-2xl border border-violet-400/25 bg-violet-500/10 px-3.5 py-2.5 text-xs text-violet-100">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                <span>{result.recommendation}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
