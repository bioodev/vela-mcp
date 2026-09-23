# chart-mcp-server

MCP server for generating self-contained HTML charts powered by TradingView Lightweight Charts v5.

Works for **any numeric data** — OHLCV candlestick charts, multi-series comparisons, yield curves, options chains, product quantities, sensor readings, revenue data, or anything else with numbers over time.

---

## Prerequisites

- Node.js **22.9+** (scripts use `--env-file-if-exists` to load `.env`)
- pnpm
- Chrome/Chromium — only if you enable PNG/JPG screenshots
- Docker — only to run the local S3 storage (Garage)

## Setup

```bash
cp .env.example .env
pnpm install
pnpm dev          # development (tsx watch)
pnpm start        # production-like (tsx, no watch)
pnpm build        # compile to dist/
pnpm prod         # run compiled build
```

Server starts on `http://localhost:3100` by default. All scripts load `.env` automatically if it exists.

## Testing

```bash
pnpm typecheck    # tsc --noEmit
pnpm start        # in one terminal
pnpm smoke        # in another — end-to-end test against the running server
```

`scripts/smoke-test.mjs` calls every tool over MCP: all input modes (A/B/C, CSV, multi-series, yield curve, options), every built-in indicator, validation errors, and the full CRUD of themes and indicators (test entries are deleted afterwards).

| Variable | Effect |
|----------|--------|
| `MCP_URL` | Target endpoint (default `http://localhost:$PORT/mcp`) |
| `SMOKE_OUT=./out` | Save every generated HTML to that folder for visual inspection |
| `SMOKE_SCREENSHOT=true` | Also test PNG capture (server needs `ENABLE_SCREENSHOTS=true`) |

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3100` | HTTP port |
| `THEMES_PATH` | `./themes.json` | Path to custom themes persistence file |
| `INDICATORS_PATH` | `./indicators.json` | Path to custom indicators persistence file |
| `ENABLE_SCREENSHOTS` | `false` (`.env.example`: `true`) | Enable PNG/JPG capture via Puppeteer |
| `PUPPETEER_EXECUTABLE_PATH` | — | Path to Chrome/Chromium binary. Required unless Puppeteer's own Chrome was downloaded |
| `PUPPETEER_TIMEOUT` | `30000` | Screenshot timeout in ms |
| `STORAGE_BACKEND` | `local` (`.env.example`: `s3`) | Where to save screenshots: `local`, `s3`, `r2`, `gcs` |
| `STORAGE_PATH` | `./charts` | Local screenshot directory (`local`) |
| `STORAGE_URL_EXPIRES_IN` | `3600` | Lifetime in seconds of signed URLs (cloud backends without a public URL) |

Cloud backend variables are listed in the next section and in `.env.example`.

## Screenshot storage

Screenshots are saved under `charts/<chartId>.<png|jpg>`. `imageUrl` in the response is the local path (`local`) or a URL (cloud). For cloud backends, the URL is `<PUBLIC_URL>/charts/<file>` when a public URL is configured, otherwise a **signed URL** valid for `STORAGE_URL_EXPIRES_IN` seconds.

Cloud storage goes through [files-sdk](https://files-sdk.dev) v2. S3 and R2 use its `fetch` engine (SigV4 via `aws4fetch`), so no AWS SDK install is needed.

| Backend | Required | Optional |
|---------|----------|----------|
| `s3` (AWS, Garage, MinIO, Tigris…) | `S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | `S3_ENDPOINT` (default `https://s3.$AWS_REGION.amazonaws.com`), `AWS_REGION` (default `us-east-1`), `S3_FORCE_PATH_STYLE=true` (needed for Garage/MinIO), `S3_PUBLIC_URL` |
| `r2` | `R2_BUCKET_NAME`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | `R2_PUBLIC_URL` (r2.dev or custom domain), `R2_ENDPOINT` (jurisdiction buckets, or a local S3 instead of `R2_ACCOUNT_ID`) |
| `gcs` | `GCS_BUCKET` + `pnpm add @google-cloud/storage` | `GCS_PROJECT_ID`, `GCS_KEY_FILE` (otherwise Application Default Credentials), `GCS_PUBLIC_URL` |

A `*_PUBLIC_URL` only works if the bucket (or a CDN in front of it) allows anonymous reads. Leave it empty to get signed URLs.

### Local S3 with Garage (docker compose)

`docker-compose.yml` runs a single-node [Garage](https://garagehq.deuxfleurs.fr) on `http://localhost:3900`. The S3 values in `.env.example` already point to it.

```bash
pnpm storage:up     # docker compose up -d + scripts/garage-init.sh
```

`scripts/garage-init.sh` is idempotent. It assigns the node layout, creates the `charts` bucket and imports a fixed development key, then prints the variables for `.env`. `.env.example` ships with screenshots enabled and `STORAGE_BACKEND=s3` pointing to this Garage, so `cp .env.example .env` is enough. Adjust `PUPPETEER_EXECUTABLE_PATH` if Chrome lives elsewhere. For HTML-only output without Docker or Chrome, set `ENABLE_SCREENSHOTS=false`.

```bash
pnpm storage:down   # stop (data persists in the garage-meta / garage-data volumes)
docker compose down -v   # stop and wipe the data
```

Garage is configured with region `auto`, the region R2 signs with. So the same instance can test `STORAGE_BACKEND=r2`: set `R2_ENDPOINT=http://localhost:3900` and the same key and bucket in the `R2_*` variables. The development secrets in `docker-compose.yml` and `.env.example` are for local use only.

## MCP endpoint

```
POST http://localhost:3100/mcp
GET  http://localhost:3100/health
```

The server uses stateless HTTP Streamable transport (MCP SDK v2). No persistent sessions.

### Connecting from Claude Desktop or another MCP client

```json
{
  "mcpServers": {
    "chart-mcp-server": {
      "url": "http://localhost:3100/mcp"
    }
  }
}
```

---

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

Create, update, list, get, or delete named color themes. Built-in themes are read-only. Custom themes persist to `themes.json`.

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

Create, update, list, get, or delete named Pine Script v5 indicators. Built-in indicators are read-only. Custom indicators persist to `indicators.json`.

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

## Architecture

```
src/
├── server.ts               # Entry point — Hono + MCP transport, tool/prompt registration
├── types.ts                # Shared TypeScript interfaces
├── themes.ts               # Theme store: 6 built-ins + custom persistence (themes.json)
├── indicators.ts           # Indicator store: 8 built-ins + custom persistence (indicators.json)
├── tools/
│   ├── generate-chart.ts   # generate_chart tool (Zod schema + handler)
│   ├── analyze-pine.ts     # analyze_pine_code tool
│   ├── manage-themes.ts    # manage_themes tool
│   └── manage-indicators.ts # manage_indicators tool
├── renderer/
│   └── html-renderer.ts    # Builds the HTML string for all chart types
├── pine/
│   ├── parser.ts           # Pine Script AST parser
│   ├── analyzer.ts         # Metadata extraction from AST
│   ├── compiler.ts         # TA functions: sma, ema, rsi, macd, bb, atr, stdev,
│   │                       #   linreg, trueRange, arraySubtract, mom, roc, highest, lowest
│   ├── runtime.ts          # Executes compiled indicator against OHLCV data
│   └── colors.ts           # Pine colors / plot styles → chart colors & series types
├── utils/
│   └── ohlcv-parser.ts     # CSV/TSV text parser
├── screenshot/
│   └── puppeteer.ts        # Browser singleton + screenshot capture
└── storage/
    └── files-sdk.ts        # Save screenshots: local disk, S3, R2, GCS (files-sdk v2)

scripts/smoke-test.mjs      # End-to-end test against a running server (pnpm smoke)
scripts/garage-init.sh      # Initializes the local Garage (layout, bucket, dev key)
docker-compose.yml          # Local S3-compatible storage (Garage)
docker/garage/garage.toml   # Garage config for local development
examples/                   # Sample generated HTML charts (open in a browser)
docs/architecture.md        # Technical design notes (Spanish)
themes.json                 # Custom themes store (created/updated by manage_themes)
indicators.json             # Custom indicators store (created/updated by manage_indicators)
```

### Key design decisions

- **Stateless transport** — Each MCP request is independent; no server-side session state (`sessionIdGenerator: undefined`).
- **Pure Pine Script interpreter** — Execution uses pre-implemented TA functions called directly from the runtime. No dynamic code evaluation (`eval`-free).
- **Compilation cache** — Pine scripts are cached in memory by SHA-256 of their source. Same script twice costs < 1 ms on the second call.
- **All panel series share one panel** — When auto-layout is used, all series from a single indicator (e.g. MACD line + signal + histogram) are rendered together in the same panel. Use `layout: "triple"` to explicitly split panel series across two panels.
- **`autoSize: true`** — Charts fill their CSS container. `width`/`height` only affect the Puppeteer viewport for screenshots.
- **Puppeteer lazy init** — Browser starts on first screenshot request and shuts down after 5 minutes of idle.
- **Persistent stores** — Themes and indicators survive server restarts via JSON files on disk. The paths are configurable via `THEMES_PATH` and `INDICATORS_PATH` env vars.

---

## Troubleshooting

### Server won't start — port in use

```bash
PORT=3101 pnpm dev
```

### Screenshots not working

1. Check `ENABLE_SCREENSHOTS=true` in `.env`.
2. `Could not find Chrome (ver. …)`: pnpm skips Puppeteer's postinstall download by default. Either set `PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome` (or `chromium-browser`), or run `pnpm exec puppeteer browsers install chrome`.
3. On headless Linux, Chrome may need `--no-sandbox`. This is handled automatically.

### Screenshot upload fails

- `… is required when STORAGE_BACKEND=…`: a required variable for that backend is missing (see [Screenshot storage](#screenshot-storage)).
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

- Check that the server has write permission to `THEMES_PATH` / `INDICATORS_PATH`.
- Both default to the current working directory (`./themes.json`, `./indicators.json`).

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
