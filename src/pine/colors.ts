import type { SeriesInput } from '../types.js';

// Constantes color.* de Pine Script v5
const PINE_COLORS: Record<string, string> = {
  aqua: '#00bcd4', black: '#363a45', blue: '#2196f3', fuchsia: '#e040fb',
  gray: '#787b86', green: '#4caf50', lime: '#00e676', maroon: '#880e4f',
  navy: '#311b92', olive: '#808000', orange: '#ff9800', purple: '#9c27b0',
  red: '#ff5252', silver: '#b2b5be', teal: '#00897b', white: '#ffffff',
  yellow: '#ffeb3b',
};

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

// Resuelve una expresión de color Pine a #rrggbb. La transparencia se descarta
// porque el renderer deriva rellenos concatenando alpha al hex (color + '66').
// Retorna undefined si la expresión no es un color estático reconocible.
export function resolvePineColor(expr: string | undefined): string | undefined {
  if (!expr) return undefined;
  const e = expr.trim();

  const hex = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(e);
  if (hex) return `#${hex[1].toLowerCase()}`;

  const named = /^color\.(\w+)$/.exec(e);
  if (named) return PINE_COLORS[named[1]];

  const withAlpha = /^color\.new\(\s*(.+?)\s*,[^,]+\)$/.exec(e);
  if (withAlpha) return resolvePineColor(withAlpha[1]);

  const rgb = /^color\.rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(e);
  if (rgb) return `#${hex2(+rgb[1])}${hex2(+rgb[2])}${hex2(+rgb[3])}`;

  return undefined;
}

// Color condicional simple: `var <op> número ? colorA : colorB`
export interface ConditionalColor {
  variable: string;
  op: '>' | '<' | '>=' | '<=' | '==';
  threshold: number;
  whenTrue: string;
  whenFalse: string;
}

const TERNARY_RE = /^(\w+)\s*(>=|<=|==|>|<)\s*(-?[\d.]+)\s*\?\s*(.+?)\s*:\s*(.+)$/;

export function parseConditionalColor(expr: string | undefined): ConditionalColor | undefined {
  const m = expr ? TERNARY_RE.exec(expr.trim()) : null;
  if (!m) return undefined;
  const whenTrue = resolvePineColor(m[4]);
  const whenFalse = resolvePineColor(m[5]);
  if (!whenTrue || !whenFalse) return undefined;
  return { variable: m[1], op: m[2] as ConditionalColor['op'], threshold: parseFloat(m[3]), whenTrue, whenFalse };
}

export function evalCondition(value: number, op: ConditionalColor['op'], threshold: number): boolean {
  switch (op) {
    case '>':  return value > threshold;
    case '<':  return value < threshold;
    case '>=': return value >= threshold;
    case '<=': return value <= threshold;
    case '==': return value === threshold;
  }
}

// Color representativo de una expresión: estática, o la rama "false" de un
// ternario (suele ser el estado por defecto), o la primera rama resoluble.
export function staticColor(expr: string | undefined): string | undefined {
  const direct = resolvePineColor(expr);
  if (direct) return direct;
  const ternary = expr && /\?\s*(.+?)\s*:\s*(.+)$/.exec(expr);
  if (ternary) return resolvePineColor(ternary[2]) ?? resolvePineColor(ternary[1]);
  return undefined;
}

// plot.style_* → tipo de serie de Lightweight Charts
export function plotStyleToType(style: string | undefined): NonNullable<SeriesInput['type']> {
  switch (style?.trim()) {
    case 'plot.style_histogram':
    case 'plot.style_columns':
      return 'histogram';
    case 'plot.style_area':
    case 'plot.style_areabr':
      return 'area';
    default:
      return 'line';
  }
}
