import { z } from 'zod';
import { randomUUID } from 'crypto';
import type { McpServer } from '@modelcontextprotocol/server';
import type { CandlestickData, SeriesInput, ChartConfig, ChartResult, ChartVisuals, PlotConfig, PointData, MultiSeriesItem, Signal } from '../types.js';
import { renderHtml } from '../renderer/html-renderer.js';
import { runPine } from '../pine/interp.js';
import { toVisuals } from '../pine/visuals.js';
import { parseOhlcvText } from '../utils/ohlcv-parser.js';
import { getIndicator } from '../indicators.js';
import { resolveTheme } from '../themes.js';
import { isSafeColor } from '../utils/sanitize.js';
import { DrawingsSchema, TradesSchema } from '../drawings/schema.js';
import { buildOverlay, OverlayError, type Overlay } from '../drawings/overlay.js';

// Límites de entrada (anti-DoS). Ajustables aquí; ver docs/analisis/2026-12-31-auditoria-seguridad.md
const MAX_POINTS = 50_000;     // velas o puntos por serie
const MAX_SERIES = 50;         // series por gráfico
const MAX_TEXT = 5_000_000;    // caracteres de ohlcvText
const MAX_CODE = 50_000;       // caracteres de Pine Script
const label = (max = 200) => z.string().max(max);
const colorStr = () => z.string().max(64).refine(isSafeColor, 'Invalid color (use hex, rgb()/hsl() or a CSS color name)');

const CandlestickSchema = z.object({
  time: z.number().describe('Unix timestamp in seconds (e.g. 1704067200 = 2024-01-01 00:00 UTC)'),
  open: z.number().describe('Opening price of the candle'),
  high: z.number().describe('Highest price of the candle'),
  low: z.number().describe('Lowest price of the candle'),
  close: z.number().describe('Closing price of the candle'),
  volume: z.number().optional().describe('Trading volume (optional)'),
});

const SeriesSchema = z.object({
  name: label().describe('Display name for the series (e.g. "RSI", "SMA 20")'),
  data: z.array(z.number()).max(MAX_POINTS).describe('Array of values — must have the same length as ohlcv. Use NaN for missing values at the start (warm-up period).'),
  type: z.enum(['line', 'histogram', 'area', 'baseline']).optional().describe('Series rendering type. Default: line'),
  color: colorStr().optional().describe('Hex color (e.g. "#2196f3"). Auto-assigned if omitted.'),
  position: z.enum(['overlay', 'panel']).optional().describe('overlay: drawn on the price chart. panel: drawn in a separate panel below. Default: panel'),
});

const OptionsSchema = z.object({
  width: z.number().int().min(1).max(8192).optional().describe(
    'Viewport width in pixels used only for PNG/JPG screenshot capture. ' +
    'The HTML file itself is fully responsive (100dvw/100dvh). Default: 1920.',
  ),
  height: z.number().int().min(1).max(8192).optional().describe(
    'Viewport height in pixels used only for PNG/JPG screenshot capture. ' +
    'The HTML file itself is fully responsive (100dvw/100dvh). Default: 1080.',
  ),
  theme: z.string().max(64).optional().describe(
    'Color theme name. ' +
    'Built-in: dark (default), light, nord, monokai, solarized, midnight, vela-dark. ' +
    'Custom themes created with manage_themes can also be used here by name. ' +
    'Unknown names fall back to dark.',
  ),
  backgroundColor: colorStr().optional().describe('Override background color. Hex (e.g. "#1a1a2e") or CSS color. Overrides theme.'),
  textColor: colorStr().optional().describe('Override axis label and text color. Overrides theme.'),
  gridColor: colorStr().optional().describe('Override grid line color. Overrides theme.'),
  borderColor: colorStr().optional().describe('Override axis border and scale separator color. Overrides theme.'),
  upColor: colorStr().optional().describe('Override bullish/positive candle color. Overrides theme. Default per theme (e.g. #26a69a for dark).'),
  downColor: colorStr().optional().describe('Override bearish/negative candle color. Overrides theme. Default per theme (e.g. #ef5350 for dark).'),
  showVolume: z.boolean().optional().describe('Show volume histogram on the main price chart. Default: true for standard charts.'),
  candleType: z.enum(['candlestick', 'bar', 'line', 'area', 'baseline']).optional().describe(
    'Price series style for standard OHLCV charts. Default: candlestick',
  ),
  layout: z.enum(['auto', 'single', 'dual', 'triple']).optional().describe(
    'Panel layout for standard charts. ' +
    'auto: detected from series positions (default). ' +
    'single: price only. dual: price + 1 indicator panel. triple: price + 2 indicator panels.',
  ),
  outputFormat: z.array(z.enum(['html', 'png', 'jpg'])).optional().describe(
    'Output formats. html is always returned. ' +
    'png/jpg require ENABLE_SCREENSHOTS=true on the server. Default: ["html"]',
  ),
  jpgQuality: z.number().min(0).max(100).optional().describe('JPEG quality 0-100. Only used when outputFormat includes jpg. Default: 90'),
  priceScale: z.enum(['normal', 'logarithmic', 'percentage', 'indexed100']).optional().describe(
    'Y-axis scale mode. ' +
    'normal: linear (default). ' +
    'logarithmic: log scale — ideal for assets with large price ranges or exponential growth. ' +
    'percentage: % change from the first visible bar. ' +
    'indexed100: all series normalized to 100 at the first bar — ideal for comparing relative performance across different scales.',
  ),
  locale: z.enum(['es', 'en'], { error: 'options.locale must be "es" or "en"' }).optional().describe(
    'Language of the texts the system generates (trade summary, Exit/TP/SL labels, default Long/Short, download button, badges) and number format ' +
    '(es: decimal comma; en: decimal point; also the price axis and time axis). Texts you pass (labels, titles, series names) are never translated. Default: "es"'),
  tradeSummary: z.boolean().optional().describe(
    'With trades: draw a summary card (trades, won/lost, win rate, total P&L in % and absolute when qty is given, average R). Default: false',
  ),
}).optional();

const PointDataSchema = z.object({
  time: z.number().describe(
    'Horizontal axis value. Meaning depends on chartType: ' +
    'yield-curve → duration in months (e.g. 1, 3, 6, 12, 24, 60, 120, 360). ' +
    'options → strike price (e.g. 45000, 47500, 50000).',
  ),
  value: z.number().describe('Vertical axis value (yield %, implied vol, price, etc.)'),
});

export const GenerateChartSchema = z.object({
  chartType: z.enum(['standard', 'yield-curve', 'options']).optional().describe(
    'Chart type. standard (default): time-based OHLCV chart. ' +
    'yield-curve: horizontal axis in months duration, for bond/rate curves. ' +
    'options: horizontal axis is strike price, for option chains or price distributions.',
  ),
  ohlcv: z.array(CandlestickSchema).min(1).max(MAX_POINTS).optional().describe(
    'OHLCV data as JSON array, sorted ascending by time. ' +
    'Mutually exclusive with ohlcvText — provide one or the other. ' +
    'Recommended 30+ candles for indicators with warm-up periods.',
  ),
  ohlcvText: z.string().max(MAX_TEXT).optional().describe(
    'OHLCV data as CSV or TSV text. Auto-detects delimiter (comma, tab, semicolon). ' +
    'First row must be a header. Accepted column names — ' +
    'time: time/timestamp/date/datetime/t/ts | ' +
    'open: open/o | high: high/h | low: low/l | close: close/c/price | volume: volume/vol/v (optional). ' +
    'time column accepts: Unix seconds, Unix milliseconds, or ISO 8601 date strings. ' +
    'Mutually exclusive with ohlcv — provide one or the other.',
  ),
  pointData: z.array(PointDataSchema).max(MAX_POINTS).optional().describe(
    'Required for yield-curve and options chart types. Array of {time, value} points. ' +
    'Not used for standard charts.',
  ),
  multiSeries: z.array(z.object({
    name: label().describe('Series label (e.g. "Apple", "BTC", "Revenue Q1")'),
    data: z.array(PointDataSchema).min(1).max(MAX_POINTS).describe('Array of {time, value} points for this series. time is Unix seconds or ISO 8601.'),
    color: colorStr().optional().describe('Hex color. Auto-assigned if omitted.'),
    type: z.enum(['line', 'area', 'histogram', 'baseline']).optional().describe('Series type. Default: line'),
    priceFormat: z.object({
      type: z.enum(['price', 'volume', 'percent']).describe(
        'price: numeric with decimals (default). ' +
        'volume: abbreviated (1K, 1M) — good for large counts. ' +
        'percent: shown as %.',
      ),
      precision: z.number().int().min(0).max(8).optional().describe(
        'Decimal places shown on Y axis and tooltip. ' +
        'Use 0 for integers (e.g. product counts, units). Default: 2 for price, auto for others.',
      ),
      minMove: z.number().positive().optional().describe(
        'Minimum tick size. Use 1 for integers, 0.01 for cents, 0.001 for small decimals.',
      ),
    }).optional().describe(
      'Controls how Y-axis values and tooltips are formatted. ' +
      'Omit for default price formatting. ' +
      'For non-price data (quantities, counts, temperatures) use { type: "price", precision: 0, minMove: 1 }.',
    ),
  })).max(MAX_SERIES).optional().describe(
    'Multi-series comparison mode: each series carries its own {time, value} data. ' +
    'Use this to compare independent time series (prices, metrics, counts, any numeric data) without OHLCV. ' +
    'When multiSeries is provided, ohlcv/ohlcvText are not required. ' +
    'Examples: product quantities, stock comparisons, sensor readings, revenue by product.',
  ),
  series: z.array(SeriesSchema).max(MAX_SERIES).optional().describe('Indicator overlay/panel series aligned to ohlcv. Mutually exclusive with pinetsCode and indicatorName.'),
  pinetsCode: z.string().max(MAX_CODE).optional().describe('Mode B: Pine Script v5 code. Must start with //@version=5 and include an indicator() call and at least one plot(). Mutually exclusive with series and indicatorName.'),
  indicatorName: z.string().max(64).optional().describe('Mode C: Name of a saved indicator (built-in or custom). Use manage_indicators to list available names. Mutually exclusive with pinetsCode and series.'),
  inputs: z.record(z.string().max(64), z.union([z.number(), z.boolean(), z.string().max(64)])).optional().describe(
    'Modes B/C: override Pine input.*() values, keyed by variable name or input title. ' +
    'Example: { "length": 21 } or { "Factor": 2.5 }. Sources accept "close", "hl2", etc. Unknown keys are rejected.',
  ),
  symbol: label().describe(
    'Title label shown in the chart header. Can be anything: "BTC/USDT", "EUR/USD", ' +
    '"Monthly Revenue", "Temperature — Server Room A", "Product Inventory Q1". Purely cosmetic.',
  ),
  timeframe: label().describe(
    'Subtitle label shown next to the title. Can be anything: "1h", "4h", "1d", ' +
    '"weekly", "monthly", "2024", "Jan–Jun". Purely cosmetic.',
  ),
  drawings: DrawingsSchema.optional(),
  trades: TradesSchema.optional(),
  options: OptionsSchema,
}).refine(
  d => {
    const isNonStandard = d.chartType === 'yield-curve' || d.chartType === 'options';
    if (isNonStandard) return (d.pointData?.length ?? 0) > 0;
    return d.ohlcv != null || d.ohlcvText != null || (d.multiSeries?.length ?? 0) > 0;
  },
  { message: 'Provide ohlcv, ohlcvText, or multiSeries for standard charts; pointData for yield-curve/options.' },
).refine(
  d => !(d.ohlcv != null && d.ohlcvText != null),
  { message: 'ohlcv and ohlcvText are mutually exclusive — provide only one' },
).refine(
  d => [d.pinetsCode, d.indicatorName, d.series?.length ? true : undefined].filter(Boolean).length <= 1,
  { message: 'pinetsCode, indicatorName, and series are mutually exclusive — provide only one' },
);

export function registerGenerateChart(server: McpServer): void {
  server.registerTool(
    'generate_chart',
    {
      title: 'Generate Chart',
      description:
        'Generate a self-contained responsive HTML chart. ' +
        'Works for ANY numeric data — financial or not: product quantities, temperatures, revenue, sensor readings, survey results, population data, etc. ' +
        'The HTML fills the browser window (100dvw/100dvh) and includes a built-in PNG export button. ' +
        'Input modes — pick one: ' +
        '(A) ohlcv/ohlcvText + series: candlestick chart with pre-calculated indicator overlays/panels. ' +
        '(B) ohlcv/ohlcvText + pinetsCode: run a Pine Script v5 indicator inline (interpreted subset: expressions, history, var/:=, if/else, ta.*, plot/fill/plotshape/hline/bgcolor; optional inputs overrides). ' +
        '(C) ohlcv/ohlcvText + indicatorName: run a saved indicator by name — use manage_indicators to list available names (built-ins: rsi, macd, bollinger, ema_cross, sma, atr, roc, squeeze, supertrend, ichimoku, macd_color, rsi_zonas, squeeze_momentum, vwap_bandas, emas_cruces, parabolic_sar). ' +
        '(D) multiSeries: compare independent {time,value} series without OHLCV. ' +
        '(E) chartType:"yield-curve" + pointData: bond/rate curve, time = months duration. ' +
        '(F) chartType:"options" + pointData: options chain, time = strike price. ' +
        'Drawings (standard charts): drawings = [{type:"hline"|"trendline"|"rect"|"zone"|"fib"|"label"|"note"|"marker", ...}] with time/price coordinates; ' +
        'trades = [{side, entry:{time,price}, exit?, stopLoss?, takeProfit?, qty?}] draws entry/exit arrows, a position box with TP/SL zones and R:R, and P&L; ' +
        'options.tradeSummary:true adds a summary card. The response includes per-trade stats and tradeSummary. ' +
        'Themes: dark (default), light, nord, monokai, solarized, midnight, vela-dark, or any custom name from manage_themes. ' +
        'Layout auto: all panel series from one indicator share a single panel. Use layout:"triple" to split across two panels.',
      inputSchema: GenerateChartSchema,
    },
    async (input) => {
      const start = Date.now();
      const parsed = input;
      const chartId = randomUUID();

      let ohlcv: CandlestickData[];
      let parseInfo: string | undefined;

      if (parsed.ohlcvText) {
        const result = parseOhlcvText(parsed.ohlcvText);
        ohlcv = result.data;
        parseInfo = `Parsed ${result.rowsParsed} rows from ${result.detectedDelimiter.toUpperCase()}` +
          (result.rowsSkipped > 0 ? ` (${result.rowsSkipped} rows skipped)` : '');
      } else {
        ohlcv = (parsed.ohlcv as CandlestickData[]) ?? [];
      }
      const pointData = parsed.pointData as PointData[] | undefined;
      const multiSeries = parsed.multiSeries as MultiSeriesItem[] | undefined;
      const config: ChartConfig = {
        symbol: parsed.symbol,
        timeframe: parsed.timeframe,
        chartType: parsed.chartType as ChartConfig['chartType'],
        ...parsed.options,
      };

      let series: SeriesInput[] = (parsed.series as SeriesInput[]) ?? [];
      let indicatorName: string | undefined;
      let signals: Signal[] | undefined;
      let visuals: ChartVisuals | undefined;
      let resultPlots: string[] = [];

      // Resolve indicatorName → pinetsCode from the indicator store
      let pineCode = parsed.pinetsCode;
      if (parsed.indicatorName) {
        const entry = getIndicator(parsed.indicatorName);
        if (!entry) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Indicator "${parsed.indicatorName}" not found. Use manage_indicators with action "list" to see available indicators.` }) }],
            isError: true,
          };
        }
        pineCode = entry.code;
      }

      if (pineCode) {
        if (ohlcv.length === 0) {
          return { content: [{ type: 'text' as const, text: JSON.stringify({ error: 'Pine indicators need ohlcv or ohlcvText.' }) }], isError: true };
        }
        let out;
        try {
          out = toVisuals(runPine(pineCode, ohlcv, parsed.inputs ?? {}), ohlcv);
        } catch (err) {
          return { content: [{ type: 'text' as const, text: JSON.stringify({ error: `Pine: ${err instanceof Error ? err.message : String(err)}` }) }], isError: true };
        }
        series = out.series;
        signals = out.signals;
        visuals = out.visuals;
        resultPlots = out.plotNames;
        indicatorName = parsed.indicatorName ?? out.title;
      } else {
        resultPlots = series.map(s => s.name);
      }
      // Dibujos y operaciones: solo gráficos estándar con velas.
      let overlay: Overlay | undefined;
      if (parsed.drawings?.length || parsed.trades?.length) {
        const isNonStandard = parsed.chartType === 'yield-curve' || parsed.chartType === 'options';
        try {
          if (isNonStandard) throw new OverlayError('drawings and trades are only supported on standard (OHLCV) charts.');
          const theme = resolveTheme(config.theme, config);
          overlay = buildOverlay(ohlcv, parsed.drawings ?? [], parsed.trades ?? [], {
            up: theme.up,
            down: theme.down,
            tradeSummary: parsed.options?.tradeSummary,
            locale: parsed.options?.locale,
          });
        } catch (err) {
          if (!(err instanceof OverlayError)) throw err;
          return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
        }
        visuals = {
          ...(visuals ?? {}),
          futureBars: Math.max(visuals?.futureBars ?? 0, overlay.futureBars),
          markers: [...(visuals?.markers ?? []), ...(overlay.markers.length ? [{ pane: 'overlay' as const, items: overlay.markers }] : [])],
        };
      }

      const plots: PlotConfig[] = series.map(s => ({ name: s.name, type: (s.type ?? 'line') as PlotConfig['type'], color: s.color ?? '#2196f3', position: s.position ?? 'panel' }));

      const html = renderHtml(ohlcv, series, config, plots, pointData, multiSeries, visuals, overlay?.payload);

      const result: ChartResult & { parseInfo?: string; trades?: Overlay['stats']; tradeSummary?: Overlay['summary'] } = {
        chartId,
        html,
        indicatorName,
        plots: resultPlots,
        signals,
        renderTime: Date.now() - start,
        ...(parseInfo ? { parseInfo } : {}),
        ...(overlay && overlay.stats.length ? { trades: overlay.stats, tradeSummary: overlay.summary ?? undefined } : {}),
      };

      // Optional: screenshot + storage (injected at runtime if enabled)
      if (process.env.ENABLE_SCREENSHOTS === 'true') {
        const { captureScreenshot } = await import('../screenshot/puppeteer.js');
        const fmt = parsed.options?.outputFormat ?? ['html'];
        if (fmt.includes('png') || fmt.includes('jpg')) {
          const format = fmt.includes('png') ? 'png' : 'jpg';
          const imageBuffer = await captureScreenshot(html, {
            width: config.width ?? 1920,
            height: config.height ?? 1080,
            format,
            jpgQuality: parsed.options?.jpgQuality,
          });
          const { saveChart } = await import('../storage/files-sdk.js');
          result.imageUrl = await saveChart(chartId, imageBuffer, format, {
            symbol: parsed.symbol,
            timeframe: parsed.timeframe,
            indicatorName,
          });
        }
      }

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
      };
    },
  );
}
