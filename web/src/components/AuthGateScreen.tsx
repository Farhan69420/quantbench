"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import LiquidBackdrop from "./LiquidBackdrop";

interface AuthGateScreenProps {
  initialMode?: "signin" | "signup";
  onSuccess?: () => void;
}

export default function AuthGateScreen({
  initialMode = "signin",
  onSuccess,
}: AuthGateScreenProps) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [fullName, setFullName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "signup") {
        await signUp(email.trim(), password, fullName.trim());
      } else {
        await signIn(email.trim(), password);
      }
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === "signup"
          ? "Could not create your account."
          : "Invalid email or password."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12 text-zinc-100">
      <LiquidBackdrop intensity="dashboard" />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative z-10 w-full max-w-[440px]"
      >
        {/* Top Brand Link */}
        <div className="mb-6 flex flex-col items-center text-center">
          <Link
            href="/"
            className="mb-4 inline-flex items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2 backdrop-blur-xl transition hover:border-violet-300/40"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-sky-500 text-white">
              <Layers className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-white">QuantBench</span>
          </Link>

          <h1 className="bg-gradient-to-b from-white to-zinc-300 bg-clip-text text-2xl font-semibold tracking-tight text-transparent sm:text-3xl">
            {mode === "signin" ? "Sign in to your workbench" : "Create your QuantBench account"}
          </h1>
          <p className="mt-2 max-w-sm text-sm text-zinc-400">
            {mode === "signin"
              ? "Access your saved AI strategies, 2-year CFD replays, Pine scripts, and Prop Firm Lab."
              : "Start backtesting 6 live CFD markets with Bar Replay, Pine Script v5, and BYOK Groq AI."}
          </p>
        </div>

        {/* Aurora Liquid-Glass Card */}
        <div className="aurora-command-shell">
          <div className="aurora-command-inner p-6 sm:p-7">
            {/* Segmented Mode Toggle */}
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-black/45 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  mode === "signin"
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  mode === "signup"
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-100">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Mercer"
                      autoComplete="name"
                      className="w-full rounded-xl border border-white/12 bg-black/55 py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-300/60"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@quantdesk.io"
                    autoComplete="email"
                    className="w-full rounded-xl border border-white/12 bg-black/55 py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-300/60"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    className="w-full rounded-xl border border-white/12 bg-black/55 py-2.5 pr-10 pl-10 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-300/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-500 px-4 py-3 text-sm font-semibold text-white shadow-[0_0_28px_rgba(139,92,246,0.42)] transition hover:brightness-110 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {mode === "signup" ? "Creating account…" : "Signing in…"}
                    </span>
                  </>
                ) : (
                  <>
                    <span>{mode === "signup" ? "Create Account & Launch" : "Sign In to Workbench"}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-center gap-4 border-t border-white/8 pt-4 font-mono text-[10.5px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                <span>Neon Postgres Auth</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-violet-300" />
                <span>BYOK Groq Ready</span>
              </span>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-zinc-500">
          {mode === "signin" ? "New to QuantBench?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setError(null);
            }}
            className="font-medium text-violet-300 underline decoration-violet-400/40 underline-offset-2 hover:text-white"
          >
            {mode === "signin" ? "Create a free account" : "Sign in instead"}
          </button>
        </p>
      </motion.div>
    </div>
  );
}
