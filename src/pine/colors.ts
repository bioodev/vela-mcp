// Colores de Pine Script v5. Internamente un color es una cadena normalizada:
// `#rrggbb` si es opaco o `rgba(r,g,b,a)` si tiene transparencia. Ambas formas pasan `isSafeColor`.

export const PINE_COLORS: Record<string, string> = {
  aqua: '#00bcd4', black: '#363a45', blue: '#2196f3', fuchsia: '#e040fb',
  gray: '#787b86', green: '#4caf50', lime: '#00e676', maroon: '#880e4f',
  navy: '#311b92', olive: '#808000', orange: '#ff9800', purple: '#9c27b0',
  red: '#ff5252', silver: '#b2b5be', teal: '#00897b', white: '#ffffff',
  yellow: '#ffeb3b',
};

export interface Rgba { r: number; g: number; b: number; a: number }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const hex2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');

export function formatColor({ r, g, b, a }: Rgba): string {
  const al = clamp(a, 0, 1);
  if (al >= 0.999) return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return `rgba(${clamp(Math.round(r), 0, 255)},${clamp(Math.round(g), 0, 255)},${clamp(Math.round(b), 0, 255)},${+al.toFixed(3)})`;
}

const cache = new Map<string, Rgba | undefined>();

export function parseColor(s: unknown): Rgba | undefined {
  if (typeof s !== 'string') return undefined;
  if (cache.has(s)) return cache.get(s);
  let out: Rgba | undefined;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(s);
  if (hex) out = { r: parseInt(hex[1], 16), g: parseInt(hex[2], 16), b: parseInt(hex[3], 16), a: hex[4] ? parseInt(hex[4], 16) / 255 : 1 };
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (rgba) out = { r: +rgba[1], g: +rgba[2], b: +rgba[3], a: rgba[4] !== undefined ? +rgba[4] : 1 };
  if (cache.size < 10_000) cache.set(s, out);
  return out;
}

/** Normaliza un color (hex de 6/8 dígitos o rgba) o devuelve undefined si no es un color. */
export function normalizeColor(s: unknown): string | undefined {
  const c = parseColor(s);
  return c ? formatColor(c) : undefined;
}

/** color.new(c, transp): transparencia 0 (opaco) a 100 (invisible). */
export function withTransp(color: unknown, transp: number): string | undefined {
  const c = parseColor(color);
  if (!c || transp !== transp) return undefined;
  return formatColor({ ...c, a: c.a * (1 - clamp(transp, 0, 100) / 100) });
}

export function rgb(r: number, g: number, b: number, transp = 0): string | undefined {
  if ([r, g, b, transp].some(x => x !== x)) return undefined;
  return formatColor({ r, g, b, a: 1 - clamp(transp, 0, 100) / 100 });
}

export function gradient(value: number, lo: number, hi: number, cLo: unknown, cHi: unknown): string | undefined {
  const a = parseColor(cLo), b = parseColor(cHi);
  if (!a || !b || value !== value) return undefined;
  const t = hi === lo ? 0 : clamp((value - lo) / (hi - lo), 0, 1);
  return formatColor({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t });
}

/** Mismo color con opacidad multiplicada por `k` (para rellenos derivados). */
export function fade(color: string, k: number): string {
  const c = parseColor(color);
  return c ? formatColor({ ...c, a: c.a * k }) : color;
}
