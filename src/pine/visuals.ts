// Convierte las salidas del intérprete (plot, plotshape, hline, fill, bgcolor, barcolor)
// en series y elementos visuales para el renderer.
import type { CandlestickData, ChartMarker, ChartVisuals, Pane, SeriesInput, Signal } from '../types.js';
import type { PineResult, PlotOut, Ref } from './interp.js';

const PALETTE = ['#2196f3', '#ff9800', '#4caf50', '#e91e63', '#9c27b0', '#00bcd4'];
const INVISIBLE = 'rgba(0,0,0,0)';

const SHAPES: Record<string, ChartMarker['shape']> = {
  triangleup: 'arrowUp', arrowup: 'arrowUp', labelup: 'arrowUp',
  triangledown: 'arrowDown', arrowdown: 'arrowDown', labeldown: 'arrowDown',
  circle: 'circle', cross: 'circle', xcross: 'circle',
  square: 'square', diamond: 'square', flag: 'square',
};
const SIZES: Record<string, number> = { tiny: 0.6, small: 0.85, normal: 1.1, auto: 1, large: 1.5, huge: 2 };

/** Desplaza un array `offset` barras (positivo = hacia el futuro) sobre una longitud total. */
function shift<V>(arr: V[], offset: number, total: number, fill: V): V[] {
  const out = new Array<V>(total).fill(fill);
  for (let i = 0; i < arr.length; i++) {
    const j = i + offset;
    if (j >= 0 && j < total) out[j] = arr[i];
  }
  return out;
}

export interface PineVisualOutput {
  series: SeriesInput[];
  visuals: ChartVisuals;
  signals: Signal[];
  plotNames: string[];
  title: string;
}

export function toVisuals(res: PineResult, data: CandlestickData[]): PineVisualOutput {
  const n = data.length;
  const offsets = [...res.plots.map(p => p.offset), ...res.shapes.map(s => s.offset), ...res.bgcolors.map(b => b.offset)];
  const futureBars = Math.min(500, Math.max(0, ...offsets));
  const total = n + futureBars;
  const indicatorPane: Pane = res.overlay ? 'overlay' : 'panel';
  const paneOf = (force: boolean): Pane => (force ? 'overlay' : indicatorPane);

  const series: SeriesInput[] = [];
  const firstSeriesId: Partial<Record<Pane, string>> = {};
  res.plots.forEach((p, k) => {
    if (!p.display) return;
    const pane = paneOf(p.forceOverlay);
    const base = p.colors.find(c => c) ?? PALETTE[k % PALETTE.length];
    const perBar = p.colors.some(c => c !== undefined && c !== base);
    const id = `p${p.id}`;
    firstSeriesId[pane] ??= id;
    const type: SeriesInput['type'] = p.style === 'histogram' || p.style === 'columns' ? 'histogram' : p.style === 'area' ? 'area' : 'line';
    series.push({
      id,
      name: p.title,
      data: shift(p.values, p.offset, total, NaN),
      type,
      color: base,
      position: pane,
      ...(perBar ? { colors: shift(p.colors.map(c => (c === '' ? INVISIBLE : c ?? base)), p.offset, total, null as string | null) } : {}),
      ...(type === 'line' ? { style: p.style === 'stepline' ? 'stepline' : p.style === 'circles' || p.style === 'cross' ? 'circles' : 'line' } : {}),
      lineWidth: p.linewidth,
      ...(p.linestyle !== 'solid' ? { lineStyle: p.linestyle } : {}),
      ...(type === 'histogram' && p.histbase ? { histBase: p.histbase } : {}),
    });
  });

  // hline → líneas de precio en la primera serie del panel del indicador.
  const hlines = res.hlines.filter(h => h.display && Number.isFinite(h.price));
  if (hlines.length) {
    const target = series.find(s => s.position === indicatorPane);
    if (target) target.priceLines = hlines.map(h => ({ price: h.price, title: h.title, color: h.color, lineStyle: h.linestyle, lineWidth: h.linewidth }));
  }

  const visuals: ChartVisuals = { futureBars, legend: {} };
  const legendTitle = [res.shortTitle ?? res.title, ...res.inputs.filter(i => i.type === 'int' || i.type === 'float').map(i => String(i.value))].join(' ');
  visuals.legend![indicatorPane] = legendTitle;

  // fill() entre dos plot o dos hline
  const valuesOf = (r: Ref): { values: number[]; offset: number; pane: Pane } | undefined => {
    if (r.ref === 'hline') { const h = res.hlines[r.id]; return h ? { values: new Array(n).fill(h.price), offset: 0, pane: indicatorPane } : undefined; }
    const p: PlotOut | undefined = res.plots[r.id];
    return p ? { values: p.values, offset: p.offset, pane: paneOf(p.forceOverlay) } : undefined;
  };
  visuals.fills = [];
  for (const f of res.fills) {
    const a = valuesOf(f.a), b = valuesOf(f.b);
    if (!a || !b) continue;
    const colors = f.colors.map(c => c || null);
    if (!colors.some(Boolean)) continue;
    visuals.fills.push({
      pane: a.pane,
      upper: shift(a.values, a.offset, total, NaN),
      lower: shift(b.values, b.offset, total, NaN),
      colors: shift(colors, a.offset, total, null),
      title: f.title || undefined,
    });
  }

  // plotshape → marcadores
  visuals.markers = [];
  for (const s of res.shapes) {
    const pane = paneOf(s.forceOverlay);
    const seriesId = pane === 'overlay' ? undefined : firstSeriesId[pane];
    const shape = SHAPES[s.style] ?? 'circle';
    const items: ChartMarker[] = [];
    for (let i = 0; i < n; i++) {
      if (!s.hits[i]) continue;
      const color = s.colors[i] === undefined ? '#2196f3' : s.colors[i];
      if (!color) continue;
      const j = i + s.offset;
      if (j < 0 || j >= total) continue;
      const m: ChartMarker = { i: j, shape, color, size: SIZES[s.size] ?? 1, position: 'aboveBar' };
      if (s.location === 'belowbar' || s.location === 'bottom') m.position = 'belowBar';
      if (s.location === 'absolute') {
        if (!Number.isFinite(s.values[i])) continue;
        // Flecha hacia arriba bajo el precio, hacia abajo encima; el resto centrado.
        m.position = shape === 'arrowUp' ? 'atPriceBottom' : shape === 'arrowDown' ? 'atPriceTop' : 'atPriceMiddle';
        m.price = s.values[i];
      }
      if (s.text) m.text = s.text;
      items.push(m);
    }
    if (items.length) visuals.markers.push({ pane, seriesId, items });
  }

  visuals.backgrounds = res.bgcolors
    .map(b => ({ pane: paneOf(b.forceOverlay), colors: shift(b.colors.map(c => c || null), b.offset, total, null) }))
    .filter(b => b.colors.some(Boolean));

  if (res.barcolors.length) {
    const merged = new Array<string | null>(n).fill(null);
    for (const b of res.barcolors) shift(b.colors, b.offset, n, undefined).forEach((c, i) => { if (c) merged[i] = c; });
    if (merged.some(Boolean)) visuals.barColors = merged;
  }

  const signals: Signal[] = res.signals.map(s => ({
    time: data[s.i].time, type: s.type, indicator: s.indicator, reason: s.reason, price: data[s.i].close, strength: s.strength,
  }));

  return { series, visuals, signals, plotNames: series.map(s => s.name), title: res.title };
}
