// Esquemas Zod de `drawings` y `trades` para generate_chart. Coordenadas en tiempo (UNIX en
// segundos o milisegundos, o fecha ISO 8601, como las velas) y precio. Las validaciones que
// dependen de las velas (rango de tiempo) se hacen después, en `overlay.ts`.
import { z } from 'zod';
import { isSafeColor } from '../utils/sanitize.js';

export const MAX_DRAWINGS = 200;   // dibujos por gráfico
export const MAX_TRADES = 500;     // operaciones por gráfico
export const MAX_DRAW_TEXT = 80;   // caracteres por texto
export const MAX_FIB_LEVELS = 20;

const text = () => z.string().max(MAX_DRAW_TEXT);
const color = () => z.string().max(64).refine(isSafeColor, 'Invalid color (use hex, rgb()/hsl() or a CSS color name)');
const lineStyle = () => z.enum(['solid', 'dashed', 'dotted']);
const width = () => z.number().min(1).max(10);

export const TimeSchema = z.union([z.number(), z.string().max(40)]).describe(
  'Same format as the candles: Unix seconds (e.g. 1704067200), Unix milliseconds, or an ISO 8601 date ("2024-03-01", "2024-03-01T14:00:00Z").',
);
export const PointSchema = z.object({
  time: TimeSchema,
  price: z.number().describe('Price (finite number)'),
});

/** Tiempo a segundos UNIX; null si no se puede interpretar. Mismo criterio que `ohlcvText`. */
export function toUnixSeconds(t: number | string): number | null {
  if (typeof t === 'number') {
    if (!Number.isFinite(t)) return null;
    return t > 1e12 ? Math.floor(t / 1000) : t;
  }
  const s = t.trim();
  if (/^\d+(\.\d+)?$/.test(s)) return toUnixSeconds(Number(s));
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

const HLine = z.object({
  type: z.literal('hline'),
  price: z.number(),
  label: text().optional().describe('Text shown on the price axis and on the line'),
  color: color().optional(),
  style: lineStyle().optional().describe('Default: solid'),
  width: width().optional().describe('Line width in px (1-10). Default: 1'),
}).describe('Horizontal price line (support/resistance), native price line with an axis label');

const TrendLine = z.object({
  type: z.literal('trendline'),
  from: PointSchema,
  to: PointSchema,
  extend: z.enum(['none', 'right', 'both']).optional().describe('right: ray beyond "to"; both: infinite line. Default: none'),
  label: text().optional(),
  color: color().optional(),
  style: lineStyle().optional(),
  width: width().optional().describe('Default: 2'),
}).describe('Line between two time/price points');

const rectShape = {
  from: PointSchema.describe('One corner (time, price)'),
  to: PointSchema.describe('Opposite corner (time, price)'),
  label: text().optional(),
  color: color().optional(),
  fillOpacity: z.number().min(0).max(1).optional().describe('Fill opacity 0-1. Default: 0.15'),
  extend: z.enum(['none', 'right']).optional().describe('right: extend the zone to the right edge. Default: none'),
};
const Rect = z.object({ type: z.literal('rect'), ...rectShape }).describe('Rectangle / price zone (supply, demand, range)');
const Zone = z.object({ type: z.literal('zone'), ...rectShape }).describe('Alias of rect');

const Fib = z.object({
  type: z.literal('fib'),
  from: PointSchema.describe('Swing start (level 1)'),
  to: PointSchema.describe('Swing end (level 0)'),
  levels: z.array(z.number().min(-10).max(10)).min(1).max(MAX_FIB_LEVELS).optional()
    .describe('Ratios. Default: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]. Level L is at to.price - (to.price - from.price) * L'),
  color: color().optional().describe('Single color for all levels. Default: one color per level'),
  extend: z.enum(['none', 'right']).optional().describe('right: extend the levels to the right edge. Default: none'),
}).describe('Fibonacci retracement between two points, with level and price labels');

const labelShape = {
  time: TimeSchema,
  price: z.number(),
  text: text().min(1),
  color: color().optional().describe('Background color of the label'),
  position: z.enum(['above', 'below', 'at']).optional().describe('Default: above'),
};
const Label = z.object({ type: z.literal('label'), ...labelShape }).describe('Text label anchored at a time/price point');
const Note = z.object({ type: z.literal('note'), ...labelShape }).describe('Alias of label');

const Marker = z.object({
  type: z.literal('marker'),
  time: TimeSchema.describe('Snapped to the candle that contains this time'),
  shape: z.enum(['arrowUp', 'arrowDown', 'circle', 'square']).optional().describe('Default: circle'),
  position: z.enum(['above', 'below', 'at']).optional().describe('Relative to the candle, or to "price" if given. Default: below for arrowUp, above otherwise'),
  price: z.number().optional().describe('Optional exact price for the marker'),
  text: text().optional(),
  color: color().optional(),
}).describe('Series marker (native) on a candle');

export const DrawingSchema = z.discriminatedUnion('type', [HLine, TrendLine, Rect, Zone, Fib, Label, Note, Marker]);
export type Drawing = z.infer<typeof DrawingSchema>;

export const TradeSchema = z.object({
  side: z.enum(['long', 'short']),
  entry: PointSchema.describe('Entry time and price'),
  exit: PointSchema.optional().describe('Exit time and price. Omit for an open position'),
  stopLoss: z.number().positive().optional().describe('Stop-loss price: below entry for long, above for short'),
  takeProfit: z.number().positive().optional().describe('Take-profit price: above entry for long, below for short'),
  qty: z.number().positive().max(1e12).optional().describe('Position size; enables absolute P&L'),
  label: text().optional().describe('Text for the entry marker (default: "Long"/"Short")'),
  bars: z.number().int().min(1).max(500).optional().describe('Width of the position box in bars when there is no exit. Default: up to the last candle'),
}).superRefine((t, ctx) => {
  const dir = t.side === 'long' ? 1 : -1;
  const e = t.entry.price;
  if (!(e > 0)) ctx.addIssue({ code: 'custom', path: ['entry', 'price'], message: 'entry.price must be > 0' });
  if (t.stopLoss != null && (t.stopLoss - e) * dir >= 0) {
    ctx.addIssue({ code: 'custom', path: ['stopLoss'], message: `stopLoss must be ${dir > 0 ? 'below' : 'above'} entry.price for a ${t.side} trade` });
  }
  if (t.takeProfit != null && (t.takeProfit - e) * dir <= 0) {
    ctx.addIssue({ code: 'custom', path: ['takeProfit'], message: `takeProfit must be ${dir > 0 ? 'above' : 'below'} entry.price for a ${t.side} trade` });
  }
  const te = toUnixSeconds(t.entry.time);
  if (te == null) ctx.addIssue({ code: 'custom', path: ['entry', 'time'], message: 'Invalid time' });
  if (t.exit) {
    if (!(t.exit.price > 0)) ctx.addIssue({ code: 'custom', path: ['exit', 'price'], message: 'exit.price must be > 0' });
    const tx = toUnixSeconds(t.exit.time);
    if (tx == null) ctx.addIssue({ code: 'custom', path: ['exit', 'time'], message: 'Invalid time' });
    else if (te != null && tx <= te) ctx.addIssue({ code: 'custom', path: ['exit', 'time'], message: 'exit.time must be after entry.time' });
  }
});
export type Trade = z.infer<typeof TradeSchema>;

// Tiempos inválidos en los dibujos: error claro en la validación (no al renderizar).
function checkTimes(d: Drawing, ctx: z.RefinementCtx) {
  const pts: Array<[string[], number | string]> = [];
  if ('from' in d) pts.push([['from', 'time'], d.from.time], [['to', 'time'], d.to.time]);
  if ('time' in d) pts.push([['time'], d.time]);
  for (const [path, t] of pts) if (toUnixSeconds(t) == null) ctx.addIssue({ code: 'custom', path, message: 'Invalid time' });
}

export const DrawingsSchema = z.array(DrawingSchema.superRefine(checkTimes)).max(MAX_DRAWINGS).describe(
  `Analysis drawings over the price pane (max ${MAX_DRAWINGS}). Types: hline, trendline, rect/zone, fib, label/note, marker. ` +
  'Coordinates use time (same format as the candles) and price. They follow zoom, scroll and the theme. Requires ohlcv/ohlcvText.',
);
export const TradesSchema = z.array(TradeSchema).max(MAX_TRADES).describe(
  `Trades to draw (max ${MAX_TRADES}): entry/exit arrows, a Long/Short position box with TP (green) and SL (red) zones and R:R, ` +
  'and an entry→exit line with P&L. Validated: SL/TP on the correct side, exit after entry. Requires ohlcv/ohlcvText.',
);
