# Referencia de herramientas

> Referencia detallada de las herramientas MCP, la resolución de problemas y las limitaciones conocidas. Está en inglés (texto conservado del README original). El resumen en español está en el [README](../README.md).

## Tools

### `generate_chart`

Generates a self-contained responsive HTML chart. The HTML fills `100dvw / 100dvh` and includes a built-in **PNG export button**.

#### Input modes

| Mode | Required fields | When to use |
|------|----------------|-------------|
| OHLCV + series (A) | `ohlcv` or `ohlcvText` + `series` | Candlestick chart with pre-calculated indicators |
| OHLCV + Pine Script (B) | `ohlcv` or `ohlcvText` + `pinetsCode` | Auto-execute any Pine Script v5 indicator inline |
| OHLCV + saved indicator (C) | `ohlcv` or `ohlcvText` + `indicatorName` | Run a named indicator from the store |
| Multi-series | `multiSeries` | Compare independent time series — no OHLCV needed |
| Yield curve | `chartType:"yield-curve"` + `pointData` | Bond/rate curves, duration (months) on X axis |
| Options chain | `chartType:"options"` + `pointData` | Strike price on X axis |

`symbol` and `timeframe` are purely cosmetic header labels — use anything: `"BTC/USDT"`, `"Monthly Revenue"`, `"Q1 2024"`.

#### OHLCV input

```json
{
  "symbol": "BTC/USDT",
  "timeframe": "4h",
  "ohlcv": [
    { "time": 1704067200, "open": 42800, "high": 43500, "low": 42600, "close": 43200, "volume": 1200 }
  ]
}
```

Or as CSV/TSV via `ohlcvText`. Delimiter auto-detected. Column aliases accepted:

| Field | Accepted names |
|-------|---------------|
| time | `time`, `timestamp`, `date`, `datetime`, `t`, `ts` |
| open | `open`, `o` |
| high | `high`, `h` |
| low | `low`, `l` |
| close | `close`, `c`, `price` |
| volume | `volume`, `vol`, `v` (optional) |

`time` accepts Unix seconds, Unix milliseconds (auto-converted), or ISO 8601 strings.

#### Mode A — pre-calculated series

```json
{
  "ohlcv": [...],
  "symbol": "BTC/USDT", "timeframe": "4h",
  "series": [
    { "name": "RSI", "data": [null, null, 62.4, 58.1], "type": "line", "position": "panel", "color": "#9c27b0" },
    { "name": "SMA 20", "data": [null, 47200, 47500, 47800], "type": "line", "position": "overlay" }
  ]
}
```

`data` must have the same length as `ohlcv`. Use `null` or `NaN` for warm-up period. `position`: `"overlay"` draws on the price chart, `"panel"` draws below in a separate panel. All panel series from a single indicator share the same panel automatically.

#### Mode B — Pine Script v5 inline

```json
{
  "ohlcv": [...],
  "symbol": "ETH/USDT", "timeframe": "1d",
  "pinetsCode": "//@version=5\nindicator(\"RSI\", overlay=false)\nrsi = ta.rsi(close, 14)\nplot(rsi, \"RSI\", color=color.purple)"
}
```

The code runs in vela-mcp's own interpreter of a Pine v5 subset, bar by bar (expressions, history `x[n]`, `var`/`:=`, ternaries, `if`/`else` blocks, tuples, `ta.*`, `math.*`, `plot`/`hline`/`fill`/`plotshape`/`bgcolor`/`barcolor`). Grammar, functions and differences with TradingView: [referencia-pine.md](referencia-pine.md).

`inputs` (modes B and C) overrides `input.*()` values by variable name or title: `"inputs": { "length": 21, "Factor": 2.5 }`. Unknown keys and wrong types are rejected.

#### Mode C — saved indicator by name

Use a named indicator from the built-in library or created with `manage_indicators`:

```json
{
  "ohlcv": [...],
  "symbol": "BTC/USDT", "timeframe": "4h",
  "indicatorName": "rsi"
}
```

Built-in indicators: `rsi`, `macd`, `bollinger`, `ema_cross`, `sma`, `atr`, `roc`, `squeeze`, and the gallery set `supertrend`, `ichimoku`, `macd_color`, `rsi_zonas`, `squeeze_momentum`, `vwap_bandas`, `emas_cruces`, `parabolic_sar`. Use `manage_indicators` with `action: "list"` to see all available names including custom ones.

Supported `ta.*` functions: `sma`, `ema`, `rma`, `wma`, `vwma`, `rsi`, `macd`, `stdev`, `bb`, `kc`, `atr`, `tr`, `highest`, `lowest`, `change`, `mom`, `roc`, `linreg`, `cci`, `stoch`, `dmi`, `supertrend`, `sar`, `vwap`, `crossover`, `crossunder`, `cross`, `valuewhen`, `barssince`, `cum`. Parsing is cached by source hash.

#### Multi-series (no OHLCV)

```json
{
  "symbol": "Inventory", "timeframe": "weekly",
  "multiSeries": [
    {
      "name": "Apples (kg)", "type": "area", "color": "#4caf50",
      "priceFormat": { "type": "price", "precision": 0, "minMove": 1 },
      "data": [{ "time": 1704067200, "value": 1200 }, { "time": 1704672000, "value": 980 }]
    },
    {
      "name": "Pears (kg)", "type": "line", "color": "#ff9800",
      "priceFormat": { "type": "price", "precision": 0, "minMove": 1 },
      "data": [{ "time": 1704067200, "value": 430 }, { "time": 1704672000, "value": 510 }]
    }
  ]
}
```

`priceFormat` controls Y-axis formatting: `precision: 0` for integers, `type: "volume"` for abbreviated (1K, 1M), `type: "percent"` for percentages.

Series `type`: `"line"` (default), `"area"`, `"histogram"`, `"baseline"`.

#### Drawings and trades

Standard (OHLCV) charts accept two extra arrays that draw analysis and trades on the price pane. Coordinates use **time** (same format as the candles: Unix seconds, Unix milliseconds or an ISO 8601 date) and **price**. Everything follows zoom, scroll and the theme colors, and the pane autoscales to include drawings and trade boxes in the visible range (except `hline`).

`drawings` (max 200):

| `type` | Fields | Rendering |
|--------|--------|-----------|
| `hline` | `price`, `label?`, `color?`, `style?` (`solid`/`dashed`/`dotted`), `width?` (1–10) | Native price line with the label on the line and the price on the axis |
| `trendline` | `from{time,price}`, `to{time,price}`, `extend?` (`none`/`right`/`both`), `label?`, `color?`, `style?`, `width?` | Line between two points (ray with `right`, infinite with `both`); label along the line |
| `rect` / `zone` | `from`, `to` (opposite corners), `label?`, `color?`, `fillOpacity?` (0–1, default 0.15), `extend?` (`none`/`right`) | Filled zone (supply/demand, range) under the candles |
| `fib` | `from` (level 1), `to` (level 0), `levels?` (default `[0, .236, .382, .5, .618, .786, 1]`, −10…10), `color?`, `extend?` | Retracement: level *L* is at `to.price − (to.price − from.price) · L`; each level shows `ratio (price)` |
| `label` / `note` | `time`, `price`, `text`, `color?` (background), `position?` (`above`/`below`/`at`) | Text box with a pointer to the point |
| `marker` | `time`, `shape?` (`arrowUp`/`arrowDown`/`circle`/`square`), `position?` (`above`/`below`/`at`), `price?`, `text?`, `color?` | Native series marker, snapped to the candle containing `time` |

`trades` (max 500):

| Field | Notes |
|-------|-------|
| `side` | `"long"` or `"short"` |
| `entry` | `{ time, price }`; `price > 0` |
| `exit?` | `{ time, price }`, strictly after `entry.time`. Omit for an open position |
| `stopLoss?` / `takeProfit?` | Must be on the correct side: long → SL below and TP above the entry; short → the opposite |
| `qty?` | Position size; enables absolute P&L |
| `label?` | Entry label (default `Long`/`Short`) |
| `bars?` | Box width in bars when there is no exit (default: up to the last candle) |

Each trade draws: native arrows on the entry and exit candles, an entry label (`Long 84.22 ×100` (`Largo 84,22 ×100` with the default `es` locale)), a **position box** from entry to exit with the TP zone (green) and the SL zone (red), TP/SL labels with their distance in %, `R:R 1:2.5` on the entry line and, when closed, a dashed entry→exit line colored by result with `Exit 99.04 · +17.60% · +1482.00 · +2.50R` (P&L in %, absolute with `qty`, R multiple with `stopLoss`). Labels that do not fit in a narrow box are hidden until you zoom in, and labels avoid overlapping each other. `options.tradeSummary: true` adds a card (placed in the corner with fewest candles) with trades, won/lost, win rate, total P&L (sum of % of closed trades; absolute when `qty` is given) and average R.

```json
{
  "symbol": "BTC/USDT", "timeframe": "1d",
  "ohlcv": [...],
  "drawings": [
    { "type": "hline", "price": 87.89, "label": "Resistance", "color": "#ef5350", "style": "dashed" },
    { "type": "trendline", "from": { "time": "2024-01-26", "price": 53.12 }, "to": { "time": "2024-04-27", "price": 58.18 }, "extend": "right", "label": "Uptrend" },
    { "type": "zone", "from": { "time": 1705881600, "price": 53.12 }, "to": { "time": 1706918400, "price": 56.31 }, "extend": "right", "label": "Demand", "color": "#26a69a" },
    { "type": "fib", "from": { "time": "2024-01-26", "price": 53.12 }, "to": { "time": "2024-03-21", "price": 87.89 }, "extend": "right" },
    { "type": "label", "time": "2024-03-21", "price": 87.89, "text": "Swing high", "position": "above" },
    { "type": "marker", "time": "2024-04-27", "shape": "arrowUp", "text": "Higher low" }
  ],
  "trades": [
    { "side": "long", "entry": { "time": "2024-02-02", "price": 84.22 }, "exit": { "time": "2024-02-15", "price": 99.04 },
      "stopLoss": 78.29, "takeProfit": 99.04, "qty": 100 },
    { "side": "short", "entry": { "time": "2024-03-27", "price": 116.21 }, "stopLoss": 121.09, "takeProfit": 106.45 }
  ],
  "options": { "theme": "vela-dark", "tradeSummary": true }
}
```

Errors are returned as `isError` with a clear message: SL/TP on the wrong side, exit not after entry, invalid times, a trade or `marker` outside the candle range, or drawings on non-OHLCV charts. Texts are limited to 80 characters (control and bidi characters are stripped) and are painted as plain canvas text, never as HTML.

#### Options

```json
{
  "options": {
    "theme": "dark",
    "candleType": "candlestick",
    "layout": "auto",
    "priceScale": "normal",
    "outputFormat": ["html"]
  }
}
```

| Option | Values | Notes |
|--------|--------|-------|
| `theme` | `"dark"` (default), `"light"`, `"nord"`, `"monokai"`, `"solarized"`, `"midnight"`, `"vela-dark"`, or any custom name | Use `manage_themes` to create custom themes |
| `backgroundColor` / `textColor` / `gridColor` / `borderColor` | hex string | Override individual theme colors |
| `upColor` / `downColor` | hex string | Override candle/bar bullish/bearish colors |
| `showVolume` | `true` (default), `false` | Show/hide volume histogram |
| `candleType` | `"candlestick"` (default), `"bar"`, `"line"`, `"area"`, `"baseline"` | Standard charts only |
| `layout` | `"auto"` (default), `"single"`, `"dual"`, `"triple"` | `auto` uses dual when indicators are present; `triple` splits panel series across two panels |
| `priceScale` | `"normal"` (default), `"logarithmic"`, `"percentage"`, `"indexed100"` | Y-axis scale |
| `outputFormat` | `["html"]` (default) | Add `"png"` or `"jpg"` — requires `ENABLE_SCREENSHOTS=true` |
| `jpgQuality` | `0–100`, default `90` | Only with `"jpg"` |
| `width` / `height` | pixels, default `1920×1080` | Screenshot viewport only; HTML is always responsive |
| `locale` | `"es"` (default), `"en"` | Language of the texts the system generates and number format. Translates the trade summary card, `Exit`/`Entry` labels, default `Long`/`Short` names, Fibonacci levels, the download button and the yield-curve/options badges. Does **not** translate text you pass (`label`, `text`, titles, series names). Decimal separator: comma in `es` (`1234,56`), point in `en`; no thousands separator. The same format is used on the price axis (`localization.priceFormatter`) and in labels, so axis and labels read alike; the time axis uses `es-ES` / `en-US` (month names). Any other value returns an error: `options.locale must be "es" or "en"` |
| `tradeSummary` | `true`, `false` (default) | With `trades`: summary card (trades, won/lost, win rate, total P&L, average R) |

#### Response

```json
{
  "chartId": "uuid",
  "html": "<full self-contained HTML>",
  "imageUrl": "only if screenshot was requested",
  "indicatorName": "RSI  — only in Modes B and C",
  "plots": ["RSI"],
  "signals": [
    { "time": 1704484800, "type": "BUY", "indicator": "RSI", "reason": "RSI crossed above 30", "price": 49400, "strength": 0.7 }
  ],
  "parseInfo": "Parsed 120 rows from CSV (2 skipped)  — only when ohlcvText is used",
  "trades": [
    { "side": "long", "outcome": "win", "rr": 2.5, "tpPct": 17.6, "slPct": 7.04, "pnlPct": 17.6, "pnlAbs": 1482, "rMultiple": 2.5 }
  ],
  "tradeSummary": { "trades": 2, "closed": 2, "open": 0, "winners": 1, "losers": 1, "breakeven": 0, "winRate": 50, "totalPnlPct": 13.4, "totalPnlAbs": 994, "avgR": 0.75 },
  "renderTime": 4
}
```

`trades` and `tradeSummary` appear only when `trades` is given (`outcome`: `win`, `loss`, `breakeven` or `open`; fields are `null` when they do not apply).

`html` is a complete standalone file — save as `.html` and open in any browser. No server needed.

---

### `analyze_pine_code`

Analyzes Pine Script v5 code without executing it. Returns indicator metadata.

```json
{ "pinetsCode": "//@version=5\nindicator(\"RSI\")\nrsi = ta.rsi(close, 14)\nplot(rsi)" }
```

Returns: indicator name, category (`momentum`/`trend`/`volatility`/`volume`), complexity, list of plots, inputs, dependencies, and any validation errors.

---

### `manage_themes`

Create, update, list, get, or delete named color themes. Built-in themes are read-only. Default themes (`data/defaults/themes.json`) can be overridden but not deleted. Custom themes persist to `$VELA_DATA_DIR/themes.json` (default `./data/user/`).

#### Actions

**`list`** — show all available themes

```json
{ "action": "list" }
```

Returns a summary table and a full map of theme objects with `builtin: true/false`.

**`get`** — retrieve the color values for a specific theme

```json
{ "action": "get", "name": "nord" }
```

**`upsert`** — create or update a custom theme

```json
{
  "action": "upsert",
  "name": "crypto-neon",
  "theme": {
    "background": "#0a0a1a",
    "text": "#e0e0ff",
    "grid": "#1a1a2e",
    "border": "#2a2a4e",
    "up": "#00ff88",
    "down": "#ff0055"
  }
}
```

All six fields are required. Use this theme in `generate_chart` via `options.theme: "crypto-neon"`.

**`delete`** — remove a custom theme

```json
{ "action": "delete", "name": "crypto-neon" }
```

#### Built-in themes

| Name | Background | Up color | Down color |
|------|-----------|----------|------------|
| `dark` | `#131722` | `#26a69a` | `#ef5350` |
| `light` | `#ffffff` | `#26a69a` | `#ef5350` |
| `nord` | `#2e3440` | `#a3be8c` | `#bf616a` |
| `monokai` | `#272822` | `#a6e22e` | `#f92672` |
| `solarized` | `#002b36` | `#859900` | `#dc322f` |
| `midnight` | `#0d1117` | `#3fb950` | `#f85149` |
| `vela-dark` | `#0b0e14` | `#26a69a` | `#ef5350` |

---

### `manage_indicators`

Create, update, list, get, or delete named Pine Script v5 indicators. Built-in indicators are read-only. Default indicators (`data/defaults/indicators.json`) can be overridden but not deleted. Custom indicators persist to `$VELA_DATA_DIR/indicators.json` (default `./data/user/`).

Once saved, use an indicator by name in `generate_chart` via the `indicatorName` field instead of repeating the full code.

#### Actions

**`list`** — show all available indicators

```json
{ "action": "list" }
```

Returns a summary table and a map of `{ description, builtin }` per indicator.

**`get`** — retrieve the full Pine Script code for an indicator

```json
{ "action": "get", "name": "squeeze" }
```

**`upsert`** — create or update a custom indicator

```json
{
  "action": "upsert",
  "name": "rsi_macd_combo",
  "description": "RSI (14) + MACD scaled to confirm momentum",
  "code": "//@version=5\nindicator(\"RSI+MACD\", overlay=false)\nrsi = ta.rsi(close, 14)\n[macd, signal, hist] = ta.macd(close, 12, 26, 9)\nplot(rsi, \"RSI\", color=color.purple)\nplot(macd * 2, \"MACD scaled\", color=color.blue)"
}
```

**`delete`** — remove a custom indicator

```json
{ "action": "delete", "name": "rsi_macd_combo" }
```

#### Built-in indicators

| Name | Description |
|------|-------------|
| `rsi` | Relative Strength Index (14) with overbought/oversold levels |
| `macd` | MACD (12,26,9) with signal line and histogram |
| `bollinger` | Bollinger Bands (20, 2σ) overlay |
| `ema_cross` | EMA 20/50 crossover overlay |
| `sma` | Simple Moving Average (20) overlay |
| `atr` | Average True Range (14) with its own SMA |
| `roc` | Rate of Change (14) in percentage |
| `squeeze` | Squeeze Momentum with linear regression |
| `supertrend` | Supertrend (10, 3): green/red line by direction, fill towards price, flip arrows |
| `ichimoku` | Ichimoku Kinko Hyo (9, 26, 52): Tenkan, Kijun, Chikou and cloud displaced 26 bars |
| `macd_color` | MACD (12, 26, 9) with 4-colour histogram and marked crosses |
| `rsi_zonas` | RSI (14) with shaded 30–70 band and zone colours |
| `squeeze_momentum` | Bollinger inside Keltner: 4-colour momentum histogram and squeeze dots |
| `vwap_bandas` | Daily VWAP with ±1σ/±2σ bands (needs intraday data) |
| `emas_cruces` | EMAs 9/21/50/200 with golden and death crosses |
| `parabolic_sar` | Parabolic SAR dots with flip marks |

---
## Troubleshooting

### Server won't start — port in use

```bash
PORT=3101 pnpm dev
```

### Screenshots not working

1. Check `ENABLE_SCREENSHOTS=true` in `.env`.
2. `Could not find Chrome (ver. …)`: pnpm skips Puppeteer's postinstall download by default. Either set `PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome` (or `chromium-browser`), or run `pnpm exec puppeteer browsers install chrome`.
3. Chrome now runs with its sandbox enabled. If it fails to start (running as root, some containers), set `PUPPETEER_NO_SANDBOX=true` (weakens isolation; see the security audit).

### Screenshot upload fails

- `… is required when STORAGE_BACKEND=…`: a required variable for that backend is missing (see [README, section Configuración](../README.md#configuración)).
- `Authorization header malformed, unexpected scope …/auto/…` against Garage/MinIO: the server's region doesn't match. The bundled Garage uses `auto`, so set `AWS_REGION=auto`.
- `imageUrl` returns 403: the `*_PUBLIC_URL` bucket isn't public. Leave it empty to get signed URLs.
- Garage not responding: run `pnpm storage:up` again, or check `docker compose logs garage`.

### Pine Script indicator not rendering

- Code must start with `//@version=5`.
- Must include `indicator()` and at least one `plot()`.
- Use `analyze_pine_code` first to validate the script and see errors before running `generate_chart`.
- Unknown identifiers or functions are rejected with `Línea N: …` (they are never ignored silently). The whitelist is in [referencia-pine.md](referencia-pine.md).
- Indentation of `if`/`else` blocks must be consistent (4 spaces recommended).
- `vwap_bandas` resets every UTC day: on daily bars every bar is a new session, so it needs intraday data.

### Custom theme or indicator not persisting

- Check that the server has write permission to `VELA_DATA_DIR` (default `./data/user`).
- `THEMES_PATH` / `INDICATORS_PATH`, if set, override the location of each file.
- Legacy `./themes.json` / `./indicators.json` in the working directory are migrated once into the data directory (see the server log).

### Multi-series Y-axis shows unwanted decimals

Add `priceFormat: { "type": "price", "precision": 0, "minMove": 1 }` to each series.

---

## Known limitations

- **Pine Script is a subset**, not the TradingView runtime: no user functions, loops, `switch`, arrays/matrices, `request.*`, strategies or drawings (`line`, `label`, `box`, `table`). See [referencia-pine.md](referencia-pine.md#diferencias-con-pine-real).
- **GCS is not tested against a real bucket.** It needs `@google-cloud/storage`, which is not installed by default. S3 and R2 are tested against the local Garage.
- **Drawings are static**: they are drawn from the tool input and cannot be moved or edited in the browser. Pine drawing objects (`line.new`, `box.new`, `label.new`) are not supported yet; use `drawings` instead.
- **Stateless transport**: one shared transport instance, so there are no MCP sessions and no server-initiated notifications.

---

## Extending

### Adding a new TA function

1. Implement an incremental class in `src/pine/ta.ts` (one `next(...)` call per bar, own state per call site).
2. Register it in the `FUNCS` table of `src/pine/interp.ts` with its parameter names (positional order), required count and tuple arity if any.
3. Add a test in `tests/pine.test.ts` against a reference formula and run `pnpm test`.

### Adding a new chart type

1. Add the type to `ChartConfig.chartType` in `src/types.ts`.
2. Add a render function in `src/renderer/html-renderer.ts` following the pattern of `renderYieldCurveChart`.
3. Add a Zod enum value in the `GenerateChartSchema` in `src/tools/generate-chart.ts`.
