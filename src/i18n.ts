// Idioma de los textos que genera el sistema (resumen de operaciones, etiquetas de operaciones,
// niveles de Fibonacci, botón de descarga, insignias) y formato de números. Los textos que pasa el
// usuario (labels, títulos, nombres de series) no se traducen. Sin dependencias: solo Intl.
export const LOCALES = ['es', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';

export interface Dict {
  /** Etiqueta BCP 47 para Intl y para `localization.locale` de Lightweight Charts. */
  tag: string;
  long: string;
  short: string;
  exit: string;
  summaryTitle: string;
  trades: string;
  tradesOpen: (n: number) => string;
  wonLost: string;
  breakeven: (n: number) => string;
  winRate: string;
  totalPnl: string;
  totalPnlAbs: string;
  avgR: string;
  exportTitle: string;
  badgeYield: string;
  badgeOptions: string;
  /** Sufijos del plazo en la curva de rendimiento: meses y años. */
  tenorMonth: string;
  tenorYear: string;
}

const DICTS: Record<Locale, Dict> = {
  es: {
    tag: 'es-ES',
    long: 'Largo',
    short: 'Corto',
    exit: 'Salida',
    summaryTitle: 'Resumen de operaciones',
    trades: 'Operaciones',
    tradesOpen: n => `${n} ${n === 1 ? 'abierta' : 'abiertas'}`,
    wonLost: 'Ganadas / perdidas',
    breakeven: n => `${n} neutras`,
    winRate: 'Tasa de acierto',
    totalPnl: 'P&L total',
    totalPnlAbs: 'P&L total (abs.)',
    avgR: 'R medio',
    exportTitle: 'Descargar como PNG',
    badgeYield: 'Curva de rendimiento',
    badgeOptions: 'Opciones',
    tenorMonth: 'M',
    tenorYear: 'A',
  },
  en: {
    tag: 'en-US',
    long: 'Long',
    short: 'Short',
    exit: 'Exit',
    summaryTitle: 'Trade summary',
    trades: 'Trades',
    tradesOpen: n => `${n} open`,
    wonLost: 'Won / lost',
    breakeven: n => `${n} BE`,
    winRate: 'Win rate',
    totalPnl: 'Total P&L',
    totalPnlAbs: 'Total P&L (abs)',
    avgR: 'Avg R',
    exportTitle: 'Export as PNG',
    badgeYield: 'Yield Curve',
    badgeOptions: 'Options',
    tenorMonth: 'M',
    tenorYear: 'Y',
  },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

export function dict(locale: Locale = DEFAULT_LOCALE): Dict {
  return DICTS[locale];
}

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Número positivo con `digits` decimales y el separador decimal del idioma (coma en `es`, punto en
 * `en`). Sin separador de miles, como el eje de precios: se lee igual en etiquetas y en el eje.
 */
export function formatAbs(v: number, digits: number, locale: Locale = DEFAULT_LOCALE): string {
  const key = `${locale}:${digits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(DICTS[locale].tag, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
    formatters.set(key, f);
  }
  return f.format(Math.abs(v));
}
