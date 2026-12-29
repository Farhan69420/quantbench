---
version: 1.0
name: QuantBench-Design-System
description: "A restrained, institutional dark-mode design system for a local-first CFD quantitative backtesting workbench. Synthesized from Linear's four-step neutral surface ladder and hairline discipline, VoltAgent's terminal-native engineering precision, Cursor's calm AI-agent workflow clarity, and Binance's strict semantic trading colors. Zero cosmic gradients, zero frosted-glass blur soup, zero decorative neon shadows."

colors:
  canvas: "#08090a"
  surface-1: "#0f1012"
  surface-2: "#141619"
  surface-3: "#1b1e23"
  hairline: "#22252b"
  hairline-strong: "#313640"
  ink: "#f3f4f6"
  ink-secondary: "#a1a7b3"
  ink-muted: "#68707d"
  primary: "#5e6ad2"
  primary-hover: "#717ce0"
  on-primary: "#ffffff"
  inverse-bg: "#f3f4f6"
  inverse-ink: "#08090a"
  trading-up: "#0ecb81"
  trading-down: "#f6465d"
  warning: "#f0b90b"

typography:
  display-xl:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 52px
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: -1.8px
  display-md:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 28px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: -0.7px
  section-title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: -0.2px
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.05px
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: 0
  mono-metric:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: 22px
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: -0.5px
  mono-data:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.45

rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 10px
  pill: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  xl: 24px
  xxl: 32px
  section: 72px
---

# QuantBench DESIGN.md

## 1. Visual Philosophy & Anti-AI-Slop Rules
QuantBench is a serious local-first quantitative research and CFD backtesting workbench. It should feel like **Linear meets a disciplined institutional trading terminal**: quiet, crisp, high-density, and trustworthy.

### Hard Prohibitions
- **No atmospheric background fog**: No cosmic purple blobs, no sweeping SVG plasma arcs, no drifting 3D wireframe floors.
- **No frosted-glass bubble cards**: No `rounded-[28px]` / `rounded-[32px]` containers with heavy `backdrop-blur-2xl` and glowing inset highlights.
- **No rainbow neon halos**: Never wrap buttons or panels in multi-color blurred `box-shadow` blooms.
- **No decorative pills everywhere**: Reserve color strictly for functional status or trading P&L semantics.

## 2. Color & Surface Ladder
Hierarchy comes from **four neutral dark steps + crisp `1px` hairline borders**, never drop shadows:
- `canvas` (`#08090a`): Page background.
- `surface-1` (`#0f1012`): Primary workspace panels, chart frames, tables, cards.
- `surface-2` (`#141619`): Elevated inputs, sub-headers, segmented tracks, table headers.
- `surface-3` (`#1b1e23`): Active segmented tabs, hover fills, pressed secondary controls.
- `hairline` (`#22252b`): Default `1px` borders and horizontal/vertical dividers.
- `hairline-strong` (`#313640`): Focused inputs and active interactive outlines.

### Semantic Accents
- **Brand Primary** (`#5e6ad2`, hover `#717ce0`): Used scarcely on brand accents, focus outlines, and primary action emphasis.
- **Inverse Primary CTA** (`#f3f4f6` bg, `#08090a` text): High-contrast primary button (`Launch Workbench`, `Run Backtest`).
- **Trading Up / Pass / Live** (`#0ecb81`): Positive return, long trades, passing AST/Pytest/Prop checks, live feed indicator.
- **Trading Down / Breach** (`#f6465d`): Negative return, drawdowns, short trades, stop-loss/breach alerts.
- **Warning / Notice** (`#f0b90b`): Synthetic fallback notice or caution ratings.

## 3. Geometry & Component Rules
- **Radii**: `4px` for badges/tags, `6px` for inputs/buttons/segmented items, `8px` for panels/cards, `10px` max for the top Strategy Agent command container.
- **Top Strategy Agent Box**: Anchored cleanly at the top of `/workbench` on `surface-1` (`#0f1012`) with a razor-thin `1px` animated traveling hairline border (`conic-gradient` rotating cleanly at `1px` width, zero outer blur halo).
- **KPI Metrics Bar**: Single unified `surface-1` strip divided by `1px solid #22252b` vertical hairlines (not 5 floating glowing cards).
- **Charts**: Primary candlestick canvas `520px` tall on `surface-1` (`#0f1012`) with `#0ecb81` up / `#f6465d` down candles, `rgba(255,255,255,0.04)` subtle gridlines, and locked left/right edges.
- **Typography**: Clean geometric sans (`Inter`) for all UI chrome and headings (weights `400`–`600`, tight negative tracking on display type). Monospace (`JetBrains Mono`, `tabular-nums`) strictly for tickers, prices, dates, metrics, and Python code.
