import type { UTCTimestamp } from "lightweight-charts";
import type { BarPoint } from "./types";

export interface LinePoint {
  time: UTCTimestamp;
  value: number;
}

export function computeSMAValues(values: number[], period: number): Array<number | null> {
  const len = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i] ?? 0;
    if (i >= len) {
      sum -= values[i - len] ?? 0;
    }
    if (i >= len - 1) {
      out[i] = sum / len;
    }
  }
  return out;
}

export function computeEMAValues(values: number[], period: number): Array<number | null> {
  const len = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < len) return out;

  const k = 2 / (len + 1);
  let seedSum = 0;
  for (let i = 0; i < len; i++) {
    seedSum += values[i] ?? 0;
  }
  let ema = seedSum / len;
  out[len - 1] = ema;

  for (let i = len; i < values.length; i++) {
    ema = (values[i] ?? ema) * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function computeEMA(bars: BarPoint[], period: number): LinePoint[] {
  const closes = bars.map((b) => b.close);
  const vals = computeEMAValues(closes, period);
  const pts: LinePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = vals[i];
    const b = bars[i];
    if (v !== null && v !== undefined && Number.isFinite(v) && b) {
      pts.push({ time: b.time as UTCTimestamp, value: v });
    }
  }
  return pts;
}

export function computeSMA(bars: BarPoint[], period: number): LinePoint[] {
  const closes = bars.map((b) => b.close);
  const vals = computeSMAValues(closes, period);
  const pts: LinePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = vals[i];
    const b = bars[i];
    if (v !== null && v !== undefined && Number.isFinite(v) && b) {
      pts.push({ time: b.time as UTCTimestamp, value: v });
    }
  }
  return pts;
}

/**
 * Session-anchored UTC daily VWAP.
 * Resets cumulative PV / V at 00:00 UTC each day (falls back to volume=1 if bar volume is 0).
 */
export function computeVWAPValues(bars: BarPoint[]): Array<number | null> {
  const out: Array<number | null> = new Array(bars.length).fill(null);
  let curDay = -1;
  let cumPV = 0;
  let cumVol = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b) continue;
    const dayKey = Math.floor(b.time / 86400);
    if (dayKey !== curDay) {
      curDay = dayKey;
      cumPV = 0;
      cumVol = 0;
    }
    const typical = (b.high + b.low + b.close) / 3;
    const vol = b.volume > 0 ? b.volume : 1;
    cumPV += typical * vol;
    cumVol += vol;
    out[i] = cumVol > 0 ? cumPV / cumVol : typical;
  }
  return out;
}

export function computeVWAP(bars: BarPoint[]): LinePoint[] {
  const vals = computeVWAPValues(bars);
  const pts: LinePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = vals[i];
    const b = bars[i];
    if (v !== null && v !== undefined && Number.isFinite(v) && b) {
      pts.push({ time: b.time as UTCTimestamp, value: v });
    }
  }
  return pts;
}

export function computeBollingerBands(
  bars: BarPoint[],
  period = 20,
  mult = 2.0
): { upper: LinePoint[]; basis: LinePoint[]; lower: LinePoint[] } {
  const len = Math.max(2, Math.floor(period));
  const upper: LinePoint[] = [];
  const basis: LinePoint[] = [];
  const lower: LinePoint[] = [];

  for (let i = len - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - len + 1; j <= i; j++) {
      sum += bars[j]?.close ?? 0;
    }
    const mean = sum / len;
    let sqSum = 0;
    for (let j = i - len + 1; j <= i; j++) {
      const diff = (bars[j]?.close ?? mean) - mean;
      sqSum += diff * diff;
    }
    const std = Math.sqrt(sqSum / len);
    const t = bars[i]!.time as UTCTimestamp;
    basis.push({ time: t, value: mean });
    upper.push({ time: t, value: mean + mult * std });
    lower.push({ time: t, value: mean - mult * std });
  }
  return { upper, basis, lower };
}

export function computeRSIValues(values: number[], period = 14): Array<number | null> {
  const len = Math.max(2, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= len) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= len; i++) {
    const delta = (values[i] ?? 0) - (values[i - 1] ?? 0);
    if (delta >= 0) avgGain += delta;
    else avgLoss -= delta;
  }
  avgGain /= len;
  avgLoss /= len;
  out[len] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = len + 1; i < values.length; i++) {
    const delta = (values[i] ?? 0) - (values[i - 1] ?? 0);
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (len - 1) + gain) / len;
    avgLoss = (avgLoss * (len - 1) + loss) / len;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function computeATRValues(bars: BarPoint[], period = 14): Array<number | null> {
  const len = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(bars.length).fill(null);
  if (bars.length < len) return out;

  const tr: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    if (i === 0) {
      tr.push(b.high - b.low);
    } else {
      const prevClose = bars[i - 1]!.close;
      tr.push(
        Math.max(
          b.high - b.low,
          Math.abs(b.high - prevClose),
          Math.abs(b.low - prevClose)
        )
      );
    }
  }

  let atr = tr.slice(0, len).reduce((a, b) => a + b, 0) / len;
  out[len - 1] = atr;
  for (let i = len; i < bars.length; i++) {
    atr = (atr * (len - 1) + tr[i]!) / len;
    out[i] = atr;
  }
  return out;
}

export function computeHighestValues(values: number[], period: number): Array<number | null> {
  const len = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = len - 1; i < values.length; i++) {
    let hi = -Infinity;
    for (let j = i - len + 1; j <= i; j++) {
      const v = values[j] ?? -Infinity;
      if (v > hi) hi = v;
    }
    out[i] = hi;
  }
  return out;
}

export function computeLowestValues(values: number[], period: number): Array<number | null> {
  const len = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = len - 1; i < values.length; i++) {
    let lo = Infinity;
    for (let j = i - len + 1; j <= i; j++) {
      const v = values[j] ?? Infinity;
      if (v < lo) lo = v;
    }
    out[i] = lo;
  }
  return out;
}

export function computeStdevValues(values: number[], period: number): Array<number | null> {
  const len = Math.max(2, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = len - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = i - len + 1; j <= i; j++) {
      sum += values[j] ?? 0;
    }
    const mean = sum / len;
    let sq = 0;
    for (let j = i - len + 1; j <= i; j++) {
      const d = (values[j] ?? mean) - mean;
      sq += d * d;
    }
    out[i] = Math.sqrt(sq / len);
  }
  return out;
}
