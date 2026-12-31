import type {
  BarPoint,
  EquityPoint,
  HealthResponse,
  PropFirmConfig,
  PropFirmEvaluationResult,
  RunDetail,
  RunListItem,
  TradeRow,
  WorkbenchConfig,
} from "./types";

export interface SampleReplayTrade {
  id: string;
  side: "long" | "short";
  entryBar: number;
  exitBar: number;
  rMultiple: number;
  exitReason: "take_profit" | "stop_loss" | "signal_exit";
}

export interface ExampleChallengeRules {
  accountSizeUsd: number;
  profitTargetPct: number;
  maxDrawdownPct: number;
}

export const EXAMPLE_CHALLENGE_RULES: ExampleChallengeRules = {
  accountSizeUsd: 100000,
  profitTargetPct: 8.0,
  maxDrawdownPct: 8.0,
};

/**
 * One deterministic saved synthetic trade list (22 trades across 136 synthetic 15m candles).
 * At 1.0% risk per trade: peak drawdown stays around -4.7% and net return passes +8%.
 * At 1.7%-2.0% risk per trade: the mid-sequence losing streak breaks the -8% drawdown floor.
 */
export const SAMPLE_REPLAY_TRADES: SampleReplayTrade[] = [
  { id: "SIM-01", side: "long", entryBar: 6, exitBar: 11, rMultiple: 1.85, exitReason: "take_profit" },
  { id: "SIM-02", side: "short", entryBar: 13, exitBar: 17, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-03", side: "long", entryBar: 19, exitBar: 24, rMultiple: 2.05, exitReason: "take_profit" },
  { id: "SIM-04", side: "long", entryBar: 26, exitBar: 30, rMultiple: 1.35, exitReason: "signal_exit" },
  { id: "SIM-05", side: "short", entryBar: 32, exitBar: 35, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-06", side: "long", entryBar: 37, exitBar: 42, rMultiple: 1.9, exitReason: "take_profit" },
  // Realistic losing cluster: -4.85R peak-to-trough drawdown
  { id: "SIM-07", side: "long", entryBar: 44, exitBar: 48, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-08", side: "short", entryBar: 50, exitBar: 53, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-09", side: "long", entryBar: 55, exitBar: 58, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-10", side: "short", entryBar: 60, exitBar: 64, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-11", side: "long", entryBar: 66, exitBar: 69, rMultiple: -0.85, exitReason: "signal_exit" },
  // Recovery & trend continuation
  { id: "SIM-12", side: "long", entryBar: 71, exitBar: 77, rMultiple: 2.1, exitReason: "take_profit" },
  { id: "SIM-13", side: "long", entryBar: 79, exitBar: 84, rMultiple: 1.7, exitReason: "take_profit" },
  { id: "SIM-14", side: "short", entryBar: 86, exitBar: 89, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-15", side: "long", entryBar: 91, exitBar: 96, rMultiple: 2.0, exitReason: "take_profit" },
  { id: "SIM-16", side: "short", entryBar: 98, exitBar: 102, rMultiple: 1.4, exitReason: "signal_exit" },
  { id: "SIM-17", side: "long", entryBar: 104, exitBar: 107, rMultiple: -1.0, exitReason: "stop_loss" },
  { id: "SIM-18", side: "long", entryBar: 109, exitBar: 114, rMultiple: 1.95, exitReason: "take_profit" },
  { id: "SIM-19", side: "short", entryBar: 116, exitBar: 119, rMultiple: -0.9, exitReason: "stop_loss" },
  { id: "SIM-20", side: "long", entryBar: 121, exitBar: 125, rMultiple: 1.8, exitReason: "take_profit" },
  { id: "SIM-21", side: "long", entryBar: 127, exitBar: 130, rMultiple: -0.85, exitReason: "stop_loss" },
  { id: "SIM-22", side: "long", entryBar: 131, exitBar: 134, rMultiple: 1.65, exitReason: "take_profit" },
];

export const TOTAL_SAMPLE_BARS = 136;

export interface SyntheticBar {
  index: number;
  time: number;
  timestamp_utc: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  spread_bps: number;
}

function createSyntheticBars(): SyntheticBar[] {
  const bars: SyntheticBar[] = [];
  // Fixed UTC start: 2026-09-14 07:00:00 UTC (synthetic 15m XAUUSD series)
  const startUnix = 1789369200;
  let price = 2612.4;
  let seed = 42077;

  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Map bar index -> trade bias so candle price action matches every entry & exit cleanly
  const barBias = new Float64Array(TOTAL_SAMPLE_BARS);
  for (const t of SAMPLE_REPLAY_TRADES) {
    const span = Math.max(1, t.exitBar - t.entryBar);
    const dir = t.side === "long" ? 1 : -1;
    const outcome = t.rMultiple >= 0 ? 1 : -1;
    const stepDelta = (dir * outcome * (Math.abs(t.rMultiple) * 4.2)) / span;
    for (let b = t.entryBar + 1; b <= t.exitBar && b < TOTAL_SAMPLE_BARS; b++) {
      barBias[b] = stepDelta;
    }
  }

  for (let i = 0; i < TOTAL_SAMPLE_BARS; i++) {
    const time = startUnix + i * 900;
    const iso = new Date(time * 1000).toISOString();
    const noise = (nextRand() - 0.5) * 4.4;
    const open = Number(price.toFixed(2));
    const bias = barBias[i] ?? 0;
    const delta = bias !== 0 ? bias + noise * 0.45 : noise;
    const close = Number(Math.max(2540, Math.min(2720, open + delta)).toFixed(2));
    const wickUp = 0.8 + nextRand() * 3.1;
    const wickDown = 0.8 + nextRand() * 3.1;
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number((Math.min(open, close) - wickDown).toFixed(2));
    const volume = Math.round(920 + nextRand() * 1450);

    bars.push({
      index: i,
      time,
      timestamp_utc: iso,
      open,
      high,
      low,
      close,
      volume,
      spread_bps: 1.8,
    });
    price = close;
  }

  return bars;
}

export const SAMPLE_SYNTHETIC_BARS: SyntheticBar[] = createSyntheticBars();

export interface RiskSimulationResult {
  equityByBar: number[];
  returnPctByBar: number[];
  maxDrawdownPct: number;
  finalReturnPct: number;
  finalEquityUsd: number;
  breachedAtBar: number | null;
  passedAtBar: number | null;
  status: "pass" | "breach" | "below_target";
  completedTradesCount: number;
  winningTradesCount: number;
}

/**
 * Recalculates the entire equity curve, peak drawdown, and Pass / Breach verdict
 * from the single saved synthetic trade list for any risk percentage (0.5% - 2.0%).
 */
export function simulateEquityAtRisk(
  riskPct: number,
  maxBarIndex: number = TOTAL_SAMPLE_BARS - 1,
  rules: ExampleChallengeRules = EXAMPLE_CHALLENGE_RULES
): RiskSimulationResult {
  const startEq = rules.accountSizeUsd;
  const ddFloor = startEq * (1 - rules.maxDrawdownPct / 100);
  const targetEq = startEq * (1 + rules.profitTargetPct / 100);

  const equityByBar: number[] = [];
  const returnPctByBar: number[] = [];

  let equity = startEq;
  let peakEquity = startEq;
  let maxDdPct = 0;
  let breachedAtBar: number | null = null;
  let passedAtBar: number | null = null;
  let completedTradesCount = 0;
  let winningTradesCount = 0;

  const tradesByExitBar = new Map<number, SampleReplayTrade[]>();
  for (const t of SAMPLE_REPLAY_TRADES) {
    const arr = tradesByExitBar.get(t.exitBar) ?? [];
    arr.push(t);
    tradesByExitBar.set(t.exitBar, arr);
  }

  const endIdx = Math.min(maxBarIndex, TOTAL_SAMPLE_BARS - 1);

  for (let b = 0; b <= endIdx; b++) {
    const closedHere = tradesByExitBar.get(b);
    if (closedHere) {
      for (const trade of closedHere) {
        // Deduct realistic CFD spread + slippage friction (~0.04R per round trip)
        const netR = trade.rMultiple - 0.04;
        const riskUsd = startEq * (riskPct / 100);
        const pnlUsd = riskUsd * netR;
        equity += pnlUsd;
        completedTradesCount += 1;
        if (pnlUsd > 0) winningTradesCount += 1;

        if (equity > peakEquity) peakEquity = equity;
        const ddFromPeak = ((peakEquity - equity) / startEq) * 100;
        const ddFromStart = ((startEq - equity) / startEq) * 100;
        const ddEffective = Math.max(ddFromPeak, ddFromStart);
        if (ddEffective > maxDdPct) maxDdPct = ddEffective;

        // Check static -8% floor OR -8% peak-to-trough breach
        if (breachedAtBar === null && (equity <= ddFloor || ddFromPeak >= rules.maxDrawdownPct)) {
          breachedAtBar = b;
        }
        if (passedAtBar === null && breachedAtBar === null && equity >= targetEq) {
          passedAtBar = b;
        }
      }
    }

    equityByBar.push(Number(equity.toFixed(2)));
    returnPctByBar.push(Number((((equity - startEq) / startEq) * 100).toFixed(2)));
  }

  const finalEquityUsd = equityByBar[equityByBar.length - 1] ?? startEq;
  const finalReturnPct = Number((((finalEquityUsd - startEq) / startEq) * 100).toFixed(2));
  const status: RiskSimulationResult["status"] =
    breachedAtBar !== null
      ? "breach"
      : finalReturnPct >= rules.profitTargetPct
      ? "pass"
      : "below_target";

  return {
    equityByBar,
    returnPctByBar,
    maxDrawdownPct: Number(maxDdPct.toFixed(2)),
    finalReturnPct,
    finalEquityUsd,
    breachedAtBar,
    passedAtBar,
    status,
    completedTradesCount,
    winningTradesCount,
  };
}

/**
 * Deterministic Monte Carlo bootstrap paths resampled from SAMPLE_REPLAY_TRADES.
 */
export interface MonteCarloPath {
  points: number[]; // % return from 0
  breached: boolean;
  passed: boolean;
  breachStep: number | null;
}

export function generateMonteCarloPaths(
  pathCount: number = 48,
  riskPct: number = 1.15,
  rules: ExampleChallengeRules = EXAMPLE_CHALLENGE_RULES
): {
  paths: MonteCarloPath[];
  passCount: number;
  breachCount: number;
} {
  let seed = 902107;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const rPool = SAMPLE_REPLAY_TRADES.map((t) => t.rMultiple - 0.04);
  const steps = 26;
  const paths: MonteCarloPath[] = [];
  let passCount = 0;
  let breachCount = 0;

  for (let p = 0; p < pathCount; p++) {
    const pts: number[] = [0];
    let ret = 0;
    let peak = 0;
    let breached = false;
    let passed = false;
    let breachStep: number | null = null;

    for (let s = 1; s <= steps; s++) {
      const pick = rPool[Math.floor(nextRand() * rPool.length)] ?? 0;
      ret += pick * riskPct;
      if (ret > peak) peak = ret;
      const dd = Math.max(peak - ret, -ret);

      if (!breached && !passed && dd >= rules.maxDrawdownPct) {
        breached = true;
        breachStep = s;
      } else if (!breached && !passed && ret >= rules.profitTargetPct) {
        passed = true;
      }
      pts.push(Number(ret.toFixed(2)));
    }

    if (breached) breachCount++;
    else if (passed) passCount++;

    paths.push({ points: pts, breached, passed, breachStep });
  }

  return { paths, passCount, breachCount };
}

/**
 * Self-contained synthetic RunDetail + Config for `/workbench?demo=1`
 * (no API key, no sign-in, and no Massive data displayed publicly).
 */
export const DEMO_RUN_ID = "demo_xauusd_15m_synthetic";

export function buildDemoWorkbenchData(): {
  config: WorkbenchConfig;
  health: HealthResponse;
  runs: RunListItem[];
  runDetail: RunDetail;
} {
  const riskPct = 1.0;
  const sim = simulateEquityAtRisk(riskPct);
  const startEq = EXAMPLE_CHALLENGE_RULES.accountSizeUsd;

  const bars: BarPoint[] = SAMPLE_SYNTHETIC_BARS.map((b) => ({
    time: b.time,
    timestamp_utc: b.timestamp_utc,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
    spread_bps: b.spread_bps,
  }));

  let runningPeak = startEq;
  const equity_curve: EquityPoint[] = SAMPLE_SYNTHETIC_BARS.map((b, idx) => {
    const eq = sim.equityByBar[idx] ?? startEq;
    if (eq > runningPeak) runningPeak = eq;
    const ddPct = runningPeak > 0 ? ((runningPeak - eq) / runningPeak) * 100 : 0;
    return {
      time: b.time,
      timestamp_utc: b.timestamp_utc,
      equity: eq,
      balance: eq,
      drawdown_pct: Number(ddPct.toFixed(2)),
    };
  });

  let grossWins = 0;
  let grossLosses = 0;
  let totalSpreadUsd = 0;
  let totalSlippageUsd = 0;

  const trades: TradeRow[] = SAMPLE_REPLAY_TRADES.map((t) => {
    const entryBar = SAMPLE_SYNTHETIC_BARS[t.entryBar]!;
    const exitBar = SAMPLE_SYNTHETIC_BARS[t.exitBar]!;
    const riskUsd = startEq * (riskPct / 100);
    const spreadUsd = Number((riskUsd * 0.025).toFixed(2));
    const slippageUsd = Number((riskUsd * 0.015).toFixed(2));
    const grossUsd = Number((riskUsd * t.rMultiple).toFixed(2));
    const netUsd = Number((grossUsd - spreadUsd - slippageUsd).toFixed(2));
    totalSpreadUsd += spreadUsd;
    totalSlippageUsd += slippageUsd;
    if (netUsd > 0) grossWins += netUsd;
    else grossLosses += Math.abs(netUsd);

    const stopDist = 6.5;
    const stopLoss =
      t.side === "long"
        ? Number((entryBar.open - stopDist).toFixed(2))
        : Number((entryBar.open + stopDist).toFixed(2));
    const takeProfit =
      t.side === "long"
        ? Number((entryBar.open + stopDist * 2.0).toFixed(2))
        : Number((entryBar.open - stopDist * 2.0).toFixed(2));

    return {
      trade_id: t.id,
      symbol: "XAUUSD",
      side: t.side,
      lots: 1.5,
      entry_time_utc: entryBar.timestamp_utc,
      exit_time_utc: exitBar.timestamp_utc,
      entry_unix: entryBar.time,
      exit_unix: exitBar.time,
      entry_mid: entryBar.open,
      exit_mid: exitBar.close,
      entry_price: entryBar.open,
      exit_price: exitBar.close,
      stop_loss: stopLoss,
      take_profit: takeProfit,
      fx_rate_at_exit: 1.0,
      gross_pnl_quote: grossUsd,
      gross_pnl_usd: grossUsd,
      spread_cost_usd: spreadUsd,
      slippage_cost_usd: slippageUsd,
      commission_usd: 0,
      swap_usd: 0,
      net_pnl_usd: netUsd,
      return_pct: Number(((netUsd / startEq) * 100).toFixed(2)),
      exit_reason: t.exitReason,
      reason: "Synthetic London/NY breakout sample signal",
    };
  });

  const profitFactor = grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : 1.0;
  const winRatePct = Number(((sim.winningTradesCount / trades.length) * 100).toFixed(1));
  const avgTradeUsd = Number(((sim.finalEquityUsd - startEq) / trades.length).toFixed(2));

  const metrics: RunDetail["metrics"] = {
    initial_balance_usd: startEq,
    final_equity_usd: sim.finalEquityUsd,
    total_return_pct: sim.finalReturnPct,
    cagr_pct: sim.finalReturnPct,
    sharpe_ratio: 1.42,
    sharpe_annualization_note: "Synthetic sample trade distribution (demo mode)",
    profit_factor: profitFactor,
    max_drawdown_pct: sim.maxDrawdownPct,
    win_rate_pct: winRatePct,
    trade_count: trades.length,
    winning_trades: sim.winningTradesCount,
    losing_trades: trades.length - sim.winningTradesCount,
    avg_trade_usd: avgTradeUsd,
    total_commission_usd: 0,
    total_spread_cost_usd: Number(totalSpreadUsd.toFixed(2)),
    total_slippage_cost_usd: Number(totalSlippageUsd.toFixed(2)),
    total_swap_usd: 0,
    daily_lockout_triggers: 0,
    leverage_used: 100,
    peak_margin_used_pct: 4.1,
    overall_drawdown_breached: sim.breachedAtBar !== null,
    max_daily_loss_pct_observed: 2.08,
  };

  const runDetail: RunDetail = {
    run_id: DEMO_RUN_ID,
    metadata: {
      run_id: DEMO_RUN_ID,
      run_type: "backtest",
      created_at_utc: "2026-09-16T12:00:00Z",
      git_sha: "synthetic-demo",
      data_hash: "demo-xauusd-15m-v1",
      data_source: "synthetic_demo",
      symbol: "XAUUSD",
      timeframe: "15m",
      strategy_name: "orb_15m",
      strategy_params: { opening_range_bars: 4, atr_stop_mult: 1.5, rr_target: 2.0 },
      broker_config: {
        leverage: 100,
        spread_bps: 1.8,
        slippage_bps: 0.3,
        commission_per_lot_usd: 0,
        risk_per_trade_pct: 1.0,
      },
      seed: 42077,
      bar_count: bars.length,
      start_utc: bars[0]!.timestamp_utc,
      end_utc: bars[bars.length - 1]!.timestamp_utc,
    },
    metrics,
    chart_timeframe: "15m",
    bars,
    bars_downsampled: false,
    original_bar_count: bars.length,
    equity_curve,
    equity_downsampled: false,
    trades,
  };

  const runs: RunListItem[] = [
    {
      run_id: DEMO_RUN_ID,
      run_type: "backtest",
      created_at_utc: runDetail.metadata.created_at_utc,
      symbol: "XAUUSD",
      timeframe: "15m",
      strategy_name: "orb_15m",
      data_source: "synthetic_demo",
      git_sha: "synthetic-demo",
      data_hash: "demo-xauusd-15m-v1",
      metrics: {
        total_return_pct: metrics.total_return_pct,
        sharpe_ratio: metrics.sharpe_ratio,
        profit_factor: metrics.profit_factor,
        max_drawdown_pct: metrics.max_drawdown_pct,
        trade_count: metrics.trade_count,
        win_rate_pct: metrics.win_rate_pct,
      },
    },
  ];

  const defaultBrokerSymbol = {
    contract_size: 100,
    tick_size: 0.01,
    lot_step: 0.01,
    min_lot: 0.01,
    leverage: 100,
    quote_currency: "USD",
    spread_bps: 1.8,
    slippage_bps: 0.3,
    commission_per_lot_usd: 0,
    commission_bps: 0,
    swap_enabled: false,
    swap_long_usd_per_lot: -4.2,
    swap_short_usd_per_lot: -1.8,
    rollover_hour_utc: 21,
    session_timezone: "UTC",
    session_open: "07:00",
    session_close: "20:00",
    orb_session_open: "08:00",
    is_24_7: false,
  };

  const config: WorkbenchConfig = {
    symbols: {
      lookback_days: 725,
      base_timeframe: "5m",
      derived_timeframes: ["5m", "15m", "1h", "4h", "1d"],
      symbols: {
        XAUUSD: {
          display_name: "Gold / USD (Synthetic Demo)",
          asset_class: "metal",
          massive_ticker: "C:XAUUSD",
          volume_semantics: "synthetic_tick",
          notes: "Synthetic sample data for public demo mode.",
        },
        GBPJPY: {
          display_name: "GBP / JPY",
          asset_class: "fx",
          massive_ticker: "C:GBPJPY",
          volume_semantics: "tick",
          notes: "Forex cross.",
        },
        USDCHF: {
          display_name: "USD / CHF",
          asset_class: "fx",
          massive_ticker: "C:USDCHF",
          volume_semantics: "tick",
          notes: "Forex major.",
        },
        NQ: {
          display_name: "Nasdaq-100 (QQQ proxy)",
          asset_class: "index_proxy",
          massive_ticker: "QQQ",
          volume_semantics: "share",
          notes: "Uses QQQ ETF proxy data.",
        },
        "S&P": {
          display_name: "S&P 500 (SPY proxy)",
          asset_class: "index_proxy",
          massive_ticker: "SPY",
          volume_semantics: "share",
          notes: "Uses SPY ETF proxy data.",
        },
        BTCUSD: {
          display_name: "Bitcoin / USD",
          asset_class: "crypto",
          massive_ticker: "X:BTCUSD",
          volume_semantics: "coin",
          notes: "24/7 crypto pair.",
        },
      },
    },
    broker: {
      account_currency: "USD",
      initial_balance_usd: 100000,
      default_risk_per_trade_pct: 1.0,
      max_risk_per_trade_pct: 2.0,
      default_daily_drawdown_lockout_pct: 4.0,
      symbols: {
        XAUUSD: defaultBrokerSymbol,
        GBPJPY: { ...defaultBrokerSymbol, spread_bps: 2.2 },
        USDCHF: { ...defaultBrokerSymbol, spread_bps: 1.4 },
        NQ: { ...defaultBrokerSymbol, leverage: 50, spread_bps: 1.2 },
        "S&P": { ...defaultBrokerSymbol, leverage: 50, spread_bps: 1.0 },
        BTCUSD: { ...defaultBrokerSymbol, leverage: 20, spread_bps: 4.5, is_24_7: true },
      },
    },
    strategies: [
      {
        name: "orb_15m",
        description: "15m Opening Range Breakout (synthetic sample run)",
        default_params: { opening_range_bars: 4, atr_stop_mult: 1.5, rr_target: 2.0 },
        source: "builtin",
      },
      {
        name: "ema_crossover",
        description: "EMA Crossover baseline strategy",
        default_params: { fast_ema: 12, slow_ema: 26, atr_stop_mult: 1.5 },
        source: "builtin",
      },
    ],
  };

  const health: HealthResponse = {
    status: "demo",
    engine: "SimBroker v1 (Synthetic Demo)",
    ai_provider: "groq",
    groq_configured: false,
    byok_mode: true,
    groq_key_url: "https://console.groq.com/keys",
    groq_base_url: "https://api.groq.com/openai/v1",
    groq_default_model: "openai/gpt-oss-120b",
    massive_key_configured: false,
    neon_connected: false,
    timestamp_utc: "2026-09-16T12:00:00Z",
  };

  return { config, health, runs, runDetail };
}

/**
 * Client-side Monte Carlo evaluator for `?demo=1` so the Prop Firm Challenge panel works
 * interactively with zero backend requests or console errors.
 */
export function evaluateDemoPropFirm(cfg: PropFirmConfig): PropFirmEvaluationResult {
  const sims = Math.min(800, Math.max(200, cfg.simulations || 500));
  const risk = Math.max(0.25, Math.min(3.0, cfg.risk_per_trade_pct || 1.0));
  const rPool = SAMPLE_REPLAY_TRADES.map((t) => t.rMultiple - 0.04);

  let seed = (cfg.seed || 42) + Math.round(risk * 100) + Math.round(cfg.max_overall_loss_pct * 10);
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const runBatch = (testRisk: number) => {
    let p1Passes = 0;
    let p2Passes = 0;
    let dailyBreaches = 0;
    let overallBreaches = 0;
    let timeouts = 0;
    const daysToPass: number[] = [];

    for (let s = 0; s < sims; s++) {
      let equity = 0;
      let peak = 0;
      let phase = 1;
      let passedAll = false;
      let failed = false;

      for (let day = 1; day <= cfg.max_days; day++) {
        let dayPnl = 0;
        for (let t = 0; t < 2; t++) {
          const r = rPool[Math.floor(nextRand() * rPool.length)] ?? 0;
          const delta = r * testRisk;
          equity += delta;
          dayPnl += delta;
          if (equity > peak) peak = equity;

          const overallDd = cfg.trailing_drawdown ? peak - equity : Math.max(0, -equity);
          if (-dayPnl >= cfg.max_daily_loss_pct) {
            dailyBreaches++;
            failed = true;
            break;
          }
          if (overallDd >= cfg.max_overall_loss_pct) {
            overallBreaches++;
            failed = true;
            break;
          }
        }
        if (failed) break;

        if (phase === 1 && equity >= cfg.phase1_target_pct && day >= cfg.min_trading_days) {
          p1Passes++;
          if (cfg.steps === 1 || cfg.phase2_target_pct <= 0) {
            p2Passes++;
            passedAll = true;
            daysToPass.push(day);
            break;
          } else {
            phase = 2;
            equity = 0;
            peak = 0;
          }
        } else if (phase === 2 && equity >= cfg.phase2_target_pct && day >= cfg.min_trading_days * 2) {
          p2Passes++;
          passedAll = true;
          daysToPass.push(day);
          break;
        }
      }

      if (!failed && !passedAll) timeouts++;
    }

    daysToPass.sort((a, b) => a - b);
    const medianDays = daysToPass.length ? daysToPass[Math.floor(daysToPass.length / 2)]! : null;

    return {
      passProb: Number(((p2Passes / sims) * 100).toFixed(1)),
      p1Prob: Number(((p1Passes / sims) * 100).toFixed(1)),
      p2Prob: p1Passes > 0 ? Number(((p2Passes / p1Passes) * 100).toFixed(1)) : 0,
      dailyProb: Number(((dailyBreaches / sims) * 100).toFixed(1)),
      overallProb: Number(((overallBreaches / sims) * 100).toFixed(1)),
      timeoutProb: Number(((timeouts / sims) * 100).toFixed(1)),
      medianDays,
    };
  };

  const main = runBatch(risk);
  const sensitivityLevels = [0.5, 0.75, 1.0, 1.5, 2.0];
  const risk_sensitivity = sensitivityLevels.map((lvl) => {
    const b = runBatch(lvl);
    return {
      risk_per_trade_pct: lvl,
      pass_probability_pct: b.passProb,
      daily_breach_prob_pct: b.dailyProb,
      overall_breach_prob_pct: b.overallProb,
    };
  });

  const hist = simulateEquityAtRisk(risk, TOTAL_SAMPLE_BARS - 1, {
    accountSizeUsd: cfg.account_size_usd,
    profitTargetPct: cfg.phase1_target_pct,
    maxDrawdownPct: cfg.max_overall_loss_pct,
  });

  const risk_rating: PropFirmEvaluationResult["risk_rating"] =
    main.passProb >= 55
      ? "Strong Edge"
      : main.passProb >= 35
      ? "Moderate Odds"
      : main.passProb >= 18
      ? "High Risk"
      : "Unlikely";

  return {
    run_id: DEMO_RUN_ID,
    preset_name: cfg.preset_name,
    steps: cfg.steps,
    simulations: sims,
    sample_trades_used: SAMPLE_REPLAY_TRADES.length,
    avg_trades_per_active_day: 2.0,
    pass_probability_pct: main.passProb,
    phase1_pass_prob_pct: main.p1Prob,
    phase2_pass_prob_pct: main.p2Prob,
    daily_breach_prob_pct: main.dailyProb,
    overall_breach_prob_pct: main.overallProb,
    timeout_prob_pct: main.timeoutProb,
    median_days_to_pass: main.medianDays,
    historical_passed_phase1: hist.status === "pass",
    historical_max_daily_dd_pct: Number((2.08 * risk).toFixed(2)),
    historical_max_overall_dd_pct: hist.maxDrawdownPct,
    historical_total_return_pct: hist.finalReturnPct,
    risk_rating,
    recommendation:
      "Simulated from the synthetic sample trade list — not a prediction of live trading results. Adjust risk per trade to balance drawdown survival against target completion.",
    risk_sensitivity,
    config: cfg,
  };
}
