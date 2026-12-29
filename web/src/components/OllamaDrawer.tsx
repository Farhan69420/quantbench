"use client";

import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { draftStrategyApi, registerStrategyApi } from "@/lib/api";
import type { DraftStrategyResponse } from "@/lib/types";

interface OllamaDrawerProps {
  open: boolean;
  onClose: () => void;
  ollamaConnected: boolean;
  defaultModel: string;
  onRegistered: (strategyName: string) => void;
}

const EXAMPLE_PROMPTS = [
  "Build a 20-bar Donchian breakout strategy for XAUUSD with ATR trailing stop and 2.2R target.",
  "Create an RSI(14) pullback trend strategy that buys oversold dips when price is above EMA(50).",
  "Draft a volatility contraction breakout on NQ using 10-bar range compression and 1.8R profit target.",
];

export default function OllamaDrawer({
  open,
  onClose,
  ollamaConnected,
  defaultModel,
  onRegistered,
}: OllamaDrawerProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [prompt, setPrompt] = useState(EXAMPLE_PROMPTS[0] ?? "");
  const [model, setModel] = useState(defaultModel || "qwen2.5-coder:7b");
  const [drafting, setDrafting] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [result, setResult] = useState<DraftStrategyResponse | null>(null);
  const [registerMsg, setRegisterMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setDrafting(true);
    setErrorMsg(null);
    setRegisterMsg(null);
    try {
      const res = await draftStrategyApi(prompt.trim(), model.trim() || undefined);
      setResult(res);
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to draft strategy.");
    } finally {
      setDrafting(false);
    }
  };

  const handleRegister = async () => {
    if (!result?.spec || !result.python_code || !result.ready_to_register) return;
    setRegistering(true);
    setErrorMsg(null);
    try {
      const reg = await registerStrategyApi(result.spec, result.python_code);
      setRegisterMsg(`Registered "${reg.name}" and added to strategy selector.`);
      onRegistered(reg.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setRegistering(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
          />

          <motion.aside
            initial={reducedMotion ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reducedMotion ? undefined : { x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="fixed top-0 right-0 z-50 flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-[#0D0D11] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/12 text-indigo-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Draft Strategy (Local Ollama)
                  </h2>
                  <p className="font-mono text-[11px] text-zinc-400">
                    {ollamaConnected
                      ? `Connected • Model: ${defaultModel}`
                      : "Ollama Offline • Rest of workbench works normally"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Ollama drawer"
                className="rounded-lg border border-white/8 p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {!ollamaConnected && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <div className="font-semibold">Local Ollama is currently unreachable</div>
                    <p className="mt-1 text-amber-200/80">
                      Start Ollama locally (<code className="font-mono">ollama serve</code>) and
                      pull <code className="font-mono">{defaultModel}</code> to generate new
                      strategies. Backtesting and walk-forward runs continue offline without Ollama.
                    </p>
                  </div>
                </div>
              )}

              <form onSubmit={handleDraft} className="space-y-4">
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] text-zinc-400 uppercase">
                    Ollama Model
                  </label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="qwen2.5-coder:7b"
                    className="w-full rounded-lg border border-white/10 bg-[#14141A] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-indigo-400/60"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[11px] text-zinc-400 uppercase">
                    Strategy Prompt
                  </label>
                  <textarea
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe entry signals, stop-loss rule, take-profit ratio, and session constraints..."
                    className="w-full rounded-xl border border-white/10 bg-[#14141A] p-3 text-sm text-zinc-100 outline-none focus:border-indigo-400/60"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {EXAMPLE_PROMPTS.map((ex, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPrompt(ex)}
                        className="rounded-md border border-white/8 bg-white/[0.02] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-indigo-400/40 hover:text-zinc-200"
                      >
                        Preset {i + 1}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={drafting || !prompt.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {drafting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Drafting, Validating AST &amp; Running Smoke Test…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Generate &amp; Verify Strategy</span>
                    </>
                  )}
                </button>
              </form>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                  <div className="flex items-center gap-2 font-semibold text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>Validation / Ollama Error</span>
                  </div>
                  <p className="mt-1 font-mono whitespace-pre-wrap">{errorMsg}</p>
                </div>
              )}

              {registerMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>{registerMsg}</span>
                </div>
              )}

              {result && (
                <div className="space-y-4">
                  {/* Verification Badges */}
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        result.ast_validation?.valid
                          ? "border-emerald-500/30 bg-emerald-500/8 text-emerald-200"
                          : "border-rose-500/30 bg-rose-500/8 text-rose-200"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          AST Allowlist: {result.ast_validation?.valid ? "PASSED" : "BLOCKED"}
                        </span>
                      </div>
                      {result.ast_validation?.errors.length ? (
                        <ul className="mt-1.5 list-disc pl-4 font-mono text-[11px]">
                          {result.ast_validation.errors.map((e, idx) => (
                            <li key={idx}>{e}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="mt-1 font-mono text-[11px] opacity-80">
                          Imports: {result.ast_validation?.imported_modules.join(", ") || "none"}
                        </div>
                      )}
                    </div>

                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        result.smoke_test?.passed
                          ? "border-emerald-500/30 bg-emerald-500/8 text-emerald-200"
                          : "border-zinc-700 bg-white/[0.02] text-zinc-400"
                      }`}
                    >
                      <div className="font-semibold">
                        Pytest Smoke Check:{" "}
                        {result.smoke_test
                          ? result.smoke_test.passed
                            ? "PASSED"
                            : "FAILED"
                          : "SKIPPED"}
                      </div>
                      <div className="mt-1 font-mono text-[11px] opacity-80">
                        {result.smoke_test?.stdout || result.smoke_test?.stderr || "Isolated subprocess"}
                      </div>
                    </div>
                  </div>

                  {/* Spec Preview */}
                  {result.spec && (
                    <div className="rounded-xl border border-white/8 bg-[#13131A] p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-mono text-sm font-semibold text-white">
                          {result.spec.name}
                        </h3>
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
                          Schema Validated
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">{result.spec.description}</p>
                      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                        <div>
                          <div className="font-mono text-[10px] text-zinc-500 uppercase">
                            Entry Rules
                          </div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-300">
                            {result.spec.entry_rules.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <div className="font-mono text-[10px] text-zinc-500 uppercase">
                            Exit Rules
                          </div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-300">
                            {result.spec.exit_rules.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Code Preview for Human Inspection */}
                  {result.python_code && (
                    <div className="rounded-xl border border-white/8 bg-[#09090B]">
                      <div className="flex items-center justify-between border-b border-white/8 px-3.5 py-2 text-xs font-mono text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <Code2 className="h-3.5 w-3.5 text-indigo-400" />
                          <span>Inspect Code Before Registration</span>
                        </span>
                      </div>
                      <pre className="max-h-72 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                        {result.python_code}
                      </pre>
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-zinc-500">
                    {result.sandbox_notice}
                  </p>

                  {result.ready_to_register && (
                    <button
                      type="button"
                      onClick={handleRegister}
                      disabled={registering}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {registering ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>Approve &amp; Register Strategy</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
