"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Shield, Trophy } from "lucide-react";
import { evaluatePropFirmApi } from "@/lib/api";
import type { PropFirmConfig, PropFirmEvaluationResult } from "@/lib/types";

interface PropFirmChallengeCardProps {
  runId: string | null;
  defaultRiskPct: number;
  defaultLeverage: number;
}

const PRESETS: Record<string, Omit<PropFirmConfig, "risk_per_trade_pct" | "leverage">> = {
  "FTMO 2-Step": {
    preset_name: "FTMO 2-Step",
    account_size_usd: 100000,
    steps: 2,
    phase1_target_pct: 10.0,
    phase2_target_pct: 5.0,
    max_daily_loss_pct: 5.0,
    max_overall_loss_pct: 10.0,
    trailing_drawdown: false,
    min_trading_days: 4,
    max_days: 60,
    simulations: 2000,
    seed: 42,
  },
  "1-Step Trailing": {
    preset_name: "1-Step Trailing",
    account_size_usd: 100000,
    steps: 1,
    phase1_target_pct: 10.0,
    phase2_target_pct: 0.0,
    max_daily_loss_pct: 4.0,
    max_overall_loss_pct: 6.0,
    trailing_drawdown: true,
    min_trading_days: 3,
    max_days: 45,
    simulations: 2000,
    seed: 42,
  },
  "$50k Eval": {
    preset_name: "$50k Eval",
    account_size_usd: 50000,
    steps: 2,
    phase1_target_pct: 8.0,
    phase2_target_pct: 5.0,
    max_daily_loss_pct: 4.0,
    max_overall_loss_pct: 8.0,
    trailing_drawdown: false,
    min_trading_days: 3,
    max_days: 45,
    simulations: 2000,
    seed: 42,
  },
};

export default function PropFirmChallengeCard({
  runId,
  defaultRiskPct,
  defaultLeverage,
}: PropFirmChallengeCardProps) {
  const [preset, setPreset] = useState<string>("FTMO 2-Step");
  const [accountSize, setAccountSize] = useState<number>(100000);
  const [steps, setSteps] = useState<1 | 2>(2);
  const [phase1Target, setPhase1Target] = useState<number>(10.0);
  const [phase2Target, setPhase2Target] = useState<number>(5.0);
  const [dailyLossLimit, setDailyLossLimit] = useState<number>(5.0);
  const [overallLossLimit, setOverallLossLimit] = useState<number>(10.0);
  const [trailingDd, setTrailingDd] = useState<boolean>(false);
  const [minDays, setMinDays] = useState<number>(4);
  const [maxDays, setMaxDays] = useState<number>(60);
  const [riskPerTrade, setRiskPerTrade] = useState<number>(defaultRiskPct || 1.0);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PropFirmEvaluationResult | null>(null);

  useEffect(() => {
    setRiskPerTrade(defaultRiskPct || 1.0);
  }, [defaultRiskPct]);

  const applyPreset = (name: string) => {
    const p = PRESETS[name];
    if (!p) return;
    setPreset(name);
    setAccountSize(p.account_size_usd);
    setSteps(p.steps);
    setPhase1Target(p.phase1_target_pct);
    setPhase2Target(p.phase2_target_pct);
    setDailyLossLimit(p.max_daily_loss_pct);
    setOverallLossLimit(p.max_overall_loss_pct);
    setTrailingDd(p.trailing_drawdown);
    setMinDays(p.min_trading_days);
    setMaxDays(p.max_days);
  };

  const evaluate = useCallback(async () => {
    if (!runId) return;
    setLoading(true);
    setError(null);
    try {
      const cfg: PropFirmConfig = {
        preset_name: preset,
        account_size_usd: accountSize,
        steps,
        phase1_target_pct: phase1Target,
        phase2_target_pct: steps === 2 ? phase2Target : 0,
        max_daily_loss_pct: dailyLossLimit,
        max_overall_loss_pct: overallLossLimit,
        trailing_drawdown: trailingDd,
        min_trading_days: minDays,
        max_days: maxDays,
        leverage: defaultLeverage || 100,
        risk_per_trade_pct: riskPerTrade,
        simulations: 2000,
        seed: 42,
      };
      const res = await evaluatePropFirmApi(runId, cfg);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prop firm evaluation failed.");
    } finally {
      setLoading(false);
    }
  }, [
    runId,
    preset,
    accountSize,
    steps,
    phase1Target,
    phase2Target,
    dailyLossLimit,
    overallLossLimit,
    trailingDd,
    minDays,
    maxDays,
    defaultLeverage,
    riskPerTrade,
  ]);

  useEffect(() => {
    if (runId) {
      void evaluate();
    } else {
      setResult(null);
    }
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps

  const passPct = result?.pass_probability_pct ?? 0;
  const clamped = Math.max(0, Math.min(100, passPct));
  const arcLen = 251.2;
  const strokeOffset = arcLen - (clamped / 100) * arcLen;

  const ratingAccent =
    result?.risk_rating === "Strong Edge"
      ? "#0ecb81"
      : result?.risk_rating === "Moderate Odds"
      ? "#5e6ad2"
      : result?.risk_rating === "High Risk"
      ? "#f0b90b"
      : "#f6465d";

  return (
    <section
      id="workbench-propfirm"
      aria-label="Prop Firm Challenge Simulator"
      className="qb-panel min-w-0 overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22252b] bg-[#141619] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-4 w-4 text-[#a1a7b3]" />
          <div>
            <h2 className="text-[14px] font-medium text-[#f3f4f6]">
              Prop Firm Challenge Simulator
            </h2>
            <p className="text-[11px] text-[#68707d]">
              2,000-path Monte Carlo pass probability from empirical trade distribution
            </p>
          </div>
        </div>

        <div className="inline-flex items-center rounded-[6px] border border-[#22252b] bg-[#0f1012] p-0.5">
          {Object.keys(PRESETS).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => applyPreset(name)}
              className={`rounded-[4px] px-2.5 py-1 font-mono text-[11px] transition-colors ${
                preset === name
                  ? "bg-[#f3f4f6] font-medium text-[#08090a]"
                  : "text-[#8a92a0] hover:text-[#f3f4f6]"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[#22252b] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        {/* Left: Rule Configuration */}
        <div className="space-y-4 p-5 xl:col-span-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Account ($)</label>
              <input
                type="number"
                step="10000"
                min="5000"
                value={accountSize}
                onChange={(e) => {
                  setPreset("Custom");
                  setAccountSize(Number(e.target.value));
                }}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Evaluation</label>
              <select
                value={steps}
                onChange={(e) => {
                  setPreset("Custom");
                  setSteps(Number(e.target.value) as 1 | 2);
                }}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px]"
              >
                <option value={2} className="bg-[#0f1012]">2-Step</option>
                <option value={1} className="bg-[#0f1012]">1-Step</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Risk / Trade %</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="3.0"
                value={riskPerTrade}
                onChange={(e) => setRiskPerTrade(Number(e.target.value))}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Phase 1 Target %</label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={phase1Target}
                onChange={(e) => {
                  setPreset("Custom");
                  setPhase1Target(Number(e.target.value));
                }}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            {steps === 2 && (
              <div>
                <label className="mb-1 block text-[11px] text-[#8a92a0]">Phase 2 Target %</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={phase2Target}
                  onChange={(e) => {
                    setPreset("Custom");
                    setPhase2Target(Number(e.target.value));
                  }}
                  className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Daily Loss Limit %</label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={dailyLossLimit}
                onChange={(e) => {
                  setPreset("Custom");
                  setDailyLossLimit(Number(e.target.value));
                }}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Max Overall DD %</label>
              <input
                type="number"
                step="0.5"
                min="2"
                value={overallLossLimit}
                onChange={(e) => {
                  setPreset("Custom");
                  setOverallLossLimit(Number(e.target.value));
                }}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Min Days</label>
              <input
                type="number"
                min="0"
                max="30"
                value={minDays}
                onChange={(e) => setMinDays(Number(e.target.value))}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#8a92a0]">Time Limit (d)</label>
              <input
                type="number"
                min="5"
                max="365"
                value={maxDays}
                onChange={(e) => setMaxDays(Number(e.target.value))}
                className="qb-input w-full px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#a1a7b3]">
              <input
                type="checkbox"
                checked={trailingDd}
                onChange={(e) => {
                  setPreset("Custom");
                  setTrailingDd(e.target.checked);
                }}
                className="h-3.5 w-3.5 accent-[#5e6ad2]"
              />
              <span>Trailing drawdown floor</span>
            </label>

            <button
              type="button"
              disabled={!runId || loading}
              onClick={() => void evaluate()}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#5e6ad2] px-3.5 py-2 text-[12px] font-medium text-white transition-colors hover:bg-[#717ce0] disabled:opacity-45"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Shield className="h-3.5 w-3.5" />
              )}
              <span>Predict Pass Odds</span>
            </button>
          </div>
        </div>

        {/* Right: Clean Semi-Circle Gauge & Monte Carlo Breakdown */}
        <div className="flex flex-col justify-between gap-4 p-5 xl:col-span-7">
          {error ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-[#f6465d]/30 bg-[#f6465d]/10 px-3 py-2.5 text-[12px] text-[#f6465d]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : !result ? (
            <div className="flex min-h-[190px] flex-col items-center justify-center text-center text-[12px] text-[#68707d]">
              <Trophy className="mb-2 h-6 w-6 text-[#313640]" />
              Run or select a backtest to compute challenge pass probability.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-12">
                {/* Precision Hairline Semi-Circle Gauge (No neon blur) */}
                <div className="flex flex-col items-center md:col-span-5">
                  <div className="relative flex w-full max-w-[210px] flex-col items-center">
                    <svg viewBox="0 0 200 112" className="w-full overflow-visible">
                      <path
                        d="M 20 100 A 80 80 0 0 1 180 100"
                        fill="none"
                        stroke="#1b1e23"
                        strokeWidth="12"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 20 100 A 80 80 0 0 1 180 100"
                        fill="none"
                        stroke={ratingAccent}
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray={arcLen}
                        strokeDashoffset={strokeOffset}
                        style={{ transition: "stroke-dashoffset 0.55s ease" }}
                      />
                    </svg>
                    <div className="-mt-12 text-center">
                      <div className="font-mono text-[28px] font-medium text-[#f3f4f6] tabular-nums">
                        {result.pass_probability_pct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-[#68707d]">Predicted Pass Odds</div>
                    </div>
                  </div>
                  <span
                    className="mt-2.5 rounded-[4px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase"
                    style={{
                      borderColor: `${ratingAccent}45`,
                      backgroundColor: `${ratingAccent}14`,
                      color: ratingAccent,
                    }}
                  >
                    {result.risk_rating}
                  </span>
                </div>

                {/* 4-Cell Hairline Telemetry Matrix */}
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border border-[#22252b] bg-[#22252b] md:col-span-7">
                  <div className="bg-[#141619] p-3">
                    <div className="text-[11px] text-[#68707d]">Phase 1 Pass</div>
                    <div className="mt-1 font-mono text-[15px] font-medium text-[#f3f4f6] tabular-nums">
                      {result.phase1_pass_prob_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#141619] p-3">
                    <div className="text-[11px] text-[#68707d]">
                      {result.steps === 2 ? "Phase 2 Cond." : "Median Days"}
                    </div>
                    <div className="mt-1 font-mono text-[15px] font-medium text-[#f3f4f6] tabular-nums">
                      {result.steps === 2
                        ? `${result.phase2_pass_prob_pct.toFixed(1)}%`
                        : result.median_days_to_pass
                        ? `${result.median_days_to_pass}d`
                        : "—"}
                    </div>
                  </div>
                  <div className="bg-[#141619] p-3">
                    <div className="text-[11px] text-[#68707d]">Daily Breach</div>
                    <div className="mt-1 font-mono text-[15px] font-medium text-[#f6465d] tabular-nums">
                      {result.daily_breach_prob_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#141619] p-3">
                    <div className="text-[11px] text-[#68707d]">Overall Breach</div>
                    <div className="mt-1 font-mono text-[15px] font-medium text-[#f6465d] tabular-nums">
                      {result.overall_breach_prob_pct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Risk Sizing Sensitivity Bar Row */}
              {result.risk_sensitivity.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-[11px] text-[#68707d]">
                    <span>Risk Sizing Sensitivity</span>
                    <span className="font-mono">
                      {result.sample_trades_used} trades ·{" "}
                      {result.historical_passed_phase1 ? "Hist. Compliant" : "Hist. Breached"}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {result.risk_sensitivity.map((pt) => {
                      const active = Math.abs(pt.risk_per_trade_pct - riskPerTrade) < 0.05;
                      return (
                        <button
                          key={pt.risk_per_trade_pct}
                          type="button"
                          onClick={() => setRiskPerTrade(pt.risk_per_trade_pct)}
                          className={`rounded-[6px] border p-2.5 text-left transition-colors ${
                            active
                              ? "border-[#5e6ad2] bg-[#141619]"
                              : "border-[#22252b] bg-[#0f1012] hover:border-[#313640]"
                          }`}
                        >
                          <div className="font-mono text-[10px] text-[#68707d]">
                            {pt.risk_per_trade_pct.toFixed(1)}% risk
                          </div>
                          <div className="mt-1 font-mono text-[13px] font-medium text-[#f3f4f6] tabular-nums">
                            {pt.pass_probability_pct.toFixed(1)}%
                          </div>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#1b1e23]">
                            <div
                              className="h-full rounded-full bg-[#5e6ad2]"
                              style={{ width: `${Math.max(4, pt.pass_probability_pct)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Concise Recommendation Footer */}
              <div className="flex items-start gap-2 rounded-[6px] border border-[#22252b] bg-[#141619] px-3 py-2.5 text-[12px] text-[#a1a7b3]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5e6ad2]" />
                <span>{result.recommendation}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
