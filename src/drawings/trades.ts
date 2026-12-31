// Cálculo de operaciones: R:R, distancias de TP/SL, P&L y resumen. Puro y probado en tests/.
import { DEFAULT_LOCALE, formatAbs, type Locale } from '../i18n.js';
import type { Trade } from './schema.js';

export interface TradeStats {
  side: 'long' | 'short';
  /** 'win' | 'loss' | 'breakeven' si hay salida; 'open' si no. */
  outcome: 'win' | 'loss' | 'breakeven' | 'open';
  /** Recompensa / riesgo según TP y SL (null si falta alguno). */
  rr: number | null;
  /** Distancia del TP y del SL a la entrada, en % (positivas). */
  tpPct: number | null;
  slPct: number | null;
  /** P&L de la operación cerrada en % del precio de entrada (con signo). */
  pnlPct: number | null;
  /** P&L absoluto = (salida - entrada) · dirección · qty (null sin qty o sin salida). */
  pnlAbs: number | null;
  /** Múltiplo de R: P&L por unidad / riesgo por unidad (null sin SL o sin salida). */
  rMultiple: number | null;
}

export interface TradeSummary {
  trades: number;
  closed: number;
  open: number;
  winners: number;
  losers: number;
  breakeven: number;
  /** % de ganadoras sobre cerradas (null si no hay cerradas). */
  winRate: number | null;
  /** Suma de los P&L en % de las operaciones cerradas. */
  totalPnlPct: number;
  /** Suma de los P&L absolutos de las cerradas con qty (null si ninguna tiene qty). */
  totalPnlAbs: number | null;
  /** Media del múltiplo de R de las cerradas con SL (null si ninguna). */
  avgR: number | null;
}

const EPS = 1e-12;

export function tradeStats(t: Trade): TradeStats {
  const dir = t.side === 'long' ? 1 : -1;
  const e = t.entry.price;
  const risk = t.stopLoss != null ? Math.abs(e - t.stopLoss) : null;
  const reward = t.takeProfit != null ? Math.abs(t.takeProfit - e) : null;
  const rr = risk != null && reward != null && risk > EPS ? reward / risk : null;
  const tpPct = reward != null ? (reward / e) * 100 : null;
  const slPct = risk != null ? (risk / e) * 100 : null;
  if (!t.exit) return { side: t.side, outcome: 'open', rr, tpPct, slPct, pnlPct: null, pnlAbs: null, rMultiple: null };
  const perUnit = (t.exit.price - e) * dir;
  const outcome = Math.abs(perUnit) <= EPS * Math.max(1, e) ? 'breakeven' : perUnit > 0 ? 'win' : 'loss';
  return {
    side: t.side, outcome, rr, tpPct, slPct,
    pnlPct: (perUnit / e) * 100,
    pnlAbs: t.qty != null ? perUnit * t.qty : null,
    rMultiple: risk != null && risk > EPS ? perUnit / risk : null,
  };
}

export function summarizeTrades(stats: TradeStats[]): TradeSummary {
  const closed = stats.filter(s => s.outcome !== 'open');
  const winners = closed.filter(s => s.outcome === 'win').length;
  const losers = closed.filter(s => s.outcome === 'loss').length;
  const withAbs = closed.filter(s => s.pnlAbs != null);
  const withR = closed.filter(s => s.rMultiple != null);
  return {
    trades: stats.length,
    closed: closed.length,
    open: stats.length - closed.length,
    winners,
    losers,
    breakeven: closed.length - winners - losers,
    winRate: closed.length ? (winners / closed.length) * 100 : null,
    totalPnlPct: closed.reduce((s, t) => s + (t.pnlPct ?? 0), 0),
    totalPnlAbs: withAbs.length ? withAbs.reduce((s, t) => s + (t.pnlAbs ?? 0), 0) : null,
    avgR: withR.length ? withR.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / withR.length : null,
  };
}

// ── Formato de textos (separador decimal según el idioma; mismo criterio que el eje de precios) ──
const MINUS = '−';

/** Decimales para precios según la magnitud típica de la serie. */
export function pricePrecision(sample: number): number {
  const a = Math.abs(sample);
  if (a >= 1) return 2;
  if (a >= 0.01) return 4;
  return 6;
}

export function fmtNum(v: number, digits = 2, locale: Locale = DEFAULT_LOCALE): string {
  const s = formatAbs(v, digits, locale);
  return v < 0 && Number(Math.abs(v).toFixed(digits)) !== 0 ? MINUS + s : s;
}

export function fmtSigned(v: number, digits = 2, suffix = '', locale: Locale = DEFAULT_LOCALE): string {
  const s = formatAbs(v, digits, locale);
  if (Number(Math.abs(v).toFixed(digits)) === 0) return s + suffix;
  return (v > 0 ? '+' : MINUS) + s + suffix;
}

/** «R:R 1:2,5» (hasta dos decimales, sin ceros sobrantes). */
export function fmtRR(rr: number, locale: Locale = DEFAULT_LOCALE): string {
  const r = Number(rr.toFixed(2));
  return `R:R 1:${Number.isInteger(r) ? String(r) : formatAbs(r, String(r).split('.')[1].length, locale)}`;
}

export function fmtQty(q: number, locale: Locale = DEFAULT_LOCALE): string {
  if (Number.isInteger(q)) return String(q);
  const r = Number(q.toFixed(6));
  return Number.isInteger(r) ? String(r) : formatAbs(r, String(r).split('.')[1].length, locale);
}
