import { McpServer } from '@modelcontextprotocol/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { hostHeaderValidation } from '@modelcontextprotocol/hono';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { timingSafeEqual, createHash } from 'node:crypto';
import { serve } from '@hono/node-server';
import { registerGenerateChart } from './tools/generate-chart.js';
import { registerAnalyzePine } from './tools/analyze-pine.js';
import { registerManageThemes } from './tools/manage-themes.js';
import { registerManageIndicators } from './tools/manage-indicators.js';

const PORT = parseInt(process.env.PORT ?? '3100', 10);
// Seguridad: por defecto solo loopback. Para exponer en red hay que fijar HOST y MCP_AUTH_TOKEN.
const HOST = process.env.HOST || '127.0.0.1';
const AUTH_TOKEN = process.env.MCP_AUTH_TOKEN || '';
const MAX_BODY_BYTES = parseInt(process.env.MAX_BODY_BYTES ?? String(10 * 1024 * 1024), 10);
const csv = (v: string | undefined) => (v ?? '').split(',').map(x => x.trim()).filter(Boolean);
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1', '[::1]'];
const isLoopback = LOOPBACK_HOSTS.includes(HOST);

const VERSION = '1.0.0';

const server = new McpServer({
  name: 'vela-mcp',
  version: VERSION,
});

registerGenerateChart(server);
registerAnalyzePine(server);
registerManageThemes(server);
registerManageIndicators(server);

server.registerPrompt(
  'how-to-generate-chart',
  {
    title: 'How to generate a chart',
    description: 'Step-by-step guide explaining the two modes for generating charts and the expected data format.',
  },
  () => ({
    messages: [
      {
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `How do I use the vela-mcp to generate a financial chart?`,
        },
      },
      {
        role: 'assistant' as const,
        content: {
          type: 'text' as const,
          text: `# vela-mcp — Usage Guide

## Tools

| Tool | Purpose |
|------|---------|
| \`generate_chart\` | Generate a self-contained responsive HTML chart (+ optional PNG/JPG) |
| \`analyze_pine_code\` | Validate Pine Script v5 and extract metadata without executing |
| \`manage_indicators\` | List, get, create, update, or delete named Pine Script v5 indicators |
| \`manage_themes\` | List, get, create, update, or delete named chart color themes |

**This is a general-purpose chart generator, not just for financial data.**
Use it for any numeric data: product quantities, temperatures, revenue, sensor readings,
population statistics, sports results, survey data — anything with numbers over time or another axis.

The HTML output fills 100% of the browser window (\`100dvw / 100dvh\`) and includes a built-in **PNG export button** in the header.

The \`symbol\` and \`timeframe\` fields are just header labels — put anything descriptive there:
\`"Monthly Revenue"\`, \`"Server Room A"\`, \`"Population Growth"\`, \`"Q1 2024"\`.

---

## Input modes at a glance

| Mode | Required fields | Use case |
|------|----------------|----------|
| OHLCV + series (A) | \`ohlcv\` or \`ohlcvText\` + \`series\` | Candlestick chart with pre-calculated overlays/panels |
| OHLCV + Pine Script (B) | \`ohlcv\` or \`ohlcvText\` + \`pinetsCode\` | Execute any Pine Script v5 indicator inline |
| OHLCV + saved indicator (C) | \`ohlcv\` or \`ohlcvText\` + \`indicatorName\` | Run a named indicator by name — fastest option |
| Multi-series | \`multiSeries\` | Compare independent time series — no OHLCV needed |
| Yield curve | \`chartType:"yield-curve"\` + \`pointData\` | Bond/rate curves, duration on X axis |
| Options chain | \`chartType:"options"\` + \`pointData\` | Strike price on X axis |

**Mode C is the preferred option** when using recurring indicators — reference by name instead of repeating code. Use \`manage_indicators\` to see what's available.

---

## OHLCV input (Modes A, B, C)

### JSON array (\`ohlcv\`)

\`\`\`json
{
  "ohlcv": [
    { "time": 1704067200, "open": 42800, "high": 43500, "low": 42600, "close": 43200, "volume": 1200 },
    { "time": 1704081600, "open": 43200, "high": 44100, "low": 43000, "close": 43800 }
  ],
  "symbol": "BTC/USDT",
  "timeframe": "4h"
}
\`\`\`

- \`time\`: Unix timestamp in seconds (\`1704067200\` = 2024-01-01 00:00 UTC). Sort ascending.
- \`volume\`: optional.
- Recommended 30+ candles for indicators with warm-up periods.

### CSV / TSV string (\`ohlcvText\`)

\`\`\`
time,open,high,low,close,volume
1704067200,42800,43500,42600,43200,1200
1704081600,43200,44100,43000,43800,1500
\`\`\`

- Delimiter auto-detected: comma, tab, or semicolon.
- Header required. Aliases: time(\`time/timestamp/date/datetime/t/ts\`) | open(\`open/o\`) | high(\`high/h\`) | low(\`low/l\`) | close(\`close/c/price\`) | volume(\`volume/vol/v\`).
- \`time\` accepts Unix seconds, Unix milliseconds (auto-converted), or ISO 8601 strings.
- Rows with invalid values are skipped; count reported in \`parseInfo\` response field.

---

## Mode A — Pre-calculated series

\`\`\`json
{
  "ohlcv": [...],
  "symbol": "BTC/USDT",
  "timeframe": "4h",
  "series": [
    { "name": "RSI", "data": [null, null, 62.4, 58.1, 71.3], "type": "line", "position": "panel", "color": "#9c27b0" },
    { "name": "SMA 20", "data": [null, 47200, 47500, 47800, 48100], "type": "line", "position": "overlay" }
  ]
}
\`\`\`

- \`data\` must have the **same length** as \`ohlcv\`. Use \`NaN\` or \`null\` for warm-up period.
- \`position: "overlay"\` draws on the price chart. \`"panel"\` draws in a separate panel below.
- \`type\`: \`"line"\` (default), \`"area"\`, \`"histogram"\`, \`"baseline"\`.

---

## Mode B — Pine Script v5 inline

\`\`\`json
{
  "ohlcv": [...],
  "symbol": "ETH/USDT",
  "timeframe": "1d",
  "pinetsCode": "//@version=5\\nindicator(\\"RSI\\", overlay=false)\\nrsi = ta.rsi(close, 14)\\nplot(rsi, \\"RSI\\", color=color.purple)"
}
\`\`\`

- Must start with \`//@version=5\`, include \`indicator()\` and at least one output (\`plot()\`, \`plotshape()\`…).
- Real interpreter of a Pine v5 subset, evaluated bar by bar: arithmetic, comparisons, \`and/or/not\`, ternaries,
  history \`x[n]\`, \`na\`/\`nz()\`, \`var\` + \`:=\`, tuples \`[a, b] = f()\`, \`if/else\` blocks (4-space indent).
- Not supported: user functions (\`=>\`), loops, \`switch\`, arrays, \`request.*\`, strategies, drawings (line/label/box).
- \`inputs\` overrides \`input.*()\` values by variable name or title, e.g. \`"inputs": { "length": 21 }\`.
- Errors come back with the line number. Use \`analyze_pine_code\` first to validate.

**Functions (whitelist):**

| Group | Functions |
|-------|-----------|
| \`ta.*\` | sma, ema, rma, wma, vwma, rsi, macd → [macd, signal, hist], stdev, bb → [middle, upper, lower], kc → [middle, upper, lower], atr, tr, highest, lowest, change, mom, roc, linreg, cci, stoch, dmi → [+DI, −DI, ADX], supertrend → [line, direction], sar, vwap (→ [vwap, upper, lower] with stdev_mult), crossover, crossunder, cross, valuewhen, barssince, cum |
| \`math.*\` | abs, max, min, avg, sum, sqrt, pow, log, log10, exp, round, floor, ceil, sign, pi, e |
| other | na, nz, fixnan, int, float, str.tostring, timeframe.change, color.new, color.rgb, color.from_gradient, input.int/float/bool/string/source/color |
| outputs | plot (style line/stepline/histogram/columns/circles/cross/area, color per bar, linewidth, offset), hline, fill (two plots or two hlines, color per bar), plotshape, bgcolor, barcolor |

Full reference: docs/referencia-pine.md in the repository.

---

## Mode C — Saved indicator by name

\`\`\`json
{
  "ohlcv": [...],
  "symbol": "BTC/USDT",
  "timeframe": "4h",
  "indicatorName": "rsi"
}
\`\`\`

Use \`manage_indicators\` with \`action: "list"\` to see all available names.

**Built-in indicators:**

| Name | Description |
|------|-------------|
| \`rsi\` | RSI (14) with 30/50/70 levels |
| \`macd\` | MACD (12,26,9) — line, signal, histogram |
| \`bollinger\` | Bollinger Bands (20, 2σ) overlay |
| \`ema_cross\` | EMA 20/50 crossover overlay |
| \`sma\` | Simple Moving Average (20) overlay |
| \`atr\` | ATR (14) with SMA |
| \`roc\` | Rate of Change (14) in % |
| \`squeeze\` | Squeeze Momentum with linreg |
| \`supertrend\` | Supertrend (10, 3) with trend fill and flip arrows |
| \`ichimoku\` | Ichimoku Kinko Hyo (9, 26, 52) with displaced cloud |
| \`macd_color\` | MACD with 4-colour histogram and marked crosses |
| \`rsi_zonas\` | RSI with shaded 30–70 band and zone colours |
| \`squeeze_momentum\` | Squeeze Momentum (Bollinger inside Keltner) with squeeze dots |
| \`vwap_bandas\` | Daily VWAP with ±1σ/±2σ bands (intraday data) |
| \`emas_cruces\` | EMAs 9/21/50/200 with golden/death crosses |
| \`parabolic_sar\` | Parabolic SAR dots with flip marks |

Custom indicators saved with \`manage_indicators upsert\` are equally available by name.

---

## Multi-series comparison

Compare independent numeric series — prices, quantities, metrics, sensor readings — without OHLCV.

\`\`\`json
{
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
  ],
  "symbol": "Inventory", "timeframe": "weekly"
}
\`\`\`

- Each series has its own \`{time, value}\` array — timestamps do not need to align.
- \`time\`: Unix seconds or ISO 8601 string.
- \`type\`: \`"line"\` (default), \`"area"\`, \`"histogram"\`, \`"baseline"\`.
- \`priceFormat\`: controls Y-axis and tooltip formatting.
  - Omit → default price format (2 decimals).
  - \`{ type: "price", precision: 0, minMove: 1 }\` → integers (product counts, units).
  - \`{ type: "volume" }\` → abbreviated (1K, 1M).
  - \`{ type: "percent" }\` → shown as %.

---

## Specialty chart types

### yield-curve — duration in months on X axis

\`\`\`json
{
  "chartType": "yield-curve",
  "pointData": [
    { "time": 1,   "value": 4.9 }, { "time": 3,   "value": 5.1 },
    { "time": 6,   "value": 5.3 }, { "time": 12,  "value": 5.4 },
    { "time": 24,  "value": 5.1 }, { "time": 60,  "value": 4.7 },
    { "time": 120, "value": 4.5 }, { "time": 360, "value": 4.3 }
  ],
  "symbol": "US Treasury", "timeframe": "spot"
}
\`\`\`

### options — strike price on X axis

\`\`\`json
{
  "chartType": "options",
  "pointData": [
    { "time": 45000, "value": 0.55 }, { "time": 47500, "value": 0.42 },
    { "time": 50000, "value": 0.30 }, { "time": 52500, "value": 0.20 },
    { "time": 55000, "value": 0.12 }
  ],
  "symbol": "BTC options", "timeframe": "expiry 30d"
}
\`\`\`

---

## Options

\`\`\`json
{
  "options": {
    "theme": "dark",
    "candleType": "candlestick",
    "layout": "auto",
    "priceScale": "normal",
    "outputFormat": ["html"],
    "width": 1920,
    "height": 1080
  }
}
\`\`\`

| Option | Values | Notes |
|--------|--------|-------|
| \`theme\` | \`"dark"\` (default), \`"light"\`, \`"nord"\`, \`"monokai"\`, \`"solarized"\`, \`"midnight"\`, \`"vela-dark"\`, or any custom name | Use \`manage_themes\` to list/create themes |
| \`backgroundColor\` / \`textColor\` / \`gridColor\` / \`borderColor\` | hex string | Override individual theme colors |
| \`upColor\` / \`downColor\` | hex string | Override candle/bar bullish/bearish colors |
| \`showVolume\` | \`true\` (default), \`false\` | Show/hide volume histogram |
| \`candleType\` | \`"candlestick"\` (default), \`"bar"\`, \`"line"\`, \`"area"\`, \`"baseline"\` | Standard charts only |
| \`layout\` | \`"auto"\` (default), \`"single"\`, \`"dual"\`, \`"triple"\` | auto uses dual when indicators present; triple splits panel series across two panels |
| \`priceScale\` | \`"normal"\` (default), \`"logarithmic"\`, \`"percentage"\`, \`"indexed100"\` | Y-axis scale mode |
| \`outputFormat\` | \`["html"]\` (default), add \`"png"\`/\`"jpg"\` | Screenshots require \`ENABLE_SCREENSHOTS=true\` |
| \`jpgQuality\` | 0–100, default 90 | Only with \`"jpg"\` format |
| \`width\` / \`height\` | pixels, default 1920×1080 | Only affects screenshot viewport; HTML is always responsive |

---

## manage_themes

Create and reuse color themes across charts.

\`\`\`json
{ "action": "list" }
{ "action": "get", "name": "nord" }
{ "action": "upsert", "name": "my-theme", "theme": { "background": "#0a0a1a", "text": "#e0e0ff", "grid": "#1a1a2e", "border": "#2a2a4e", "up": "#00ff88", "down": "#ff0055" } }
{ "action": "delete", "name": "my-theme" }
\`\`\`

Built-in themes (read-only): \`dark\`, \`light\`, \`nord\`, \`monokai\`, \`solarized\`, \`midnight\`, \`vela-dark\`.
Custom themes are persisted to disk and immediately usable in \`generate_chart\` via \`options.theme\`.

---

## manage_indicators

Save and reuse Pine Script v5 indicators by name.

\`\`\`json
{ "action": "list" }
{ "action": "get", "name": "squeeze" }
{ "action": "upsert", "name": "my_indicator", "description": "...", "code": "//@version=5\\n..." }
{ "action": "delete", "name": "my_indicator" }
\`\`\`

Built-in indicators (read-only): \`rsi\`, \`macd\`, \`bollinger\`, \`ema_cross\`, \`sma\`, \`atr\`, \`roc\`, \`squeeze\`.
Custom indicators are persisted to disk and immediately usable in \`generate_chart\` via \`indicatorName\`.

---

## Response

\`\`\`json
{
  "chartId": "uuid",
  "html": "<full self-contained HTML string>",
  "imageUrl": "only if screenshot was requested",
  "indicatorName": "RSI — in Modes B and C",
  "plots": ["RSI"],
  "signals": [
    { "time": 1704484800, "type": "BUY", "indicator": "RSI", "reason": "RSI crossed above 30 (oversold)", "price": 49400, "strength": 0.7 }
  ],
  "parseInfo": "Parsed 120 rows from CSV (2 rows skipped) — only when ohlcvText is used",
  "renderTime": 4
}
\`\`\`

The \`html\` field is a complete standalone file — save as \`.html\` and open in any browser. No server needed. The chart fills the full browser window and has a built-in PNG export button.`,
        },
      },
    ],
  }),
);

if (!isLoopback && !AUTH_TOKEN) {
  console.error(`HOST=${HOST} expone el servidor en red: define MCP_AUTH_TOKEN (o usa HOST=127.0.0.1). Abortando.`);
  process.exit(1);
}

// Stateless: sin sesiones persistentes entre requests
const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined,
});

await server.connect(transport);

const app = new Hono();

// Hosts permitidos (protección contra DNS rebinding). En loopback: localhost/127.0.0.1/[::1].
const allowedHosts = isLoopback
  ? ['localhost', '127.0.0.1', '[::1]']
  : [...new Set([HOST, ...csv(process.env.ALLOWED_HOSTS)])];

// Orígenes permitidos para peticiones de navegador. Los clientes MCP no-navegador no envían Origin.
const allowedOrigins = csv(process.env.ALLOWED_ORIGINS);
const loopbackOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const digest = (v: string) => createHash('sha256').update(v).digest();
function tokenOk(header: string | undefined): boolean {
  if (!AUTH_TOKEN) return true;
  const m = /^Bearer (.+)$/.exec(header ?? '');
  if (!m) return false;
  return timingSafeEqual(digest(m[1]), digest(AUTH_TOKEN)); // comparación en tiempo constante
}

app.use('/mcp', hostHeaderValidation(allowedHosts));
app.use('/mcp', async (c, next) => {
  const origin = c.req.header('origin');
  if (origin && !allowedOrigins.includes(origin) && !(isLoopback && loopbackOrigin.test(origin))) {
    return c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Origin no permitido' }, id: null }, 403);
  }
  return next();
});
app.use('/mcp', async (c, next) => {
  if (!tokenOk(c.req.header('authorization'))) {
    return c.json({ jsonrpc: '2.0', error: { code: -32001, message: 'No autorizado' }, id: null }, 401, {
      'WWW-Authenticate': 'Bearer',
    });
  }
  return next();
});
app.use('/mcp', bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: c => c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Cuerpo demasiado grande' }, id: null }, 413),
}));

app.all('/mcp', c => transport.handleRequest(c.req.raw));

app.get('/health', c =>
  c.json({ status: 'ok', version: VERSION, tools: ['generate_chart', 'analyze_pine_code', 'manage_themes', 'manage_indicators'] }),
);

serve({ fetch: app.fetch, port: PORT, hostname: HOST }, () => {
  console.log(`vela-mcp ${VERSION} escuchando en http://${HOST}:${PORT}`);
  console.log(`Endpoint MCP: http://${HOST}:${PORT}/mcp${AUTH_TOKEN ? ' (requiere Authorization: Bearer)' : ''}`);
});
