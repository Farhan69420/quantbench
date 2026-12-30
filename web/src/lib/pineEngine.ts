import type { UTCTimestamp } from "lightweight-charts";
import {
  computeATRValues,
  computeEMAValues,
  computeHighestValues,
  computeLowestValues,
  computeRSIValues,
  computeSMAValues,
  computeStdevValues,
  computeVWAPValues,
  type LinePoint,
} from "./indicators";
import type { BarPoint, EquityPoint, TradeRow } from "./types";

export interface PinePlotSeries {
  id: string;
  title: string;
  color: string;
  lineWidth: number;
  points: LinePoint[];
}

export interface PineSimulationSummary {
  scriptName: string;
  initialBalanceUsd: number;
  finalEquityUsd: number;
  totalReturnPct: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  tradeCount: number;
  winningTrades: number;
  losingTrades: number;
}

export interface PineExecutionResult {
  ok: boolean;
  error?: string;
  errorLine?: number;
  scriptName: string;
  plots: PinePlotSeries[];
  trades: TradeRow[];
  equityCurve: EquityPoint[];
  summary: PineSimulationSummary;
  warnings: string[];
}

export interface PineTemplate {
  id: string;
  label: string;
  badge: string;
  code: string;
}

export const PINE_TEMPLATES: PineTemplate[] = [
  {
    id: "ema_cross",
    label: "EMA 9/21 Crossover",
    badge: "Trend",
    code: `//@version=5
strategy("EMA 9/21 ATR Crossover", overlay=true)

fastLen = input.int(9, "Fast EMA")
slowLen = input.int(21, "Slow EMA")
atrLen  = input.int(14, "ATR Period")
slMult  = input.float(1.5, "Stop Loss (ATR)")
tpMult  = input.float(3.0, "Take Profit (ATR)")

fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)
atrVal  = ta.atr(atrLen)

plot(fastEma, title="Fast EMA", color=color.aqua, linewidth=2)
plot(slowEma, title="Slow EMA", color=color.orange, linewidth=2)

longCond  = ta.crossover(fastEma, slowEma)
shortCond = ta.crossunder(fastEma, slowEma)

if longCond
    strategy.entry("Long", strategy.long)
    strategy.exit("Long Exit", from_entry="Long", stop=close - atrVal * slMult, limit=close + atrVal * tpMult)

if shortCond
    strategy.entry("Short", strategy.short)
    strategy.exit("Short Exit", from_entry="Short", stop=close + atrVal * slMult, limit=close - atrVal * tpMult)
`,
  },
  {
    id: "vwap_pullback",
    label: "VWAP + EMA 50 Pullback",
    badge: "Intraday",
    code: `//@version=5
strategy("VWAP + EMA 50 Pullback", overlay=true)

trendLen = input.int(50, "Trend EMA")
atrLen   = input.int(14, "ATR Period")
slMult   = input.float(1.4, "SL ATR Mult")
tpMult   = input.float(2.8, "TP ATR Mult")

vwapLine = ta.vwap
trendEma = ta.ema(close, trendLen)
atrVal   = ta.atr(atrLen)

plot(vwapLine, title="Session VWAP", color=color.fuchsia, linewidth=2)
plot(trendEma, title="EMA 50", color=color.yellow, linewidth=2)

longCond  = close > trendEma and ta.crossover(close, vwapLine)
shortCond = close < trendEma and ta.crossunder(close, vwapLine)

if longCond
    strategy.entry("VWAP Long", strategy.long)
    strategy.exit("TP/SL L", from_entry="VWAP Long", stop=close - atrVal * slMult, limit=close + atrVal * tpMult)

if shortCond
    strategy.entry("VWAP Short", strategy.short)
    strategy.exit("TP/SL S", from_entry="VWAP Short", stop=close + atrVal * slMult, limit=close - atrVal * tpMult)
`,
  },
  {
    id: "donchian_breakout",
    label: "Donchian 20 Breakout",
    badge: "Breakout",
    code: `//@version=5
strategy("Donchian 20 Breakout", overlay=true)

lookback = input.int(20, "Channel Length")
atrLen   = input.int(14, "ATR Period")

upperCh = ta.highest(high, lookback)
lowerCh = ta.lowest(low, lookback)
midCh   = (upperCh + lowerCh) / 2
atrVal  = ta.atr(atrLen)

plot(upperCh, title="Upper Channel", color=color.lime, linewidth=1)
plot(midCh, title="Mid Channel", color=color.purple, linewidth=1)
plot(lowerCh, title="Lower Channel", color=color.red, linewidth=1)

longCond  = close > upperCh[1]
shortCond = close < lowerCh[1]

if longCond
    strategy.entry("Breakout Long", strategy.long)
    strategy.exit("Exit L", from_entry="Breakout Long", stop=close - atrVal * 1.8, limit=close + atrVal * 3.6)

if shortCond
    strategy.entry("Breakout Short", strategy.short)
    strategy.exit("Exit S", from_entry="Breakout Short", stop=close + atrVal * 1.8, limit=close - atrVal * 3.6)
`,
  },
  {
    id: "rsi_bb_reversion",
    label: "RSI + Bollinger Reversal",
    badge: "Mean Rev",
    code: `//@version=5
strategy("RSI + Bollinger Reversal", overlay=true)

bbLen  = input.int(20, "BB Period")
bbMult = input.float(2.0, "BB StdDev")
rsiLen = input.int(14, "RSI Period")

basis  = ta.sma(close, bbLen)
dev    = ta.stdev(close, bbLen) * bbMult
upper  = basis + dev
lower  = basis - dev
rsiVal = ta.rsi(close, rsiLen)
atrVal = ta.atr(14)

plot(upper, title="BB Upper", color=color.teal, linewidth=1)
plot(basis, title="BB Basis", color=color.silver, linewidth=1)
plot(lower, title="BB Lower", color=color.teal, linewidth=1)

longCond  = close < lower and rsiVal < 32
shortCond = close > upper and rsiVal > 68

if longCond
    strategy.entry("Rev Long", strategy.long)
    strategy.exit("Exit L", from_entry="Rev Long", stop=close - atrVal * 1.5, limit=basis)

if shortCond
    strategy.entry("Rev Short", strategy.short)
    strategy.exit("Exit S", from_entry="Rev Short", stop=close + atrVal * 1.5, limit=basis)
`,
  },
];

const PINE_COLORS: Record<string, string> = {
  "color.aqua": "#38BDF8",
  "color.blue": "#60A5FA",
  "color.fuchsia": "#F472B6",
  "color.purple": "#A78BFA",
  "color.orange": "#FB923C",
  "color.yellow": "#FACC15",
  "color.lime": "#34D399",
  "color.green": "#10B981",
  "color.red": "#FB7185",
  "color.teal": "#2DD4BF",
  "color.white": "#F4F4F5",
  "color.silver": "#A1A1AA",
  "color.gray": "#71717A",
};

const DEFAULT_PLOT_PALETTE = ["#38BDF8", "#FB923C", "#F472B6", "#34D399", "#A78BFA", "#FACC15"];

type SeriesVal = Array<number | null>;

function splitTopLevelArgs(argStr: string): string[] {
  const out: string[] = [];
  let cur = "";
  let depth = 0;
  let inQuote: string | null = null;
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i]!;
    if (inQuote) {
      cur += ch;
      if (ch === inQuote && argStr[i - 1] !== "\\") inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      cur += ch;
      continue;
    }
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseCallArgs(rawArgs: string): { positional: string[]; named: Record<string, string> } {
  const parts = splitTopLevelArgs(rawArgs);
  const positional: string[] = [];
  const named: Record<string, string> = {};
  for (const part of parts) {
    // Match top-level key=value (ignoring ==, !=, <=, >=)
    let eqIdx = -1;
    let depth = 0;
    let inQuote: string | null = null;
    for (let i = 0; i < part.length; i++) {
      const ch = part[i]!;
      if (inQuote) {
        if (ch === inQuote && part[i - 1] !== "\\") inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        continue;
      }
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      else if (
        depth === 0 &&
        ch === "=" &&
        part[i + 1] !== "=" &&
        part[i - 1] !== "=" &&
        part[i - 1] !== "!" &&
        part[i - 1] !== "<" &&
        part[i - 1] !== ">"
      ) {
        eqIdx = i;
        break;
      }
    }
    if (eqIdx > 0) {
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      named[key] = val;
    } else {
      positional.push(part);
    }
  }
  return { positional, named };
}

function stripQuotes(s: string | undefined): string {
  if (!s) return "";
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function resolveColor(raw: string | undefined, fallbackIdx: number): string {
  if (!raw) return DEFAULT_PLOT_PALETTE[fallbackIdx % DEFAULT_PLOT_PALETTE.length]!;
  const trimmed = raw.trim();
  if (PINE_COLORS[trimmed]) return PINE_COLORS[trimmed]!;
  const stripped = stripQuotes(trimmed);
  if (/^#[0-9a-fA-F]{3,8}$/.test(stripped)) return stripped;
  const newColor = trimmed.match(/color\.new\(\s*([a-zA-Z0-9_.#"' ]+?)\s*,/);
  if (newColor && newColor[1]) {
    const inner = newColor[1].trim();
    if (PINE_COLORS[inner]) return PINE_COLORS[inner]!;
  }
  return DEFAULT_PLOT_PALETTE[fallbackIdx % DEFAULT_PLOT_PALETTE.length]!;
}

// Safe recursive-descent expression evaluator producing a SeriesVal of length N
function evalExprToSeries(
  expr: string,
  env: Map<string, SeriesVal>,
  bars: BarPoint[]
): SeriesVal {
  const n = bars.length;
  const s = expr.trim();

  // Strip outer balanced parentheses
  if (s.startsWith("(") && s.endsWith(")")) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === "(") depth++;
      else if (s[i] === ")") depth--;
      if (depth === 0) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) {
      return evalExprToSeries(s.slice(1, -1), env, bars);
    }
  }

  // Helper to scan top-level operators right-to-left (for left-associativity)
  const findTopLevelOp = (ops: string[], wordBoundary = false): { idx: number; op: string } | null => {
    let depth = 0;
    let inQuote: string | null = null;
    for (let i = s.length - 1; i >= 0; i--) {
      const ch = s[i]!;
      if (inQuote) {
        if (ch === inQuote && s[i - 1] !== "\\") inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        continue;
      }
      if (ch === ")" || ch === "]") depth++;
      else if (ch === "(" || ch === "[") depth--;
      if (depth !== 0) continue;

      for (const op of ops) {
        const start = i - op.length + 1;
        if (start < 0) continue;
        if (s.slice(start, i + 1) === op) {
          if (wordBoundary) {
            const before = start > 0 ? s[start - 1]! : " ";
            const after = i + 1 < s.length ? s[i + 1]! : " ";
            if (/[a-zA-Z0-9_.]/.test(before) || /[a-zA-Z0-9_.]/.test(after)) continue;
          }
          // Avoid matching unary +/- or <= >= == !=
          if (op === "+" || op === "-") {
            const prevNonSpace = s.slice(0, start).trimEnd().slice(-1);
            if (!prevNonSpace || "([,+-*/<>=!&|?:".includes(prevNonSpace)) continue;
          }
          if (op === "<" || op === ">") {
            if (s[i + 1] === "=" || s[start - 1] === "=" || s[start - 1] === "!") continue;
          }
          return { idx: start, op };
        }
      }
    }
    return null;
  };

  // Ternary: cond ? a : b
  let qIdx = -1;
  let cIdx = -1;
  {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(" || s[i] === "[") depth++;
      else if (s[i] === ")" || s[i] === "]") depth--;
      else if (depth === 0 && s[i] === "?" && qIdx === -1) qIdx = i;
      else if (depth === 0 && s[i] === ":" && qIdx !== -1) {
        cIdx = i;
        break;
      }
    }
  }
  if (qIdx > 0 && cIdx > qIdx) {
    const cond = evalExprToSeries(s.slice(0, qIdx), env, bars);
    const a = evalExprToSeries(s.slice(qIdx + 1, cIdx), env, bars);
    const b = evalExprToSeries(s.slice(cIdx + 1), env, bars);
    return cond.map((v, i) => (v ? (a[i] ?? null) : (b[i] ?? null)));
  }

  // Logical OR
  const orHit = findTopLevelOp(["or"], true);
  if (orHit) {
    const left = evalExprToSeries(s.slice(0, orHit.idx), env, bars);
    const right = evalExprToSeries(s.slice(orHit.idx + orHit.op.length), env, bars);
    return left.map((v, i) => (Boolean(v) || Boolean(right[i]) ? 1 : 0));
  }

  // Logical AND
  const andHit = findTopLevelOp(["and"], true);
  if (andHit) {
    const left = evalExprToSeries(s.slice(0, andHit.idx), env, bars);
    const right = evalExprToSeries(s.slice(andHit.idx + andHit.op.length), env, bars);
    return left.map((v, i) => (Boolean(v) && Boolean(right[i]) ? 1 : 0));
  }

  // Unary NOT
  if (/^not\s+/.test(s)) {
    const inner = evalExprToSeries(s.replace(/^not\s+/, ""), env, bars);
    return inner.map((v) => (v ? 0 : 1));
  }

  // Comparisons
  const cmpHit = findTopLevelOp(["==", "!=", ">=", "<=", ">", "<"]);
  if (cmpHit) {
    const left = evalExprToSeries(s.slice(0, cmpHit.idx), env, bars);
    const right = evalExprToSeries(s.slice(cmpHit.idx + cmpHit.op.length), env, bars);
    return left.map((lv, i) => {
      const rv = right[i];
      if (lv === null || lv === undefined || rv === null || rv === undefined) return 0;
      switch (cmpHit.op) {
        case "==":
          return lv === rv ? 1 : 0;
        case "!=":
          return lv !== rv ? 1 : 0;
        case ">=":
          return lv >= rv ? 1 : 0;
        case "<=":
          return lv <= rv ? 1 : 0;
        case ">":
          return lv > rv ? 1 : 0;
        case "<":
          return lv < rv ? 1 : 0;
        default:
          return 0;
      }
    });
  }

  // Add / Sub
  const addHit = findTopLevelOp(["+", "-"]);
  if (addHit) {
    const left = evalExprToSeries(s.slice(0, addHit.idx), env, bars);
    const right = evalExprToSeries(s.slice(addHit.idx + 1), env, bars);
    return left.map((lv, i) => {
      const rv = right[i];
      if (lv === null || lv === undefined || rv === null || rv === undefined) return null;
      return addHit.op === "+" ? lv + rv : lv - rv;
    });
  }

  // Mul / Div
  const mulHit = findTopLevelOp(["*", "/"]);
  if (mulHit) {
    const left = evalExprToSeries(s.slice(0, mulHit.idx), env, bars);
    const right = evalExprToSeries(s.slice(mulHit.idx + 1), env, bars);
    return left.map((lv, i) => {
      const rv = right[i];
      if (lv === null || lv === undefined || rv === null || rv === undefined) return null;
      if (mulHit.op === "*") return lv * rv;
      return rv === 0 ? null : lv / rv;
    });
  }

  // Unary minus
  if (s.startsWith("-")) {
    const inner = evalExprToSeries(s.slice(1), env, bars);
    return inner.map((v) => (v === null ? null : -v));
  }

  // Numeric literal or boolean
  if (/^\d+(\.\d+)?$/.test(s)) {
    const val = Number(s);
    return new Array(n).fill(val);
  }
  if (s === "true") return new Array(n).fill(1);
  if (s === "false") return new Array(n).fill(0);
  if (s === "na") return new Array(n).fill(null);

  // Historical lookback indexing: ident[offset]
  const indexMatch = s.match(/^([a-zA-Z_][a-zA-Z0-9_.]*)\[(\d+)\]$/);
  if (indexMatch && indexMatch[1] && indexMatch[2]) {
    const base = evalExprToSeries(indexMatch[1], env, bars);
    const offset = Math.max(0, Number(indexMatch[2]));
    return base.map((_, i) => (i - offset >= 0 ? (base[i - offset] ?? null) : null));
  }

  // Function calls: ta.*, input.*, math.*, nz(...)
  const callMatch = s.match(/^([a-zA-Z_][a-zA-Z0-9_.]*)\(([\s\S]*)\)$/);
  if (callMatch && callMatch[1] !== undefined) {
    const fnName = callMatch[1];
    const { positional, named } = parseCallArgs(callMatch[2] ?? "");

    if (fnName === "input.int" || fnName === "input.float" || fnName === "input") {
      const rawDef = named["defval"] ?? positional[0] ?? "0";
      const num = Number(rawDef);
      return new Array(n).fill(Number.isFinite(num) ? num : 0);
    }

    if (fnName === "ta.ema" || fnName === "ema") {
      const src = evalExprToSeries(positional[0] ?? "close", env, bars).map((v) => v ?? 0);
      const lenSeries = evalExprToSeries(positional[1] ?? "14", env, bars);
      const period = Math.max(1, Math.round(lenSeries[0] ?? 14));
      return computeEMAValues(src, period);
    }

    if (fnName === "ta.sma" || fnName === "sma") {
      const src = evalExprToSeries(positional[0] ?? "close", env, bars).map((v) => v ?? 0);
      const lenSeries = evalExprToSeries(positional[1] ?? "14", env, bars);
      const period = Math.max(1, Math.round(lenSeries[0] ?? 14));
      return computeSMAValues(src, period);
    }

    if (fnName === "ta.rsi" || fnName === "rsi") {
      const src = evalExprToSeries(positional[0] ?? "close", env, bars).map((v) => v ?? 0);
      const lenSeries = evalExprToSeries(positional[1] ?? "14", env, bars);
      const period = Math.max(2, Math.round(lenSeries[0] ?? 14));
      return computeRSIValues(src, period);
    }

    if (fnName === "ta.atr" || fnName === "atr") {
      const lenSeries = evalExprToSeries(positional[0] ?? "14", env, bars);
      const period = Math.max(1, Math.round(lenSeries[0] ?? 14));
      return computeATRValues(bars, period);
    }

    if (fnName === "ta.highest" || fnName === "highest") {
      const srcExpr = positional.length >= 2 ? positional[0]! : "high";
      const lenExpr = positional.length >= 2 ? positional[1]! : (positional[0] ?? "20");
      const src = evalExprToSeries(srcExpr, env, bars).map((v) => v ?? 0);
      const period = Math.max(1, Math.round(evalExprToSeries(lenExpr, env, bars)[0] ?? 20));
      return computeHighestValues(src, period);
    }

    if (fnName === "ta.lowest" || fnName === "lowest") {
      const srcExpr = positional.length >= 2 ? positional[0]! : "low";
      const lenExpr = positional.length >= 2 ? positional[1]! : (positional[0] ?? "20");
      const src = evalExprToSeries(srcExpr, env, bars).map((v) => v ?? 0);
      const period = Math.max(1, Math.round(evalExprToSeries(lenExpr, env, bars)[0] ?? 20));
      return computeLowestValues(src, period);
    }

    if (fnName === "ta.stdev" || fnName === "stdev") {
      const src = evalExprToSeries(positional[0] ?? "close", env, bars).map((v) => v ?? 0);
      const period = Math.max(2, Math.round(evalExprToSeries(positional[1] ?? "20", env, bars)[0] ?? 20));
      return computeStdevValues(src, period);
    }

    if (fnName === "ta.vwap") {
      return computeVWAPValues(bars);
    }

    if (fnName === "ta.crossover" || fnName === "crossover") {
      const a = evalExprToSeries(positional[0] ?? "close", env, bars);
      const b = evalExprToSeries(positional[1] ?? "close", env, bars);
      const out: SeriesVal = new Array(n).fill(0);
      for (let i = 1; i < n; i++) {
        const a0 = a[i - 1];
        const b0 = b[i - 1];
        const a1 = a[i];
        const b1 = b[i];
        if (
          a0 !== null &&
          a0 !== undefined &&
          b0 !== null &&
          b0 !== undefined &&
          a1 !== null &&
          a1 !== undefined &&
          b1 !== null &&
          b1 !== undefined &&
          a0 <= b0 &&
          a1 > b1
        ) {
          out[i] = 1;
        }
      }
      return out;
    }

    if (fnName === "ta.crossunder" || fnName === "crossunder") {
      const a = evalExprToSeries(positional[0] ?? "close", env, bars);
      const b = evalExprToSeries(positional[1] ?? "close", env, bars);
      const out: SeriesVal = new Array(n).fill(0);
      for (let i = 1; i < n; i++) {
        const a0 = a[i - 1];
        const b0 = b[i - 1];
        const a1 = a[i];
        const b1 = b[i];
        if (
          a0 !== null &&
          a0 !== undefined &&
          b0 !== null &&
          b0 !== undefined &&
          a1 !== null &&
          a1 !== undefined &&
          b1 !== null &&
          b1 !== undefined &&
          a0 >= b0 &&
          a1 < b1
        ) {
          out[i] = 1;
        }
      }
      return out;
    }

    if (fnName === "math.abs" || fnName === "abs") {
      return evalExprToSeries(positional[0] ?? "0", env, bars).map((v) =>
        v === null ? null : Math.abs(v)
      );
    }

    if (fnName === "math.max" || fnName === "max") {
      const a = evalExprToSeries(positional[0] ?? "0", env, bars);
      const b = evalExprToSeries(positional[1] ?? "0", env, bars);
      return a.map((av, i) => {
        const bv = b[i];
        if (av === null || av === undefined || bv === null || bv === undefined) return null;
        return Math.max(av, bv);
      });
    }

    if (fnName === "math.min" || fnName === "min") {
      const a = evalExprToSeries(positional[0] ?? "0", env, bars);
      const b = evalExprToSeries(positional[1] ?? "0", env, bars);
      return a.map((av, i) => {
        const bv = b[i];
        if (av === null || av === undefined || bv === null || bv === undefined) return null;
        return Math.min(av, bv);
      });
    }

    if (fnName === "nz") {
      const a = evalExprToSeries(positional[0] ?? "0", env, bars);
      const rep = positional[1] ? evalExprToSeries(positional[1], env, bars) : new Array(n).fill(0);
      return a.map((v, i) => (v === null || v === undefined ? (rep[i] ?? 0) : v));
    }

    throw new Error(`Unsupported Pine function '${fnName}()'`);
  }

  // Built-in series & variables
  if (s === "ta.vwap" || s === "vwap") return computeVWAPValues(bars);
  if (env.has(s)) return env.get(s)!;

  throw new Error(`Unknown identifier or expression: '${s}'`);
}

interface CompiledAction {
  kind: "entry" | "exit" | "close";
  condSeries: SeriesVal;
  id: string;
  side?: "long" | "short";
  fromEntry?: string;
  stopSeries?: SeriesVal;
  limitSeries?: SeriesVal;
}

export function executePineScript(
  code: string,
  bars: BarPoint[],
  options: {
    symbol: string;
    initialBalanceUsd?: number;
    riskPerTradePct?: number;
    spreadBps?: number;
  }
): PineExecutionResult {
  const initialBalance = options.initialBalanceUsd ?? 100000;
  const riskPct = options.riskPerTradePct ?? 1.0;
  const spreadBps = options.spreadBps ?? 1.5;

  const emptySummary: PineSimulationSummary = {
    scriptName: "Pine Script",
    initialBalanceUsd: initialBalance,
    finalEquityUsd: initialBalance,
    totalReturnPct: 0,
    winRatePct: 0,
    profitFactor: 0,
    maxDrawdownPct: 0,
    tradeCount: 0,
    winningTrades: 0,
    losingTrades: 0,
  };

  if (bars.length === 0) {
    return {
      ok: false,
      error: "No bars loaded on the chart yet. Run a backtest or select a symbol first.",
      scriptName: "Pine Script",
      plots: [],
      trades: [],
      equityCurve: [],
      summary: emptySummary,
      warnings: [],
    };
  }

  const n = bars.length;
  const env = new Map<string, SeriesVal>();
  env.set("open", bars.map((b) => b.open));
  env.set("high", bars.map((b) => b.high));
  env.set("low", bars.map((b) => b.low));
  env.set("close", bars.map((b) => b.close));
  env.set("volume", bars.map((b) => b.volume));
  env.set("hl2", bars.map((b) => (b.high + b.low) / 2));
  env.set("hlc3", bars.map((b) => (b.high + b.low + b.close) / 3));
  env.set("ohlc4", bars.map((b) => (b.open + b.high + b.low + b.close) / 4));

  const lines = code.split(/\r?\n/);
  let scriptName = "Custom Pine Strategy";
  const plots: PinePlotSeries[] = [];
  const actions: CompiledAction[] = [];
  const warnings: string[] = [];

  // Track active `if` block indent & condition
  let activeIfIndent: number | null = null;
  let activeIfCond: SeriesVal | null = null;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx] ?? "";
    // Strip // comments outside strings
    const cleanedLine = rawLine.replace(/\/\/.*$/, "");
    if (!cleanedLine.trim()) continue;

    const indentMatch = cleanedLine.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1]!.length : 0;
    const stmt = cleanedLine.trim();

    if (activeIfIndent !== null && indent <= activeIfIndent) {
      activeIfIndent = null;
      activeIfCond = null;
    }

    try {
      // Header declarations: strategy(...) or indicator(...)
      const headerMatch = stmt.match(/^(?:strategy|indicator|study)\(([\s\S]*)\)$/);
      if (headerMatch && headerMatch[1] !== undefined) {
        const { positional, named } = parseCallArgs(headerMatch[1]);
        const title = stripQuotes(named["title"] ?? positional[0]);
        if (title) scriptName = title;
        continue;
      }

      // `if <cond>` block
      const ifMatch = stmt.match(/^if\s+(.+)$/);
      if (ifMatch && ifMatch[1]) {
        activeIfIndent = indent;
        activeIfCond = evalExprToSeries(ifMatch[1], env, bars);
        continue;
      }

      // `plot(...)`
      const plotMatch = stmt.match(/^plot\(([\s\S]*)\)$/);
      if (plotMatch && plotMatch[1] !== undefined) {
        const { positional, named } = parseCallArgs(plotMatch[1]);
        const seriesExpr = named["series"] ?? positional[0];
        if (!seriesExpr) continue;
        const vals = evalExprToSeries(seriesExpr, env, bars);
        const title = stripQuotes(named["title"] ?? positional[1]) || `Plot ${plots.length + 1}`;
        const color = resolveColor(named["color"] ?? positional[2], plots.length);
        const lineWidth = Math.max(1, Math.min(4, Number(named["linewidth"] ?? 2) || 2));
        const points: LinePoint[] = [];
        for (let i = 0; i < n; i++) {
          const v = vals[i];
          if (v !== null && v !== undefined && Number.isFinite(v)) {
            points.push({ time: bars[i]!.time as UTCTimestamp, value: v });
          }
        }
        plots.push({
          id: `pine-plot-${plots.length}`,
          title,
          color,
          lineWidth,
          points,
        });
        continue;
      }

      // `strategy.entry(...)`
      const entryMatch = stmt.match(/^strategy\.entry\(([\s\S]*)\)$/);
      if (entryMatch && entryMatch[1] !== undefined) {
        const { positional, named } = parseCallArgs(entryMatch[1]);
        const id = stripQuotes(named["id"] ?? positional[0]) || "Entry";
        const dirRaw = (named["direction"] ?? positional[1] ?? "strategy.long").trim();
        const side: "long" | "short" = dirRaw.includes("short") ? "short" : "long";
        const whenExpr = named["when"];
        let cond = activeIfCond ?? new Array(n).fill(1);
        if (whenExpr) {
          const w = evalExprToSeries(whenExpr, env, bars);
          cond = cond.map((c, i) => (c && w[i] ? 1 : 0));
        }
        actions.push({ kind: "entry", condSeries: cond, id, side });
        continue;
      }

      // `strategy.exit(...)`
      const exitMatch = stmt.match(/^strategy\.exit\(([\s\S]*)\)$/);
      if (exitMatch && exitMatch[1] !== undefined) {
        const { positional, named } = parseCallArgs(exitMatch[1]);
        const id = stripQuotes(named["id"] ?? positional[0]) || "Exit";
        const fromEntry = stripQuotes(named["from_entry"] ?? positional[1]);
        const stopSeries = named["stop"] ? evalExprToSeries(named["stop"], env, bars) : undefined;
        const limitSeries = named["limit"] ? evalExprToSeries(named["limit"], env, bars) : undefined;
        const cond = activeIfCond ?? new Array(n).fill(1);
        actions.push({
          kind: "exit",
          condSeries: cond,
          id,
          fromEntry: fromEntry || undefined,
          stopSeries,
          limitSeries,
        });
        continue;
      }

      // `strategy.close(...)` / `strategy.close_all(...)`
      const closeMatch = stmt.match(/^strategy\.close(?:_all)?\(([\s\S]*)\)$/);
      if (closeMatch) {
        const { positional, named } = parseCallArgs(closeMatch[1] ?? "");
        const id = stripQuotes(named["id"] ?? positional[0]) || "";
        const cond = activeIfCond ?? new Array(n).fill(1);
        actions.push({ kind: "close", condSeries: cond, id });
        continue;
      }

      // Skip harmless visual helpers not affecting simulation
      if (/^(?:plotshape|plotchar|hline|bgcolor|barcolor|fill|alertcondition)\(/.test(stmt)) {
        continue;
      }

      // Variable assignment: [var ]name = expr  OR  name := expr
      const assignMatch = stmt.match(/^(?:(?:var|float|int|bool)\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*:?=\s*([\s\S]+)$/);
      if (assignMatch && assignMatch[1] && assignMatch[2]) {
        const varName = assignMatch[1];
        const val = evalExprToSeries(assignMatch[2], env, bars);
        env.set(varName, val);
        continue;
      }

      warnings.push(`Line ${lineIdx + 1}: skipped unsupported statement "${stmt.slice(0, 48)}"`);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Pine Script parse error",
        errorLine: lineIdx + 1,
        scriptName,
        plots,
        trades: [],
        equityCurve: [],
        summary: { ...emptySummary, scriptName },
        warnings,
      };
    }
  }

  // Run fast CFD bar-by-bar simulation for strategy actions
  const atrFallback = computeATRValues(bars, 14);
  const trades: TradeRow[] = [];
  const equityCurve: EquityPoint[] = [];

  let balance = initialBalance;
  let peakEquity = initialBalance;
  let maxDdPct = 0;

  interface OpenPos {
    id: string;
    side: "long" | "short";
    entryBarIdx: number;
    entryTimeUnix: number;
    entryTimeUtc: string;
    entryMid: number;
    entryFill: number;
    stopLoss: number;
    takeProfit: number | null;
    usdPerPoint: number;
    lots: number;
    spreadCostUsd: number;
  }

  let pos: OpenPos | null = null;
  let tradeSeq = 0;

  const closePosition = (
    p: OpenPos,
    exitBar: BarPoint,
    exitMid: number,
    exitReason: string
  ) => {
    const halfSpread = exitMid * (spreadBps / 10000) * 0.5;
    const exitFill = p.side === "long" ? exitMid - halfSpread : exitMid + halfSpread;
    const dir = p.side === "long" ? 1 : -1;
    const grossUsd = dir * (exitMid - p.entryMid) * p.usdPerPoint;
    const exitSpreadUsd = halfSpread * p.usdPerPoint;
    const totalSpread = p.spreadCostUsd + exitSpreadUsd;
    const netUsd = grossUsd - totalSpread;
    const prevBal = balance;
    balance += netUsd;
    tradeSeq++;

    trades.push({
      trade_id: `PINE-${String(tradeSeq).padStart(4, "0")}`,
      symbol: options.symbol,
      side: p.side,
      lots: Number(p.lots.toFixed(2)),
      entry_time_utc: p.entryTimeUtc,
      exit_time_utc: exitBar.timestamp_utc,
      entry_unix: p.entryTimeUnix,
      exit_unix: exitBar.time,
      entry_mid: Number(p.entryMid.toFixed(5)),
      exit_mid: Number(exitMid.toFixed(5)),
      entry_price: Number(p.entryFill.toFixed(5)),
      exit_price: Number(exitFill.toFixed(5)),
      stop_loss: Number(p.stopLoss.toFixed(5)),
      take_profit: p.takeProfit !== null ? Number(p.takeProfit.toFixed(5)) : null,
      fx_rate_at_exit: 1.0,
      gross_pnl_quote: Number(grossUsd.toFixed(2)),
      gross_pnl_usd: Number(grossUsd.toFixed(2)),
      spread_cost_usd: Number(totalSpread.toFixed(2)),
      slippage_cost_usd: 0,
      commission_usd: 0,
      swap_usd: 0,
      net_pnl_usd: Number(netUsd.toFixed(2)),
      return_pct: prevBal > 0 ? Number(((netUsd / prevBal) * 100).toFixed(3)) : 0,
      exit_reason: exitReason,
      reason: p.id,
    });
  };

  for (let i = 0; i < n; i++) {
    const bar = bars[i]!;

    // 1. Check intrabar SL / TP on existing open position
    if (pos) {
      if (pos.side === "long") {
        if (bar.low <= pos.stopLoss) {
          closePosition(pos, bar, pos.stopLoss, "stop_loss");
          pos = null;
        } else if (pos.takeProfit !== null && bar.high >= pos.takeProfit) {
          closePosition(pos, bar, pos.takeProfit, "take_profit");
          pos = null;
        }
      } else {
        if (bar.high >= pos.stopLoss) {
          closePosition(pos, bar, pos.stopLoss, "stop_loss");
          pos = null;
        } else if (pos.takeProfit !== null && bar.low <= pos.takeProfit) {
          closePosition(pos, bar, pos.takeProfit, "take_profit");
          pos = null;
        }
      }
    }

    // 2. Process Pine strategy actions triggered on this bar
    for (const act of actions) {
      if (!act.condSeries[i]) continue;

      if (act.kind === "close" && pos) {
        if (!act.id || act.id === pos.id) {
          closePosition(pos, bar, bar.close, "signal_close");
          pos = null;
        }
      } else if (act.kind === "entry" && act.side) {
        // Flip if opposite direction
        if (pos && pos.side !== act.side) {
          closePosition(pos, bar, bar.close, "signal_flip");
          pos = null;
        }
        if (!pos) {
          const atr: number = atrFallback[i] ?? bar.close * 0.005;
          const defaultSlDist: number = Math.max(atr * 1.5, bar.close * 0.002);
          const stopLoss: number =
            act.side === "long" ? bar.close - defaultSlDist : bar.close + defaultSlDist;
          const takeProfit: number =
            act.side === "long" ? bar.close + defaultSlDist * 2 : bar.close - defaultSlDist * 2;
          const riskUsd: number = Math.max(50, balance * (riskPct / 100));
          const usdPerPoint: number = defaultSlDist > 0 ? riskUsd / defaultSlDist : 1;
          const halfSpread: number = bar.close * (spreadBps / 10000) * 0.5;
          const entryFill: number =
            act.side === "long" ? bar.close + halfSpread : bar.close - halfSpread;

          pos = {
            id: act.id,
            side: act.side,
            entryBarIdx: i,
            entryTimeUnix: bar.time,
            entryTimeUtc: bar.timestamp_utc,
            entryMid: bar.close,
            entryFill,
            stopLoss,
            takeProfit,
            usdPerPoint,
            lots: Math.max(0.01, Math.min(20, usdPerPoint / Math.max(1, bar.close * 0.01))),
            spreadCostUsd: halfSpread * usdPerPoint,
          };
        }
      } else if (act.kind === "exit" && pos) {
        if (!act.fromEntry || act.fromEntry === pos.id) {
          const nextStop = act.stopSeries?.[i];
          const nextLimit = act.limitSeries?.[i];
          if (nextStop !== null && nextStop !== undefined && Number.isFinite(nextStop)) {
            pos.stopLoss = nextStop;
            const slDist = Math.abs(pos.entryMid - nextStop);
            if (slDist > 0) {
              const riskUsd = Math.max(50, balance * (riskPct / 100));
              pos.usdPerPoint = riskUsd / slDist;
            }
          }
          if (nextLimit !== null && nextLimit !== undefined && Number.isFinite(nextLimit)) {
            pos.takeProfit = nextLimit;
          }
        }
      }
    }

    // 3. Mark-to-market equity point
    let floating = 0;
    if (pos) {
      const dir = pos.side === "long" ? 1 : -1;
      floating = dir * (bar.close - pos.entryMid) * pos.usdPerPoint;
    }
    const equity = balance + floating;
    if (equity > peakEquity) peakEquity = equity;
    const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (ddPct > maxDdPct) maxDdPct = ddPct;

    equityCurve.push({
      time: bar.time,
      timestamp_utc: bar.timestamp_utc,
      equity: Number(equity.toFixed(2)),
      balance: Number(balance.toFixed(2)),
      drawdown_pct: Number(ddPct.toFixed(3)),
    });
  }

  // Close open position at final bar for clean accounting
  if (pos && bars.length > 0) {
    closePosition(pos, bars[bars.length - 1]!, bars[bars.length - 1]!.close, "end_of_data");
    pos = null;
  }

  const winning = trades.filter((t) => t.net_pnl_usd > 0);
  const losing = trades.filter((t) => t.net_pnl_usd <= 0);
  const grossWin = winning.reduce((s, t) => s + t.net_pnl_usd, 0);
  const grossLoss = Math.abs(losing.reduce((s, t) => s + t.net_pnl_usd, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 9.99 : 0;
  const totalReturnPct = initialBalance > 0 ? ((balance - initialBalance) / initialBalance) * 100 : 0;

  return {
    ok: true,
    scriptName,
    plots,
    trades,
    equityCurve,
    summary: {
      scriptName,
      initialBalanceUsd: initialBalance,
      finalEquityUsd: Number(balance.toFixed(2)),
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      winRatePct: trades.length > 0 ? Number(((winning.length / trades.length) * 100).toFixed(1)) : 0,
      profitFactor: Number(profitFactor.toFixed(2)),
      maxDrawdownPct: Number(maxDdPct.toFixed(2)),
      tradeCount: trades.length,
      winningTrades: winning.length,
      losingTrades: losing.length,
    },
    warnings,
  };
}
