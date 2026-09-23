import { McpServer } from '@modelcontextprotocol/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { createMcpHonoApp, localhostHostValidation } from '@modelcontextprotocol/hono';
import { serve } from '@hono/node-server';
import type { Hono } from 'hono';
import { registerGenerateChart } from './tools/generate-chart.js';
import { registerAnalyzePine } from './tools/analyze-pine.js';
import { registerManageThemes } from './tools/manage-themes.js';
import { registerManageIndicators } from './tools/manage-indicators.js';

const PORT = parseInt(process.env.PORT ?? '3100', 10);

const server = new McpServer({
  name: 'chart-mcp-server',
  version: '1.0.0',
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
          text: `How do I use the chart-mcp-server to generate a financial chart?`,
        },
      },
      {
        role: 'assistant' as const,
        content: {
          type: 'text' as const,
          text: `# chart-mcp-server — Usage Guide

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

- Must start with \`//@version=5\`, include \`indicator()\` and at least one \`plot()\`.
- Compilation cached in memory by source hash — same code twice costs <1 ms.
- Use \`analyze_pine_code\` first to validate and preview plots before generating.

**Supported Pine Script functions:**

| Function | Notes |
|----------|-------|
| \`ta.sma(src, len)\` | Simple Moving Average |
| \`ta.ema(src, len)\` | Exponential Moving Average |
| \`ta.rsi(src, len)\` | Relative Strength Index |
| \`ta.macd(src, fast, slow, signal)\` | Returns \`[macdLine, signalLine, histogram]\` |
| \`ta.atr(len)\` | Average True Range |
| \`ta.tr\` | True Range series (raw) |
| \`ta.bb(src, len, mult)\` | Bollinger Bands → \`[upper, basis, lower]\` |
| \`ta.stdev(src, len)\` | Standard deviation |
| \`ta.linreg(src, len, offset)\` | Linear regression — supports variables and \`a - ta.sma(b, len)\` inline |
| \`ta.highest(src, len)\` | Rolling maximum |
| \`ta.lowest(src, len)\` | Rolling minimum |
| \`ta.mom(src, len)\` | Momentum |
| \`ta.roc(src, len)\` | Rate of Change |
| \`ta.crossover(a, b)\` | a crosses b from below |
| \`ta.crossunder(a, b)\` | a crosses b from above |

Array subtraction (\`x = a - b\` where both are computed arrays) is also supported.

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
| \`squeeze\` | Squeeze Momentum (LazyBear) with linreg |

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
| \`theme\` | \`"dark"\` (default), \`"light"\`, \`"nord"\`, \`"monokai"\`, \`"solarized"\`, \`"midnight"\`, or any custom name | Use \`manage_themes\` to list/create themes |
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

Built-in themes (read-only): \`dark\`, \`light\`, \`nord\`, \`monokai\`, \`solarized\`, \`midnight\`.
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

// Stateless: sin sesiones persistentes entre requests
const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined,
});

await server.connect(transport);

// createMcpHonoApp guarda el body JSON en c.get('parsedBody'), pero su tipo de retorno no lo declara
const app = createMcpHonoApp() as unknown as Hono<{ Variables: { parsedBody?: unknown } }>;

app.use('*', localhostHostValidation());

app.all('/mcp', c =>
  transport.handleRequest(c.req.raw, { parsedBody: c.get('parsedBody') }),
);

app.get('/health', c =>
  c.json({ status: 'ok', version: '1.0.0', tools: ['generate_chart', 'analyze_pine_code', 'manage_themes', 'manage_indicators'] }),
);

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`chart-mcp-server running on http://localhost:${PORT}`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
});
