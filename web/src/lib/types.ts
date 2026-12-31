export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  created_at_utc: string;
}

export interface AuthSessionResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface HealthResponse {
  status: string;
  engine: string;
  ai_provider: string;
  groq_configured: boolean;
  byok_mode?: boolean;
  groq_key_url?: string;
  groq_base_url: string;
  groq_default_model: string;
  massive_key_configured: boolean;
  neon_connected?: boolean;
  timestamp_utc: string;
}

export interface GroqModelStatus {
  model_id: string;
  label: string;
  tier_role: string;
  rpm_limit: number;
  rpd_limit: number;
  tpm_limit: number;
  tpd_limit: number;
  remaining_requests: number | null;
  remaining_tokens: number | null;
  reset_requests: string | null;
  reset_tokens: string | null;
  exhausted: boolean;
  reset_at_utc: string | null;
  last_error: string | null;
  last_updated_utc: string | null;
}

export interface AiModelsResponse {
  provider: string;
  groq_configured: boolean;
  default_model: string;
  models: GroqModelStatus[];
}

export interface SymbolSourceInfo {
  display_name: string;
  asset_class: string;
  massive_ticker: string;
  volume_semantics: string;
  notes: string;
}

export interface BrokerSymbolInfo {
  contract_size: number;
  tick_size: number;
  lot_step: number;
  min_lot: number;
  leverage: number;
  quote_currency: string;
  spread_bps: number;
  slippage_bps: number;
  commission_per_lot_usd: number;
  commission_bps: number;
  swap_enabled: boolean;
  swap_long_usd_per_lot: number;
  swap_short_usd_per_lot: number;
  rollover_hour_utc: number;
  session_timezone: string;
  session_open: string;
  session_close: string;
  orb_session_open: string;
  is_24_7: boolean;
}

export interface StrategyInfo {
  name: string;
  description: string;
  default_params: Record<string, number | string | boolean | null>;
  source: "builtin" | "ollama_generated";
}

export interface WorkbenchConfig {
  symbols: {
    lookback_days: number;
    base_timeframe: string;
    derived_timeframes: string[];
    symbols: Record<string, SymbolSourceInfo>;
  };
  broker: {
    account_currency: string;
    initial_balance_usd: number;
    default_risk_per_trade_pct: number;
    max_risk_per_trade_pct: number;
    default_daily_drawdown_lockout_pct: number;
    symbols: Record<string, BrokerSymbolInfo>;
  };
  strategies: StrategyInfo[];
}

export interface BarPoint {
  time: number;
  timestamp_utc: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  spread_bps: number;
}

export interface EquityPoint {
  time: number;
  timestamp_utc: string;
  equity: number;
  balance: number;
  drawdown_pct: number;
}

export interface TradeRow {
  trade_id: string;
  symbol: string;
  side: "long" | "short";
  lots: number;
  entry_time_utc: string;
  exit_time_utc: string;
  entry_unix: number;
  exit_unix: number;
  entry_mid: number;
  exit_mid: number;
  entry_price: number;
  exit_price: number;
  stop_loss: number;
  take_profit: number | null;
  fx_rate_at_exit: number;
  gross_pnl_quote: number;
  gross_pnl_usd: number;
  spread_cost_usd: number;
  slippage_cost_usd: number;
  commission_usd: number;
  swap_usd: number;
  net_pnl_usd: number;
  return_pct: number;
  exit_reason: string;
  reason: string;
}

export interface RunMetrics {
  initial_balance_usd: number;
  final_equity_usd: number;
  total_return_pct: number;
  cagr_pct: number;
  sharpe_ratio: number;
  sharpe_annualization_note: string;
  profit_factor: number;
  max_drawdown_pct: number;
  win_rate_pct: number;
  trade_count: number;
  winning_trades: number;
  losing_trades: number;
  avg_trade_usd: number;
  total_commission_usd: number;
  total_spread_cost_usd: number;
  total_slippage_cost_usd: number;
  total_swap_usd: number;
  daily_lockout_triggers: number;
  leverage_used?: number;
  peak_margin_used_pct?: number;
  overall_drawdown_breached?: boolean;
  max_daily_loss_pct_observed?: number;
  oos_only?: boolean;
  fold_count?: number;
  folds?: WalkForwardFold[];
}

export interface WalkForwardFold {
  fold_index: number;
  train_start_utc: string;
  train_end_utc: string;
  embargo_end_utc: string;
  test_start_utc: string;
  test_end_utc: string;
  purged_train_trades: number;
  selected_params: Record<string, unknown>;
  train_metrics: RunMetrics;
  oos_metrics: RunMetrics;
}

export interface RunMetadata {
  run_id: string;
  run_type: "backtest" | "paper" | "walk_forward";
  created_at_utc: string;
  git_sha: string;
  data_hash: string;
  data_source: string;
  symbol: string;
  timeframe: string;
  strategy_name: string;
  strategy_params: Record<string, unknown>;
  broker_config: Record<string, unknown>;
  seed: number;
  bar_count: number;
  start_utc: string;
  end_utc: string;
}

export interface RunListItem {
  run_id: string;
  run_type: "backtest" | "paper" | "walk_forward";
  created_at_utc: string;
  symbol: string;
  timeframe: string;
  strategy_name: string;
  data_source: string;
  git_sha: string;
  data_hash: string;
  metrics: {
    total_return_pct: number;
    sharpe_ratio: number;
    profit_factor: number;
    max_drawdown_pct: number;
    trade_count: number;
    win_rate_pct: number;
  };
}

export interface RunDetail {
  run_id: string;
  metadata: RunMetadata;
  metrics: RunMetrics;
  chart_timeframe?: string;
  bars: BarPoint[];
  bars_downsampled: boolean;
  original_bar_count: number;
  equity_curve: EquityPoint[];
  equity_downsampled: boolean;
  trades: TradeRow[];
}

export interface PropFirmConfig {
  preset_name: string;
  account_size_usd: number;
  steps: 1 | 2;
  phase1_target_pct: number;
  phase2_target_pct: number;
  max_daily_loss_pct: number;
  max_overall_loss_pct: number;
  trailing_drawdown: boolean;
  min_trading_days: number;
  max_days: number;
  leverage: number;
  risk_per_trade_pct: number;
  simulations: number;
  seed: number;
}

export interface RiskSensitivityPoint {
  risk_per_trade_pct: number;
  pass_probability_pct: number;
  daily_breach_prob_pct: number;
  overall_breach_prob_pct: number;
}

export interface PropFirmEvaluationResult {
  run_id: string;
  preset_name: string;
  steps: number;
  simulations: number;
  sample_trades_used: number;
  avg_trades_per_active_day: number;
  pass_probability_pct: number;
  phase1_pass_prob_pct: number;
  phase2_pass_prob_pct: number;
  daily_breach_prob_pct: number;
  overall_breach_prob_pct: number;
  timeout_prob_pct: number;
  median_days_to_pass: number | null;
  historical_passed_phase1: boolean;
  historical_max_daily_dd_pct: number;
  historical_max_overall_dd_pct: number;
  historical_total_return_pct: number;
  risk_rating: "Strong Edge" | "Moderate Odds" | "High Risk" | "Unlikely";
  recommendation: string;
  risk_sensitivity: RiskSensitivityPoint[];
  config: PropFirmConfig;
}

export interface StrategySpec {
  name: string;
  description: string;
  indicators: string[];
  entry_rules: string[];
  exit_rules: string[];
  default_params: Record<string, number | string | boolean>;
  risk_notes: string;
}

export interface RateLimitsSnapshot {
  active_model: GroqModelStatus | null;
  models: GroqModelStatus[];
}

export interface DraftStrategyResponse {
  ok: boolean;
  error: string | null;
  model_used: string;
  requested_model: string;
  fallback_triggered: boolean;
  fallback_reason: string | null;
  rate_limits: RateLimitsSnapshot;
  strategy_spec: StrategySpec | null;
  python_code: string | null;
  ast_validation: {
    valid: boolean;
    errors: string[];
    imported_modules: string[];
    strategy_class_name: string | null;
  } | null;
  smoke_test: {
    passed: boolean;
    exit_code: number;
    stdout: string;
    stderr: string;
    timed_out: boolean;
  } | null;
  ready_to_register: boolean;
  sandbox_notice: string;
}

export interface StrategyChatResponse {
  ok: boolean;
  reply: string | null;
  error: string | null;
  model_used: string;
  requested_model: string;
  fallback_triggered: boolean;
  fallback_reason: string | null;
  rate_limits: RateLimitsSnapshot;
}

export interface AgentStrategyBrief {
  symbol: string | null;
  timeframe: string | null;
  lookback_days: number | null;
  summary: string | null;
  entry_rules: string[];
  exit_rules: string[];
  risk_rules: string[];
  ready_to_build: boolean;
}

export interface AgentTurnResponse {
  ok: boolean;
  action: "converse" | "build_and_test";
  reply: string;
  error: string | null;
  model_used: string;
  requested_model: string;
  fallback_triggered: boolean;
  fallback_reason: string | null;
  rate_limits: RateLimitsSnapshot;
  strategy_brief: AgentStrategyBrief | null;
  suggested_quick_replies: string[];
  draft: DraftStrategyResponse | null;
  repaired_automatically?: boolean;
  registered_name: string | null;
  backtest_run_id: string | null;
  backtest_symbol: string | null;
  backtest_timeframe: string | null;
  backtest_metrics: RunMetrics | null;
}

export interface ExhaustedQuotaError {
  exhaustedAll: true;
  detail: string;
  code: string;
  earliest_reset_utc: string | null;
  rate_limits?: RateLimitsSnapshot;
}

export interface ExtractedPdfPaper {
  ok: boolean;
  filename: string;
  page_count: number;
  total_chars: number;
  extracted_chars: number;
  truncated: boolean;
  preview: string;
  text: string;
  detected_sections: string[];
}
