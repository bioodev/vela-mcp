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

#### Mode C — saved indicator by name

Use a named indicator from the built-in library or created with `manage_indicators`:

```json
{
  "ohlcv": [...],
  "symbol": "BTC/USDT", "timeframe": "4h",
  "indicatorName": "rsi"
}
```

Built-in indicators: `rsi`, `macd`, `bollinger`, `ema_cross`, `sma`, `atr`, `roc`, `squeeze`. Use `manage_indicators` with `action: "list"` to see all available names including custom ones.

Supported Pine Script functions: `ta.sma`, `ta.ema`, `ta.rsi`, `ta.macd`, `ta.atr`, `ta.bb`, `ta.stdev`, `ta.linreg`, `ta.tr`, `ta.highest`, `ta.lowest`, `ta.mom`, `ta.roc`, `ta.crossover`, `ta.crossunder`. Compilation is cached by source hash — same script twice costs < 1 ms.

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
| `theme` | `"dark"` (default), `"light"`, `"nord"`, `"monokai"`, `"solarized"`, `"midnight"`, or any custom name | Use `manage_themes` to create custom themes |
| `backgroundColor` / `textColor` / `gridColor` / `borderColor` | hex string | Override individual theme colors |
| `upColor` / `downColor` | hex string | Override candle/bar bullish/bearish colors |
| `showVolume` | `true` (default), `false` | Show/hide volume histogram |
| `candleType` | `"candlestick"` (default), `"bar"`, `"line"`, `"area"`, `"baseline"` | Standard charts only |
| `layout` | `"auto"` (default), `"single"`, `"dual"`, `"triple"` | `auto` uses dual when indicators are present; `triple` splits panel series across two panels |
| `priceScale` | `"normal"` (default), `"logarithmic"`, `"percentage"`, `"indexed100"` | Y-axis scale |
| `outputFormat` | `["html"]` (default) | Add `"png"` or `"jpg"` — requires `ENABLE_SCREENSHOTS=true` |
| `jpgQuality` | `0–100`, default `90` | Only with `"jpg"` |
| `width` / `height` | pixels, default `1920×1080` | Screenshot viewport only; HTML is always responsive |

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
  "renderTime": 4
}
```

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
| `squeeze` | Squeeze Momentum (LazyBear) with linear regression |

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
- Check supported functions: only the functions listed in Mode B are implemented. Unsupported calls are silently ignored and produce NaN series.
- Named colors, histogram/area styles and `hline()` are supported. See [Known limitations](#known-limitations) for what isn't.

### Custom theme or indicator not persisting

- Check that the server has write permission to `VELA_DATA_DIR` (default `./data/user`).
- `THEMES_PATH` / `INDICATORS_PATH`, if set, override the location of each file.
- Legacy `./themes.json` / `./indicators.json` in the working directory are migrated once into the data directory (see the server log).

### Multi-series Y-axis shows unwanted decimals

Add `priceFormat: { "type": "price", "precision": 0, "minMove": 1 }` to each series.

---

## Known limitations

- **Pine Script is a heuristic interpreter**, not a full Pine runtime. Only the functions listed in Mode B are evaluated.
  - Supported plot styles: `plot.style_histogram` / `style_columns` → histogram, `style_area` → area. Any other style renders as a line.
  - Colors: hex, `color.<name>`, `color.new(c, transp)` and `color.rgb(r, g, b)`. Transparency is ignored.
  - Per-bar colors only for simple conditions `var <op> number ? colorA : colorB` (e.g. `val > 0 ? color.lime : color.red`). Other conditional colors use the `else` branch.
  - `hline()` renders as a dashed price line on the indicator's first series.
- **GCS is not tested against a real bucket.** It needs `@google-cloud/storage`, which is not installed by default. S3 and R2 are tested against the local Garage.
- **Stateless transport**: one shared transport instance, so there are no MCP sessions and no server-initiated notifications.

---

## Extending

### Adding a new TA function

1. Implement it in `src/pine/compiler.ts` — pure TypeScript, inputs/outputs are `number[]`.
2. Add its call pattern (regex match + invocation) to `src/pine/runtime.ts`.
3. Optionally register the function name in `src/pine/analyzer.ts` under `dependencies`.

### Adding a new chart type

1. Add the type to `ChartConfig.chartType` in `src/types.ts`.
2. Add a render function in `src/renderer/html-renderer.ts` following the pattern of `renderYieldCurveChart`.
3. Add a Zod enum value in the `GenerateChartSchema` in `src/tools/generate-chart.ts`.
