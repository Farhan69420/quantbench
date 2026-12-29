"""CFD SimBroker: realistic spread, slippage, low-commission, FX conversion, risk sizing, and lockout."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Mapping
from zoneinfo import ZoneInfo

from backend.config import BrokerFileConfig, BrokerSymbolConfig, load_broker_config
from backend.engine.models import (
    Bar,
    BrokerOverride,
    ExitReason,
    OpenPosition,
    PendingOrder,
    Side,
    Signal,
    TradeRecord,
)


def _parse_hhmm(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


class SimBroker:
    """Event-driven CFD execution simulator shared by backtests and simulated paper runs.

    Execution & cost accounting invariants:
    1. No lookahead: orders generated from bar N close execute no earlier than bar N+1 open.
    2. Each cost is applied exactly once:
       - Spread: bars are mid prices; buys fill at mid * (1 + spread_bps/20000), sells at mid * (1 - spread_bps/20000).
       - Slippage: adverse fill adjustment of slippage_bps/10000 per fill.
       - Commission: explicit fee = (lots * commission_per_lot_usd) split half on entry / half on exit,
         plus notional * (commission_bps / 10000) per side.
       - Swap: optional overnight rollover fee/credit when held past rollover_hour_utc (off by default).
    3. Intrabar ambiguity: if both stop-loss and take-profit lie inside one bar, stop-loss fills first.
       Gaps past stop-loss or take-profit fill at the bar open.
    4. Account currency is USD; JPY and CHF quote P&L converts at the exit-time FX rate.
    """

    def __init__(
        self,
        symbol: str,
        broker_cfg: BrokerFileConfig | None = None,
        override: BrokerOverride | None = None,
        fx_rates_by_ts: Mapping[datetime, float] | None = None,
    ) -> None:
        self.broker_cfg = broker_cfg or load_broker_config()
        if symbol not in self.broker_cfg.symbols:
            raise ValueError(f"Unknown broker symbol: {symbol}")

        self.symbol = symbol
        base_sym = self.broker_cfg.symbols[symbol]
        ov = override or BrokerOverride()

        self.sym_cfg = BrokerSymbolConfig(
            contract_size=base_sym.contract_size,
            tick_size=base_sym.tick_size,
            lot_step=base_sym.lot_step,
            min_lot=base_sym.min_lot,
            leverage=ov.leverage if ov.leverage is not None else base_sym.leverage,
            quote_currency=base_sym.quote_currency,
            spread_bps=ov.spread_bps if ov.spread_bps is not None else base_sym.spread_bps,
            slippage_bps=ov.slippage_bps if ov.slippage_bps is not None else base_sym.slippage_bps,
            commission_per_lot_usd=(
                ov.commission_per_lot_usd
                if ov.commission_per_lot_usd is not None
                else base_sym.commission_per_lot_usd
            ),
            commission_bps=(
                ov.commission_bps if ov.commission_bps is not None else base_sym.commission_bps
            ),
            swap_enabled=ov.swap_enabled if ov.swap_enabled is not None else base_sym.swap_enabled,
            swap_long_usd_per_lot=base_sym.swap_long_usd_per_lot,
            swap_short_usd_per_lot=base_sym.swap_short_usd_per_lot,
            rollover_hour_utc=base_sym.rollover_hour_utc,
            session_timezone=base_sym.session_timezone,
            session_open=base_sym.session_open,
            session_close=base_sym.session_close,
            orb_session_open=base_sym.orb_session_open,
            is_24_7=base_sym.is_24_7,
            synthetic_base_price=base_sym.synthetic_base_price,
            synthetic_annual_vol=base_sym.synthetic_annual_vol,
        )

        self.initial_balance_usd = (
            ov.initial_balance_usd
            if ov.initial_balance_usd is not None
            else self.broker_cfg.initial_balance_usd
        )
        raw_risk = (
            ov.risk_per_trade_pct
            if ov.risk_per_trade_pct is not None
            else self.broker_cfg.default_risk_per_trade_pct
        )
        self.risk_per_trade_pct = min(max(raw_risk, 0.05), self.broker_cfg.max_risk_per_trade_pct)
        self.daily_drawdown_lockout_pct = (
            ov.daily_drawdown_lockout_pct
            if ov.daily_drawdown_lockout_pct is not None
            else self.broker_cfg.default_daily_drawdown_lockout_pct
        )
        self.leverage = float(self.sym_cfg.leverage)
        self.max_overall_drawdown_pct = ov.max_overall_drawdown_pct
        self.trailing_drawdown = bool(ov.trailing_drawdown)
        self.daily_drawdown_basis = ov.daily_drawdown_basis
        self.max_lot_size = ov.max_lot_size
        self.max_daily_trades = ov.max_daily_trades
        self.session_filter_enabled = ov.session_filter_enabled
        self.fx_rates_by_ts = fx_rates_by_ts or {}

        self.session_tz = ZoneInfo(self.sym_cfg.session_timezone)
        self._session_open_min = _parse_hhmm(self.sym_cfg.session_open)
        self._session_close_min = _parse_hhmm(self.sym_cfg.session_close)

        # Mutable account & execution state
        self.balance_usd: float = self.initial_balance_usd
        self.position: OpenPosition | None = None
        self.pending_order: PendingOrder | None = None
        self.pending_close_reason: str | None = None
        self.trades: list[TradeRecord] = []
        self.equity_curve: list[dict[str, object]] = []
        self._order_seq: int = 0
        self._trade_seq: int = 0

        # Daily & overall drawdown + margin tracking
        self._current_trading_day: str | None = None
        self._day_start_equity: float = self.initial_balance_usd
        self._locked_out_day: str | None = None
        self._daily_trades_count: int = 0
        self.daily_lockout_triggers: int = 0
        self._peak_equity: float = self.initial_balance_usd
        self.peak_margin_used_pct: float = 0.0
        self.overall_drawdown_breached: bool = False
        self.max_daily_loss_pct_observed: float = 0.0

    def effective_config_dict(self) -> dict[str, object]:
        return {
            "symbol": self.symbol,
            "account_currency": self.broker_cfg.account_currency,
            "initial_balance_usd": self.initial_balance_usd,
            "leverage": self.leverage,
            "risk_per_trade_pct": self.risk_per_trade_pct,
            "daily_drawdown_lockout_pct": self.daily_drawdown_lockout_pct,
            "max_overall_drawdown_pct": self.max_overall_drawdown_pct,
            "trailing_drawdown": self.trailing_drawdown,
            "daily_drawdown_basis": self.daily_drawdown_basis,
            "max_lot_size": self.max_lot_size,
            "max_daily_trades": self.max_daily_trades,
            "session_filter_enabled": self.session_filter_enabled,
            **self.sym_cfg.model_dump(),
        }

    def is_in_session(self, ts_utc: datetime) -> bool:
        if not self.session_filter_enabled or self.sym_cfg.is_24_7:
            return True
        local_dt = ts_utc.astimezone(self.session_tz)
        if local_dt.weekday() >= 5:
            return False
        cur_min = local_dt.hour * 60 + local_dt.minute
        return self._session_open_min <= cur_min <= self._session_close_min

    def _trading_day_key(self, ts_utc: datetime) -> str:
        return ts_utc.astimezone(self.session_tz).date().isoformat()

    def _fx_rate_to_usd(self, ts_utc: datetime, reference_mid: float) -> float:
        """Return quote-currency units per 1 USD (so pnl_usd = pnl_quote / rate)."""
        qc = self.sym_cfg.quote_currency.upper()
        if qc == "USD":
            return 1.0
        if qc == "CHF":
            # For USDCHF, reference_mid IS the USD/CHF rate.
            if self.symbol.upper() == "USDCHF" and reference_mid > 0:
                return reference_mid
            return float(
                self.fx_rates_by_ts.get(
                    ts_utc, self.broker_cfg.conversion_rates_default.get("USDCHF", 0.88)
                )
            )
        if qc == "JPY":
            # Look up exact exit-time USDJPY if supplied, else default conversion rate.
            if ts_utc in self.fx_rates_by_ts:
                return float(self.fx_rates_by_ts[ts_utc])
            return float(self.broker_cfg.conversion_rates_default.get("USDJPY", 150.0))
        raise ValueError(f"Unsupported quote currency: {qc}")

    def _buy_fill_price(self, mid: float, spread_bps: float) -> tuple[float, float, float]:
        half_spread_abs = mid * (spread_bps / 20_000.0)
        slippage_abs = mid * (self.sym_cfg.slippage_bps / 10_000.0)
        return (mid + half_spread_abs + slippage_abs, half_spread_abs, slippage_abs)

    def _sell_fill_price(self, mid: float, spread_bps: float) -> tuple[float, float, float]:
        half_spread_abs = mid * (spread_bps / 20_000.0)
        slippage_abs = mid * (self.sym_cfg.slippage_bps / 10_000.0)
        return (mid - half_spread_abs - slippage_abs, half_spread_abs, slippage_abs)

    def _side_commission_usd(self, lots: float, fill_price: float, fx_rate: float) -> float:
        flat_half = 0.5 * lots * self.sym_cfg.commission_per_lot_usd
        notional_usd = (lots * self.sym_cfg.contract_size * fill_price) / fx_rate
        bps_fee = notional_usd * (self.sym_cfg.commission_bps / 10_000.0)
        return flat_half + bps_fee

    def _size_position(
        self,
        entry_price: float,
        stop_loss: float,
        fx_rate: float,
        equity_usd: float,
    ) -> float:
        stop_dist_quote = abs(entry_price - stop_loss)
        if stop_dist_quote <= 0 or equity_usd <= 0:
            return 0.0
        risk_budget_usd = equity_usd * (self.risk_per_trade_pct / 100.0)
        risk_per_lot_usd = (stop_dist_quote * self.sym_cfg.contract_size) / fx_rate
        if risk_per_lot_usd <= 0:
            return 0.0

        raw_lots = risk_budget_usd / risk_per_lot_usd

        # Enforce CFD leverage margin ceiling: required_margin = notional_usd / leverage <= equity_usd
        notional_per_lot_usd = (entry_price * self.sym_cfg.contract_size) / fx_rate
        if notional_per_lot_usd > 0 and self.leverage > 0:
            max_margin_lots = (equity_usd * self.leverage) / notional_per_lot_usd
            raw_lots = min(raw_lots, max_margin_lots)

        if self.max_lot_size is not None:
            raw_lots = min(raw_lots, self.max_lot_size)

        step = self.sym_cfg.lot_step
        floored_lots = math.floor((raw_lots + 1e-12) / step) * step
        floored_lots = round(floored_lots, 8)
        if floored_lots < self.sym_cfg.min_lot:
            return 0.0
        return floored_lots

    def _unrealized_pnl_usd(self, pos: OpenPosition, bar: Bar) -> float:
        spread_bps = self.sym_cfg.spread_bps if self.sym_cfg.spread_bps >= 0 else bar.spread_bps
        fx_rate = self._fx_rate_to_usd(bar.timestamp_utc, bar.close)
        if pos.side == "long":
            mark_exit, _, _ = self._sell_fill_price(bar.close, spread_bps)
            pnl_quote = (mark_exit - pos.entry_price) * pos.lots * self.sym_cfg.contract_size
        else:
            mark_exit, _, _ = self._buy_fill_price(bar.close, spread_bps)
            pnl_quote = (pos.entry_price - mark_exit) * pos.lots * self.sym_cfg.contract_size
        return (pnl_quote / fx_rate) + pos.swap_usd

    def current_equity_usd(self, bar: Bar) -> float:
        if self.position is None:
            return self.balance_usd
        return self.balance_usd + self._unrealized_pnl_usd(self.position, bar)

    def _apply_rollover_swap_if_due(self, bar: Bar) -> None:
        if not self.sym_cfg.swap_enabled or self.position is None:
            return
        ts_utc = bar.timestamp_utc.astimezone(timezone.utc)
        day_utc = ts_utc.date().isoformat()
        if ts_utc.hour >= self.sym_cfg.rollover_hour_utc and self.position.last_rollover_date_utc != day_utc:
            # Avoid charging swap on the exact same bar we opened if already past rollover hour
            if self.position.entry_time_utc.astimezone(timezone.utc).date().isoformat() == day_utc and (
                self.position.entry_time_utc.astimezone(timezone.utc).hour >= self.sym_cfg.rollover_hour_utc
            ):
                self.position.last_rollover_date_utc = day_utc
                return
            rate = (
                self.sym_cfg.swap_long_usd_per_lot
                if self.position.side == "long"
                else self.sym_cfg.swap_short_usd_per_lot
            )
            self.position.swap_usd += rate * self.position.lots
            self.position.last_rollover_date_utc = day_utc

    def _close_position(
        self,
        bar: Bar,
        exit_mid: float,
        exit_reason: ExitReason,
    ) -> TradeRecord:
        assert self.position is not None
        pos = self.position
        spread_bps = self.sym_cfg.spread_bps
        fx_rate = self._fx_rate_to_usd(bar.timestamp_utc, exit_mid)

        if pos.side == "long":
            exit_price, half_sp_q, slip_q = self._sell_fill_price(exit_mid, spread_bps)
            gross_pnl_quote = (exit_price - pos.entry_price) * pos.lots * self.sym_cfg.contract_size
        else:
            exit_price, half_sp_q, slip_q = self._buy_fill_price(exit_mid, spread_bps)
            gross_pnl_quote = (pos.entry_price - exit_price) * pos.lots * self.sym_cfg.contract_size

        exit_comm_usd = self._side_commission_usd(pos.lots, exit_price, fx_rate)
        total_comm_usd = pos.entry_commission_usd + exit_comm_usd

        # Diagnostic cost attribution (already reflected inside entry_price & exit_price)
        total_spread_quote = (pos.entry_spread_cost_quote + half_sp_q) * pos.lots * self.sym_cfg.contract_size
        total_slip_quote = (pos.entry_slippage_cost_quote + slip_q) * pos.lots * self.sym_cfg.contract_size
        spread_cost_usd = total_spread_quote / fx_rate
        slippage_cost_usd = total_slip_quote / fx_rate

        gross_pnl_usd = gross_pnl_quote / fx_rate
        # Note: gross_pnl_usd already incorporates spread & slippage via entry_price/exit_price,
        # so we subtract ONLY explicit commission and add swap. Zero double-counting!
        net_pnl_usd = gross_pnl_usd - total_comm_usd + pos.swap_usd
        equity_before = self.balance_usd + pos.entry_commission_usd
        ret_pct = (net_pnl_usd / equity_before) * 100.0 if equity_before > 0 else 0.0

        # entry_commission_usd was deducted at entry; now settle remaining cashflow
        self.balance_usd += gross_pnl_usd - exit_comm_usd + pos.swap_usd

        self._trade_seq += 1
        trade = TradeRecord(
            trade_id=f"T{self._trade_seq:05d}",
            symbol=self.symbol,
            side=pos.side,
            lots=pos.lots,
            entry_time_utc=pos.entry_time_utc,
            exit_time_utc=bar.timestamp_utc,
            entry_mid=pos.entry_mid,
            exit_mid=exit_mid,
            entry_price=pos.entry_price,
            exit_price=exit_price,
            stop_loss=pos.stop_loss,
            take_profit=pos.take_profit,
            fx_rate_at_exit=fx_rate,
            gross_pnl_quote=gross_pnl_quote,
            gross_pnl_usd=gross_pnl_usd,
            spread_cost_usd=spread_cost_usd,
            slippage_cost_usd=slippage_cost_usd,
            commission_usd=total_comm_usd,
            swap_usd=pos.swap_usd,
            net_pnl_usd=net_pnl_usd,
            return_pct=ret_pct,
            exit_reason=exit_reason,
            reason=pos.reason,
        )
        self.trades.append(trade)
        self.position = None
        return trade

    def _check_intrabar_exit(self, bar: Bar) -> TradeRecord | None:
        if self.position is None:
            return None
        pos = self.position
        if pos.side == "long":
            # Gap through stop at open
            if bar.open <= pos.stop_loss:
                return self._close_position(bar, bar.open, "stop_loss")
            # Gap through target at open
            if pos.take_profit is not None and bar.open >= pos.take_profit:
                return self._close_position(bar, bar.open, "take_profit")
            stop_hit = bar.low <= pos.stop_loss
            tp_hit = pos.take_profit is not None and bar.high >= pos.take_profit
            # Conservative rule: if stop and target both lie inside one bar, stop fills first.
            if stop_hit:
                return self._close_position(bar, pos.stop_loss, "stop_loss")
            if tp_hit and pos.take_profit is not None:
                return self._close_position(bar, pos.take_profit, "take_profit")
        else:
            if bar.open >= pos.stop_loss:
                return self._close_position(bar, bar.open, "stop_loss")
            if pos.take_profit is not None and bar.open <= pos.take_profit:
                return self._close_position(bar, bar.open, "take_profit")
            stop_hit = bar.high >= pos.stop_loss
            tp_hit = pos.take_profit is not None and bar.low <= pos.take_profit
            if stop_hit:
                return self._close_position(bar, pos.stop_loss, "stop_loss")
            if tp_hit and pos.take_profit is not None:
                return self._close_position(bar, pos.take_profit, "take_profit")
        return None

    def _try_fill_pending_at_open(self, bar_index: int, bar: Bar) -> None:
        # Handle pending signal close first at bar open
        if self.pending_close_reason is not None and self.position is not None:
            self._close_position(bar, bar.open, "signal_exit")
            self.pending_close_reason = None

        if self.pending_order is None:
            return

        order = self.pending_order
        self.pending_order = None

        # Strict no-lookahead guard
        if bar_index <= order.signal_bar_index:
            return

        day_key = self._trading_day_key(bar.timestamp_utc)
        if self.overall_drawdown_breached or self._locked_out_day == day_key:
            return
        if self.max_daily_trades is not None and self._daily_trades_count >= self.max_daily_trades:
            return
        if not self.is_in_session(bar.timestamp_utc):
            return
        if self.position is not None:
            return

        spread_bps = self.sym_cfg.spread_bps
        fx_rate = self._fx_rate_to_usd(bar.timestamp_utc, bar.open)
        if order.side == "long":
            entry_price, half_sp_q, slip_q = self._buy_fill_price(bar.open, spread_bps)
            if order.stop_loss >= entry_price:
                return
            if order.take_profit is not None and order.take_profit <= entry_price:
                return
        else:
            entry_price, half_sp_q, slip_q = self._sell_fill_price(bar.open, spread_bps)
            if order.stop_loss <= entry_price:
                return
            if order.take_profit is not None and order.take_profit >= entry_price:
                return

        lots = self._size_position(entry_price, order.stop_loss, fx_rate, self.balance_usd)
        if lots <= 0:
            return

        entry_comm_usd = self._side_commission_usd(lots, entry_price, fx_rate)
        self.balance_usd -= entry_comm_usd
        self._daily_trades_count += 1
        # Track peak margin utilization %
        notional_usd = (lots * self.sym_cfg.contract_size * entry_price) / fx_rate
        if self.balance_usd > 0 and self.leverage > 0:
            margin_used_pct = ((notional_usd / self.leverage) / self.balance_usd) * 100.0
            if margin_used_pct > self.peak_margin_used_pct:
                self.peak_margin_used_pct = margin_used_pct
        self.position = OpenPosition(
            position_id=order.order_id,
            symbol=self.symbol,
            side=order.side,
            lots=lots,
            entry_time_utc=bar.timestamp_utc,
            entry_bar_index=bar_index,
            entry_mid=bar.open,
            entry_price=entry_price,
            stop_loss=order.stop_loss,
            take_profit=order.take_profit,
            entry_commission_usd=entry_comm_usd,
            entry_spread_cost_quote=half_sp_q,
            entry_slippage_cost_quote=slip_q,
            swap_usd=0.0,
            last_rollover_date_utc=None,
            reason=order.reason,
        )

    def on_bar_open_and_intrabar(self, bar_index: int, bar: Bar) -> None:
        """Process day rollover, pending fills at open, swap, intrabar stop/target, and equity."""
        day_key = self._trading_day_key(bar.timestamp_utc)
        if self._current_trading_day != day_key:
            self._current_trading_day = day_key
            self._day_start_equity = (
                self.balance_usd
                if self.daily_drawdown_basis == "balance"
                else self.current_equity_usd(bar)
            )
            self._daily_trades_count = 0
            if self._locked_out_day != day_key:
                self._locked_out_day = None

        # 1. Fill pending orders at bar open (strictly bar N+1 open for bar N signal)
        self._try_fill_pending_at_open(bar_index, bar)

        # 2. Apply overnight rollover swap if held past rollover_hour_utc
        self._apply_rollover_swap_if_due(bar)

        # 3. Check stop-loss / take-profit against bar OHLC (gaps at open, stop before target)
        self._check_intrabar_exit(bar)

        # 4. Evaluate daily drawdown lockout & optional overall prop-firm drawdown circuit breaker
        eq = self.current_equity_usd(bar)
        if eq > self._peak_equity:
            self._peak_equity = eq

        if self._day_start_equity > 0:
            day_dd_pct = ((self._day_start_equity - eq) / self._day_start_equity) * 100.0
            if day_dd_pct > self.max_daily_loss_pct_observed:
                self.max_daily_loss_pct_observed = day_dd_pct
            if day_dd_pct >= self.daily_drawdown_lockout_pct and self._locked_out_day != day_key:
                self._locked_out_day = day_key
                self.daily_lockout_triggers += 1
                self.pending_order = None
                if self.position is not None:
                    self._close_position(bar, bar.close, "lockout_close")
                    eq = self.balance_usd

        if self.max_overall_drawdown_pct is not None and not self.overall_drawdown_breached:
            floor_base = self._peak_equity if self.trailing_drawdown else self.initial_balance_usd
            if floor_base > 0:
                overall_dd_pct = ((floor_base - eq) / floor_base) * 100.0
                if overall_dd_pct >= self.max_overall_drawdown_pct:
                    self.overall_drawdown_breached = True
                    self.pending_order = None
                    if self.position is not None:
                        self._close_position(bar, bar.close, "lockout_close")
                        eq = self.balance_usd

        # 5. Record mark-to-market equity & drawdown
        dd_pct = ((self._peak_equity - eq) / self._peak_equity) * 100.0 if self._peak_equity > 0 else 0.0
        self.equity_curve.append(
            {
                "timestamp_utc": bar.timestamp_utc,
                "equity": eq,
                "balance": self.balance_usd,
                "drawdown_pct": dd_pct,
            }
        )

    def submit_signal_on_close(self, bar_index: int, bar: Bar, signal: Signal | None) -> None:
        """Accept a strategy signal on bar N close; queued to fill no earlier than bar N+1 open."""
        if signal is None:
            return
        day_key = self._trading_day_key(bar.timestamp_utc)
        if signal.side == "flat":
            if self.position is not None:
                self.pending_close_reason = signal.reason or "signal_exit"
            self.pending_order = None
            return

        if self._locked_out_day == day_key:
            return

        # If opposite side signal arrives while in position, queue close & reversal on next open
        if self.position is not None:
            if self.position.side == signal.side:
                return
            self.pending_close_reason = signal.reason or "signal_reversal"

        if signal.stop_loss is None:
            return

        self._order_seq += 1
        self.pending_order = PendingOrder(
            order_id=f"O{self._order_seq:05d}",
            symbol=self.symbol,
            side=signal.side,
            stop_loss=float(signal.stop_loss),
            take_profit=float(signal.take_profit) if signal.take_profit is not None else None,
            signal_bar_index=bar_index,
            created_at_utc=bar.timestamp_utc,
            reason=signal.reason,
        )

    def force_close_end_of_run(self, last_bar: Bar) -> None:
        """Close any remaining open position at the final bar's close."""
        if self.position is not None:
            self._close_position(last_bar, last_bar.close, "end_of_run")
            if self.equity_curve:
                eq = self.balance_usd
                if eq > self._peak_equity:
                    self._peak_equity = eq
                dd_pct = (
                    ((self._peak_equity - eq) / self._peak_equity) * 100.0
                    if self._peak_equity > 0
                    else 0.0
                )
                self.equity_curve[-1]["equity"] = eq
                self.equity_curve[-1]["balance"] = self.balance_usd
                self.equity_curve[-1]["drawdown_pct"] = dd_pct
