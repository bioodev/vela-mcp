// Convierte `drawings` y `trades` validados en la carga útil que pinta el HTML: tiempos a índices
// lógicos de barra (fraccionarios, extrapolados fuera de los datos), textos limpios y recortados,
// colores validados y textos de R:R / P&L ya formateados. El HTML solo dibuja; no calcula.
import type { CandlestickData, ChartMarker } from '../types.js';
import { cleanText, safeColor } from '../utils/sanitize.js';
import { MAX_DRAW_TEXT, toUnixSeconds, type Drawing, type Trade } from './schema.js';
import { dict, DEFAULT_LOCALE, formatAbs, type Locale } from '../i18n.js';
import { fmtNum, fmtQty, fmtRR, fmtSigned, pricePrecision, summarizeTrades, tradeStats, type TradeStats, type TradeSummary } from './trades.js';

export const DEFAULT_FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COLORS: Record<string, string> = {
  '0': '#787b86', '0.236': '#f23645', '0.382': '#ff9800', '0.5': '#4caf50', '0.618': '#089981', '0.786': '#00bcd4', '1': '#787b86',
};
const FIB_EXTRA = ['#9c27b0', '#e91e63', '#2962ff', '#ffb300'];
const DEFAULT_LINE = '#2962ff';
const DEFAULT_LABEL = '#2962ff';
const MAX_FUTURE = 500;

type Style = 'solid' | 'dashed' | 'dotted';
export type DrawItem =
  | { k: 'hline'; price: number; color: string; style: Style; width: number; label: string }
  | { k: 'trend'; x1: number; p1: number; x2: number; p2: number; extend: 'none' | 'right' | 'both'; color: string; style: Style; width: number; label: string }
  | { k: 'rect'; x1: number; p1: number; x2: number; p2: number; extend: 'none' | 'right'; color: string; opacity: number; label: string }
  | { k: 'fib'; x1: number; x2: number; fromPrice: number; toPrice: number; extend: 'none' | 'right'; levels: Array<{ price: number; color: string; text: string }> }
  | { k: 'label'; x: number; price: number; text: string; color: string; position: 'above' | 'below' | 'at' };

export interface TradeItem {
  side: 'long' | 'short';
  outcome: TradeStats['outcome'];
  x1: number; x2: number;
  entry: number; sl: number | null; tp: number | null;
  exitX: number | null; exitPrice: number | null;
  entryText: string; tpText: string; slText: string; rrText: string; pnlText: string; pnlShort: string;
}

export interface OverlayPayload {
  items: DrawItem[];
  trades: TradeItem[];
  summary: { title: string; rows: Array<{ k: string; v: string; tone: 'up' | 'down' | '' }> } | null;
  colors: { up: string; down: string };
}

export interface Overlay {
  payload: OverlayPayload;
  /** Marcadores nativos (dibujos `marker` y flechas de entrada/salida), en el formato de ChartMarker. */
  markers: ChartMarker[];
  /** Barras futuras (whitespace) necesarias para que los dibujos a la derecha de la última vela quepan. */
  futureBars: number;
  stats: TradeStats[];
  summary: TradeSummary | null;
}

export class OverlayError extends Error {}

/** Paso típico entre velas (mediana de las últimas diferencias), como las barras futuras del renderer. */
export function barStep(times: number[]): number {
  const diffs: number[] = [];
  for (let i = Math.max(1, times.length - 20); i < times.length; i++) diffs.push(times[i] - times[i - 1]);
  diffs.sort((a, b) => a - b);
  return diffs.length ? Math.max(1, diffs[Math.floor(diffs.length / 2)]) : 86400;
}

/** Tiempo → índice lógico fraccionario (interpolado entre velas, extrapolado fuera). */
export function toLogical(times: number[], step: number, t: number): number {
  const n = times.length;
  if (t <= times[0]) return (t - times[0]) / step;
  if (t >= times[n - 1]) return n - 1 + (t - times[n - 1]) / step;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
  return lo + (t - times[lo]) / (times[hi] - times[lo]);
}

/** Vela que contiene el tiempo `t` (última con time <= t); null fuera del rango de datos. */
export function barIndex(times: number[], step: number, t: number): number | null {
  const n = times.length;
  if (t < times[0] || t >= times[n - 1] + step) return null;
  let lo = 0, hi = n - 1;
  if (t >= times[hi]) return hi;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
  return lo;
}

const txt = (s: string | undefined) => cleanText(s ?? '', MAX_DRAW_TEXT);
const col = (c: string | undefined, fb: string) => safeColor(c, fb);

export function buildOverlay(
  ohlcv: CandlestickData[],
  drawings: Drawing[] = [],
  trades: Trade[] = [],
  opts: { up: string; down: string; tradeSummary?: boolean; locale?: Locale },
): Overlay {
  if (ohlcv.length === 0) throw new OverlayError('drawings and trades require ohlcv or ohlcvText (standard charts only).');
  const times = ohlcv.map(c => c.time);
  const n = times.length;
  const step = barStep(times);
  const closes = ohlcv.map(c => c.close).sort((a, b) => a - b);
  const prec = pricePrecision(closes[Math.floor(closes.length / 2)]);
  const loc = opts.locale ?? DEFAULT_LOCALE;
  const T = dict(loc);
  const P = (v: number) => fmtNum(v, prec, loc);
  const ratioKey = (r: number) => formatAbs(Number(r.toFixed(3)), String(Number(r.toFixed(3))).split('.')[1]?.length ?? 0, loc);
  const sec = (t: number | string) => toUnixSeconds(t) as number; // validado en el esquema
  const L = (t: number | string) => toLogical(times, step, sec(t));
  const bar = (t: number | string, where: string) => {
    const i = barIndex(times, step, sec(t));
    if (i == null) throw new OverlayError(`${where}: time ${String(t)} is outside the candles (${times[0]} – ${times[n - 1]}).`);
    return i;
  };

  const items: DrawItem[] = [];
  const markers: ChartMarker[] = [];
  let maxX = n - 1;
  const seeX = (...xs: number[]) => { for (const x of xs) if (x > maxX) maxX = x; };

  drawings.forEach((d, idx) => {
    const where = `drawings[${idx}]`;
    switch (d.type) {
      case 'hline':
        items.push({ k: 'hline', price: d.price, color: col(d.color, DEFAULT_LINE), style: d.style ?? 'solid', width: d.width ?? 1, label: txt(d.label) });
        break;
      case 'trendline': {
        const x1 = L(d.from.time), x2 = L(d.to.time);
        seeX(x1, x2);
        items.push({ k: 'trend', x1, p1: d.from.price, x2, p2: d.to.price, extend: d.extend ?? 'none', color: col(d.color, DEFAULT_LINE), style: d.style ?? 'solid', width: d.width ?? 2, label: txt(d.label) });
        break;
      }
      case 'rect':
      case 'zone': {
        const x1 = L(d.from.time), x2 = L(d.to.time);
        seeX(x1, x2);
        items.push({ k: 'rect', x1, p1: d.from.price, x2, p2: d.to.price, extend: d.extend ?? 'none', color: col(d.color, DEFAULT_LINE), opacity: d.fillOpacity ?? 0.15, label: txt(d.label) });
        break;
      }
      case 'fib': {
        const x1 = L(d.from.time), x2 = L(d.to.time);
        seeX(x1, x2);
        const a = d.from.price, b = d.to.price;
        const levels = (d.levels ?? DEFAULT_FIB_LEVELS).slice().sort((p, q) => p - q);
        let extra = 0;
        items.push({
          k: 'fib', x1, x2, fromPrice: a, toPrice: b, extend: d.extend ?? 'none',
          levels: levels.map(r => {
            const price = b - (b - a) * r;
            const key = ratioKey(r);
            const colorKey = String(Number(r.toFixed(3)));
            const c = d.color ? col(d.color, DEFAULT_LINE) : FIB_COLORS[colorKey] ?? FIB_EXTRA[extra++ % FIB_EXTRA.length];
            return { price, color: c, text: `${key} (${P(price)})` };
          }),
        });
        break;
      }
      case 'label':
      case 'note': {
        const x = L(d.time);
        seeX(x);
        items.push({ k: 'label', x, price: d.price, text: txt(d.text), color: col(d.color, DEFAULT_LABEL), position: d.position ?? 'above' });
        break;
      }
      case 'marker': {
        const i = bar(d.time, where);
        const shape = d.shape ?? 'circle';
        const pos = d.position ?? (shape === 'arrowUp' ? 'below' : 'above');
        const m: ChartMarker = {
          i, shape, color: col(d.color, shape === 'arrowUp' ? opts.up : shape === 'arrowDown' ? opts.down : DEFAULT_LINE),
          position: d.price != null
            ? (pos === 'above' ? 'atPriceTop' : pos === 'below' ? 'atPriceBottom' : 'atPriceMiddle')
            : (pos === 'above' ? 'aboveBar' : pos === 'below' ? 'belowBar' : 'inBar'),
        };
        if (d.price != null) m.price = d.price;
        const t = txt(d.text);
        if (t) m.text = t;
        markers.push(m);
        break;
      }
    }
  });

  const stats = trades.map(tradeStats);
  const tradeItems: TradeItem[] = trades.map((t, idx) => {
    const s = stats[idx];
    const where = `trades[${idx}]`;
    const long = t.side === 'long';
    const i1 = bar(t.entry.time, `${where}.entry`);
    const iExit = t.exit ? bar(t.exit.time, `${where}.exit`) : null;
    let i2 = iExit ?? (t.bars != null ? i1 + t.bars : n - 1);
    if (i2 <= i1) i2 = i1 + 1;
    seeX(i2);
    const name = txt(t.label) || (long ? T.long : T.short);
    markers.push({
      i: i1, shape: long ? 'arrowUp' : 'arrowDown', position: long ? 'belowBar' : 'aboveBar',
      color: long ? opts.up : opts.down,
    });
    if (t.exit && iExit != null) {
      markers.push({
        i: iExit, shape: long ? 'arrowDown' : 'arrowUp', position: long ? 'aboveBar' : 'belowBar',
        color: s.outcome === 'loss' ? opts.down : s.outcome === 'win' ? opts.up : '#787b86',
      });
    }
    let pnlText = '', pnlShort = '';
    if (s.pnlPct != null) {
      pnlShort = fmtSigned(s.pnlPct, 2, '%', loc);
      pnlText = `${T.exit} ${P(t.exit!.price)} · ${fmtSigned(s.pnlPct, 2, '%', loc)}`;
      if (s.pnlAbs != null) pnlText += ` · ${fmtSigned(s.pnlAbs, 2, '', loc)}`;
      if (s.rMultiple != null) pnlText += ` · ${fmtSigned(s.rMultiple, 2, 'R', loc)}`;
    }
    return {
      side: t.side, outcome: s.outcome, x1: i1, x2: i2,
      entry: t.entry.price, sl: t.stopLoss ?? null, tp: t.takeProfit ?? null,
      exitX: iExit, exitPrice: t.exit?.price ?? null,
      tpText: t.takeProfit != null && s.tpPct != null ? `TP ${P(t.takeProfit)} (${fmtSigned(long ? s.tpPct : -s.tpPct, 2, '%', loc)})` : '',
      slText: t.stopLoss != null && s.slPct != null ? `SL ${P(t.stopLoss)} (${fmtSigned(long ? -s.slPct : s.slPct, 2, '%', loc)})` : '',
      rrText: s.rr != null ? fmtRR(s.rr, loc) : '',
      entryText: txt(`${name} ${P(t.entry.price)}${t.qty != null ? ` ×${fmtQty(t.qty, loc)}` : ''}`),
      pnlText, pnlShort,
    };
  });

  const summary = trades.length ? summarizeTrades(stats) : null;
  let summaryPayload: OverlayPayload['summary'] = null;
  if (opts.tradeSummary && summary) {
    const tone = (v: number | null): 'up' | 'down' | '' => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'down');
    const rows: Array<{ k: string; v: string; tone: 'up' | 'down' | '' }> = [
      { k: T.trades, v: `${summary.trades}${summary.open ? ` (${T.tradesOpen(summary.open)})` : ''}`, tone: '' },
      { k: T.wonLost, v: `${summary.winners} / ${summary.losers}${summary.breakeven ? ` / ${T.breakeven(summary.breakeven)}` : ''}`, tone: '' },
      { k: T.winRate, v: summary.winRate == null ? '—' : `${fmtNum(summary.winRate, 1, loc)}%`, tone: '' },
      { k: T.totalPnl, v: fmtSigned(summary.totalPnlPct, 2, '%', loc), tone: tone(summary.totalPnlPct) },
    ];
    if (summary.totalPnlAbs != null) rows.push({ k: T.totalPnlAbs, v: fmtSigned(summary.totalPnlAbs, 2, '', loc), tone: tone(summary.totalPnlAbs) });
    if (summary.avgR != null) rows.push({ k: T.avgR, v: fmtSigned(summary.avgR, 2, 'R', loc), tone: tone(summary.avgR) });
    summaryPayload = { title: T.summaryTitle, rows };
  }

  return {
    payload: { items, trades: tradeItems, summary: summaryPayload, colors: { up: safeColor(opts.up, '#26a69a'), down: safeColor(opts.down, '#ef5350') } },
    markers,
    futureBars: maxX > n - 1 ? Math.min(MAX_FUTURE, Math.ceil(maxX - (n - 1)) + 1) : 0,
    stats,
    summary,
  };
}
