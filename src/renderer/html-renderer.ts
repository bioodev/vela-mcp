import type { CandlestickData, SeriesInput, ChartConfig, ChartVisuals, PlotConfig, PointData, MultiSeriesItem } from '../types.js';
import { resolveTheme, type Theme } from '../themes.js';
import { escapeHtml, jsString, safeColor, safeJson } from '../utils/sanitize.js';
import type { OverlayPayload } from '../drawings/overlay.js';
import { DRAWINGS_JS } from './drawings-script.js';
import { dict, DEFAULT_LOCALE, type Locale } from '../i18n.js';

// Versión fijada con Subresource Integrity: si el CDN sirve otro contenido, el navegador lo rechaza.
export const LIGHTWEIGHT_CHARTS_CDN =
  'https://unpkg.com/lightweight-charts@5.2.0/dist/lightweight-charts.standalone.production.js';
const LIGHTWEIGHT_CHARTS_SRI = 'sha384-q1KYLSKHgBnW5tWYGGR8+6YV4/iPy31dILoF2I1OD7XiVUvHEp/TaxIQVmB0j3R2';

function detectLayout(series: SeriesInput[], config: ChartConfig): 'single' | 'dual' | 'triple' {
  if (config.layout && config.layout !== 'auto') return config.layout;
  const panels = series.filter(s => s.position === 'panel');
  // auto: all panel series share a single panel (dual). triple only when explicitly set.
  return panels.length === 0 ? 'single' : 'dual';
}

function seriesColor(index: number): string {
  const palette = ['#2196f3', '#ff9800', '#4caf50', '#e91e63', '#9c27b0', '#00bcd4'];
  return palette[index % palette.length];
}

function buildPanelHeights(layout: 'single' | 'dual' | 'triple', totalHeight: number) {
  if (layout === 'single') return { main: totalHeight, panel1: 0, panel2: 0 };
  if (layout === 'dual')   return { main: Math.round(totalHeight * 0.65), panel1: Math.round(totalHeight * 0.35), panel2: 0 };
  return { main: Math.round(totalHeight * 0.5), panel1: Math.round(totalHeight * 0.25), panel2: Math.round(totalHeight * 0.25) };
}

// ── Price scale mode → LightweightCharts.PriceScaleMode value ────────────────
function priceScaleMode(mode?: string): number {
  switch (mode) {
    case 'logarithmic': return 1;
    case 'percentage':  return 2;
    case 'indexed100':  return 3;
    default:            return 0; // normal
  }
}


// Tiempos futuros (whitespace) para desplazamientos positivos: paso = mediana de los últimos intervalos.
function futureTimes(ohlcv: CandlestickData[], count: number): number[] {
  if (count <= 0 || ohlcv.length === 0) return [];
  const diffs: number[] = [];
  for (let i = Math.max(1, ohlcv.length - 20); i < ohlcv.length; i++) diffs.push(ohlcv[i].time - ohlcv[i - 1].time);
  diffs.sort((a, b) => a - b);
  const step = diffs.length ? Math.max(1, diffs[Math.floor(diffs.length / 2)]) : 86400;
  const last = ohlcv[ohlcv.length - 1].time;
  return Array.from({ length: count }, (_, k) => last + step * (k + 1));
}

const cleanColors = (arr: (string | null | undefined)[] | undefined) => arr?.map(c => (c ? safeColor(c, '') || null : null));

// Normaliza una serie para el HTML: colores validados, sin campos desconocidos.
function seriesPayload(s: SeriesInput, fallback: string) {
  return {
    id: s.id, name: s.name, data: s.data, type: s.type ?? 'line', color: safeColor(s.color, fallback),
    colors: cleanColors(s.colors), style: s.style, lineWidth: s.lineWidth, lineStyle: s.lineStyle, histBase: s.histBase,
    priceLines: s.priceLines?.map(pl => ({ ...pl, color: pl.color ? safeColor(pl.color, '') || undefined : undefined })),
  };
}

function visualsPayload(v: ChartVisuals | undefined) {
  if (!v) return {};
  return {
    legend: v.legend,
    fills: v.fills?.map(f => ({ ...f, colors: cleanColors(f.colors) })),
    markers: v.markers?.map(m => ({ ...m, items: m.items.map(it => ({ ...it, color: safeColor(it.color, '#2196f3') })) })),
    backgrounds: v.backgrounds?.map(b => ({ ...b, colors: cleanColors(b.colors) })),
    barColors: cleanColors(v.barColors),
  };
}

// ── Render estándar (time-based OHLCV) ───────────────────────────────────────
function renderStandardChart(
  ohlcv: CandlestickData[],
  series: SeriesInput[],
  config: ChartConfig,
  theme: Theme,
  bg: string, textColor: string, gridColor: string,
  visuals?: ChartVisuals,
  overlay?: OverlayPayload,
): string {
  const layout = detectLayout(series, config);
  const candleType = config.candleType ?? 'candlestick';
  const showVolume = config.showVolume !== false;
  const scaleMode = priceScaleMode(config.priceScale);

  const overlaySeries = series.filter(s => s.position !== 'panel');
  const panelSeries   = series.filter(s => s.position === 'panel');

  const future = futureTimes(ohlcv, Math.min(500, visuals?.futureBars ?? 0));
  // All panel series share panel1. panel2 only used when layout is explicitly 'triple'.
  const half        = Math.ceil(panelSeries.length / 2);
  const panel1Src   = layout === 'triple' ? panelSeries.slice(0, half)      : panelSeries;
  const panel2Src   = layout === 'triple' ? panelSeries.slice(half)         : [];

  return `
  var ohlcv = ${safeJson(ohlcv)};
  var times = ohlcv.map(function(c) { return c.time; }).concat(${safeJson(future)});
  var overlaySeries = ${safeJson(overlaySeries.map((s, i) => seriesPayload(s, seriesColor(i))))};
  var panel1Series = ${safeJson(panel1Src.map((s, i) => seriesPayload(s, seriesColor(i + overlaySeries.length))))};
  var panel2Series = ${safeJson(panel2Src.map((s, i) => seriesPayload(s, seriesColor(i + overlaySeries.length + half))))};
  var visuals = ${safeJson(visualsPayload(visuals))};
  var BORDER = ${jsString(theme.border)};

  var chartOptions = {
    autoSize: true,
    localization: LOCALIZATION,
    layout: { background: { type: 'solid', color: ${jsString(bg)} }, textColor: ${jsString(textColor)} },
    grid: { vertLines: { color: ${jsString(gridColor)} }, horzLines: { color: ${jsString(gridColor)} } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    leftPriceScale: { visible: false },
    rightPriceScale: { borderColor: BORDER, mode: ${scaleMode}, minimumWidth: 80 },
    timeScale: { borderColor: BORDER, timeVisible: true, rightOffset: 5 },
  };

  var mainChart = LightweightCharts.createChart(document.getElementById('main-chart'), chartOptions);
  window.__charts.push(mainChart);

  var LINE_STYLE = { solid: 0, dotted: 1, dashed: 2 };

  // Serie alineada a times: el warm-up (NaN/null) se emite como whitespace ({ time })
  // para que todos los paneles tengan los mismos índices lógicos y el scroll quede sincronizado.
  // En líneas, LWC pinta cada tramo con el color de su punto inicial y une los huecos: el punto
  // anterior a un hueco se vuelve transparente (corta la línea, como plot.style_linebr) y el color
  // por barra se toma de la barra siguiente (en Pine el color de la barra i es el del tramo que llega a i).
  function plotAligned(chart, s, legend) {
    var segmented = (s.type || 'line') === 'line' && s.style !== 'circles';
    var colorKey = s.type === 'area' ? 'lineColor' : 'color';
    var n = s.data.length;
    var mapped = times.map(function(t, i) {
      var v = s.data[i];
      if (v == null || isNaN(v)) return { time: t };
      var point = { time: t, value: v };
      var col = s.colors ? s.colors[i] : null;
      if (segmented) {
        var nx = s.data[i + 1];
        if (i + 1 < n && (nx == null || isNaN(nx))) col = 'rgba(0,0,0,0)';
        else if (s.colors && i + 1 < n && s.colors[i + 1]) col = s.colors[i + 1];
      }
      if (col) point[colorKey] = col;
      return point;
    });
    var lastV = s.data[ohlcv.length - 1];
    var hasLast = lastV != null && !isNaN(lastV);
    var ser;
    if (s.style || s.lineWidth || s.lineStyle || s.histBase) {
      var common = { title: '', priceLineVisible: false, lastValueVisible: hasLast };
      var lw = s.lineWidth || 1;
      if (s.type === 'histogram') {
        ser = chart.addSeries(LightweightCharts.HistogramSeries, Object.assign(common, { color: s.color, base: s.histBase || 0 }));
      } else if (s.type === 'area') {
        ser = chart.addSeries(LightweightCharts.AreaSeries, Object.assign(common, { lineColor: s.color, topColor: fade(s.color, 0.35), bottomColor: fade(s.color, 0), lineWidth: lw }));
      } else {
        var dots = s.style === 'circles';
        ser = chart.addSeries(LightweightCharts.LineSeries, Object.assign(common, {
          color: s.color, lineWidth: lw, lineStyle: LINE_STYLE[s.lineStyle] || 0,
          lineType: s.style === 'stepline' ? 1 : 0, lineVisible: !dots,
          pointMarkersVisible: dots, pointMarkersRadius: dots ? Math.max(1.5, lw + 0.5) : undefined,
          crosshairMarkerVisible: !dots,
        }));
      }
    } else {
      ser = addTypedSeries(chart, s.type, s.color, '', mapped);
      ser.applyOptions({ priceLineVisible: false, lastValueVisible: hasLast });
    }
    ser.setData(mapped);
    (s.priceLines || []).forEach(function(pl) {
      ser.createPriceLine({ price: pl.price, color: pl.color || BORDER, lineWidth: pl.lineWidth || 1, lineStyle: LINE_STYLE[pl.lineStyle || 'dashed'], axisLabelVisible: true, title: pl.title || '' });
    });
    if (s.id) seriesById[s.id] = ser;
    if (legend) legend.add(s.name, s.colors ? null : s.color, ser, s);
    return ser;
  }
  var seriesById = {};

  // ── Relleno entre dos curvas (fill) y fondo por barra (bgcolor): series personalizadas ──
  function BandView() { this._data = null; }
  BandView.prototype.renderer = function() { var self = this; return { draw: function(target, toY) { drawBand(self._data, target, toY); } }; };
  BandView.prototype.update = function(data) { this._data = data; };
  BandView.prototype.priceValueBuilder = function(row) { return [row.lo, row.hi, row.hi]; };
  BandView.prototype.isWhitespace = function(row) { return row.hi == null || row.lo == null; };
  BandView.prototype.defaultOptions = function() { return { color: 'rgba(0,0,0,0)' }; };
  // Cada tramo entre dos barras contiguas se pinta con el color de la barra izquierda;
  // los tramos consecutivos del mismo color forman un solo polígono (sin costuras).
  function drawBand(data, target, toY) {
    if (!data || !data.visibleRange) return;
    target.useBitmapCoordinateSpace(function(scope) {
      var ctx = scope.context, hr = scope.horizontalPixelRatio, vr = scope.verticalPixelRatio;
      var bars = data.bars, last = Math.min(bars.length - 1, data.visibleRange.to + 1);
      var i = Math.max(0, data.visibleRange.from - 1);
      while (i < last) {
        var a = bars[i];
        if (bars[i + 1].time !== a.time + 1) { i++; continue; }
        var color = a.originalData.c, pts = [a], j = i + 1;
        pts.push(bars[j]);
        while (j < last && bars[j + 1].time === bars[j].time + 1 && bars[j].originalData.c === color) { j++; pts.push(bars[j]); }
        ctx.fillStyle = color;
        ctx.beginPath();
        pts.forEach(function(p, k) { var x = p.x * hr, y = toY(p.originalData.hi) * vr; if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        for (var k = pts.length - 1; k >= 0; k--) ctx.lineTo(pts[k].x * hr, toY(pts[k].originalData.lo) * vr);
        ctx.closePath();
        ctx.fill();
        i = j;
      }
    });
  }
  function addFill(chart, f) {
    var ser = chart.addCustomSeries(new BandView(), { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    ser.setData(times.map(function(t, i) {
      var a = f.upper[i], b = f.lower[i];
      if (a == null || b == null || isNaN(a) || isNaN(b) || !f.colors[i]) return { time: t };
      return { time: t, hi: Math.max(a, b), lo: Math.min(a, b), c: f.colors[i] };
    }));
  }

  function BgView() { this._data = null; }
  BgView.prototype.renderer = function() { var self = this; return { draw: function(target) { drawBg(self._data, target); } }; };
  BgView.prototype.update = function(data) { this._data = data; };
  BgView.prototype.priceValueBuilder = function() { return [0]; };
  BgView.prototype.isWhitespace = function(row) { return !row.c; };
  BgView.prototype.defaultOptions = function() { return { color: 'rgba(0,0,0,0)' }; };
  function drawBg(data, target) {
    if (!data || !data.visibleRange) return;
    target.useBitmapCoordinateSpace(function(scope) {
      var ctx = scope.context, hr = scope.horizontalPixelRatio, h = scope.bitmapSize.height, w = data.barSpacing * hr;
      for (var i = data.visibleRange.from; i < data.visibleRange.to; i++) {
        var b = data.bars[i]; if (!b) continue;
        ctx.fillStyle = b.originalData.c;
        ctx.fillRect(Math.round(b.x * hr - w / 2), 0, Math.ceil(w), h);
      }
    });
  }
  function addBackground(chart, bgItem) {
    var ser = chart.addCustomSeries(new BgView(), { priceScaleId: 'vela-bg', priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    chart.priceScale('vela-bg').applyOptions({ visible: false, scaleMargins: { top: 0, bottom: 0 } });
    ser.setData(times.map(function(t, i) { return bgItem.colors[i] ? { time: t, c: bgItem.colors[i] } : { time: t }; }));
  }

  function addMarkers(pane, defaultSeries) {
    var groups = {};
    (visuals.markers || []).filter(function(m) { return m.pane === pane; }).forEach(function(m) {
      var key = m.seriesId && seriesById[m.seriesId] ? m.seriesId : '__default';
      groups[key] = (groups[key] || []).concat(m.items);
    });
    Object.keys(groups).forEach(function(key) {
      var target = key === '__default' ? defaultSeries : seriesById[key];
      if (!target) return;
      var items = groups[key].slice().sort(function(a, b) { return a.i - b.i; }).map(function(m) {
        var out = { time: times[m.i], position: m.position, shape: m.shape, color: m.color, size: m.size || 1 };
        if (m.text) out.text = m.text;
        if (m.price != null) out.price = m.price;
        return out;
      });
      LightweightCharts.createSeriesMarkers(target, items);
    });
  }

  // ── Leyenda por panel (título del indicador + series con su valor bajo el cursor) ──
  function Legend(containerId, chart, title) {
    var box = document.createElement('div');
    box.className = 'legend';
    if (title) { var t = document.createElement('div'); t.className = 'legend-title'; t.textContent = title; box.appendChild(t); }
    var items = [];
    var el = document.getElementById(containerId);
    this.add = function(name, color, ser, s) {
      var row = document.createElement('div'); row.className = 'legend-row';
      var sw = document.createElement('span'); sw.className = 'sw';
      sw.style.background = color || (s.colors && s.colors.filter(Boolean).slice(-1)[0]) || BORDER;
      var nm = document.createElement('span'); nm.textContent = name;
      var val = document.createElement('span'); val.className = 'val';
      row.appendChild(sw); row.appendChild(nm); row.appendChild(val); box.appendChild(row);
      items.push({ ser: ser, val: val, sw: sw, s: s });
    };
    function fmt(v) { return v == null || isNaN(v) ? '' : velaNum(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 4); }
    // Sin cursor: valor de la última vela (vacío si la serie es na ahí).
    function show(param) {
      items.forEach(function(it) {
        var d = param && param.seriesData ? param.seriesData.get(it.ser) : null;
        var v = d ? d.value : it.s.data[ohlcv.length - 1];
        it.val.textContent = fmt(v);
        var c = it.s.colors ? it.s.colors[d ? times.indexOf(param.time) : ohlcv.length - 1] : null;
        if (c && c !== 'rgba(0,0,0,0)') it.sw.style.background = c;
      });
    }
    this.mount = function() {
      if (!title && !items.length) return;
      el.appendChild(box);
      show(null);
      chart.subscribeCrosshairMove(function(param) { show(param && param.time !== undefined ? param : null); });
    };
  }

  var UP = ${jsString(theme.up)};
  var DOWN = ${jsString(theme.down)};
  var legendMain = new Legend('main-chart', mainChart, (visuals.legend || {}).overlay);

  (visuals.backgrounds || []).filter(function(b) { return b.pane === 'overlay'; }).forEach(function(b) { addBackground(mainChart, b); });
  (visuals.fills || []).filter(function(f) { return f.pane === 'overlay'; }).forEach(function(f) { addFill(mainChart, f); });

  var whitespace = times.slice(ohlcv.length).map(function(t) { return { time: t }; });
  var candles = ohlcv;
  if (visuals.barColors) {
    candles = ohlcv.map(function(c, i) { var col = visuals.barColors[i]; return col ? Object.assign({}, c, { color: col, borderColor: col, wickColor: col }) : c; });
  }
  var priceSeries;
  var candleType = ${jsString(candleType)};
  if (candleType === 'bar') {
    priceSeries = mainChart.addSeries(LightweightCharts.BarSeries, { upColor: UP, downColor: DOWN });
    priceSeries.setData(candles.concat(whitespace));
  } else if (candleType === 'line') {
    priceSeries = mainChart.addSeries(LightweightCharts.LineSeries, { color: UP });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }).concat(whitespace));
  } else if (candleType === 'area') {
    priceSeries = mainChart.addSeries(LightweightCharts.AreaSeries, { lineColor: UP, topColor: fade(UP, 0.4), bottomColor: fade(UP, 0) });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }).concat(whitespace));
  } else if (candleType === 'baseline') {
    priceSeries = mainChart.addSeries(LightweightCharts.BaselineSeries, { baseValue: { type: 'price', price: ohlcv[0].close } });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }).concat(whitespace));
  } else {
    priceSeries = mainChart.addSeries(LightweightCharts.CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN });
    priceSeries.setData(candles.concat(whitespace));
  }

  ${showVolume ? `
  var volumeSeries = mainChart.addSeries(LightweightCharts.HistogramSeries, {
    color: 'rgba(38,166,154,0.3)',
    priceFormat: { type: 'volume' },
    priceScaleId: 'volume',
    lastValueVisible: false,
    priceLineVisible: false,
  });
  mainChart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  // El precio deja libre la franja inferior del volumen.
  mainChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.2 } });
  volumeSeries.setData(ohlcv.filter(function(c) { return c.volume != null; }).map(function(c) {
    return { time: c.time, value: c.volume, color: fade(c.close >= c.open ? UP : DOWN, 0.28) };
  }));
  ` : ''}

  overlaySeries.forEach(function(s) { plotAligned(mainChart, s, legendMain); });
  addMarkers('overlay', priceSeries);
  ${overlay ? `${DRAWINGS_JS}
  attachDrawings(priceSeries, ${safeJson(overlay)}, ohlcv);` : ''}
  legendMain.mount();

  mainChart.timeScale().fitContent();

  function buildPanel(id, list, timeVisible, title, withVisuals) {
    var chart = LightweightCharts.createChart(document.getElementById(id), chartOptions);
    window.__charts.push(chart);
    chart.timeScale().applyOptions({ visible: timeVisible });
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.16, bottom: 0.06 } });
    var legend = new Legend(id, chart, title);
    if (withVisuals) {
      (visuals.backgrounds || []).filter(function(b) { return b.pane === 'panel'; }).forEach(function(b) { addBackground(chart, b); });
      (visuals.fills || []).filter(function(f) { return f.pane === 'panel'; }).forEach(function(f) { addFill(chart, f); });
    }
    var first = null;
    list.forEach(function(s) { var ser = plotAligned(chart, s, legend); first = first || ser; });
    if (withVisuals && first) addMarkers('panel', first);
    legend.mount();
    chart.timeScale().fitContent();
    return chart;
  }

  ${layout !== 'single' ? `var panel1Chart = buildPanel('panel1-chart', panel1Series, ${layout !== 'triple'}, (visuals.legend || {}).panel, true);` : ''}
  ${layout === 'triple' ? `var panel2Chart = buildPanel('panel2-chart', panel2Series, true, '', false);` : ''}

  ${layout !== 'single' ? `
  mainChart.timeScale().subscribeVisibleLogicalRangeChange(function(range) {
    if (range) panel1Chart.timeScale().setVisibleLogicalRange(range);
    ${layout === 'triple' ? 'if (range) panel2Chart.timeScale().setVisibleLogicalRange(range);' : ''}
  });
  ` : ''}
  `;
}

// ── Render yield curve ────────────────────────────────────────────────────────
function renderYieldCurveChart(
  points: PointData[],
  series: SeriesInput[],
  config: ChartConfig,
  theme: Theme,
  bg: string, textColor: string, gridColor: string,
): string {
  const scaleMode = priceScaleMode(config.priceScale);
  const pointsJson  = safeJson(points);
  const extraJson   = safeJson(series.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i + 1)) })));

  return `
  var points = ${pointsJson};
  var extraSeries = ${extraJson};

  var yieldChart = LightweightCharts.createYieldCurveChart(document.getElementById('main-chart'), {
    autoSize: true,
    localization: LOCALIZATION,
    layout: { background: { type: 'solid', color: ${jsString(bg)} }, textColor: ${jsString(textColor)} },
    grid: { vertLines: { color: ${jsString(gridColor)} }, horzLines: { color: ${jsString(gridColor)} } },
    leftPriceScale: { visible: false },
    // El gráfico de curva de rendimiento oculta la escala derecha por defecto (y muestra la izquierda).
    rightPriceScale: { visible: true, borderColor: ${jsString(theme.border)}, mode: ${scaleMode}, minimumWidth: 80, scaleMargins: { top: 0.12, bottom: 0.12 } },
    timeScale: { borderColor: ${jsString(theme.border)}, rightOffset: 3 },
    yieldCurve: { baseResolution: 1, minimumTimeRange: 10, startTimeRange: 3 },
    handleScroll: true,
    handleScale: true,
  });

  window.__charts.push(yieldChart);
  // Puntos exactamente sobre cada plazo (pointMarkers); los marcadores solo llevan el texto, encima.
  var mainLine = yieldChart.addSeries(LightweightCharts.LineSeries, { color: '#2196f3', lineWidth: 2, pointMarkersVisible: true, pointMarkersRadius: 3.5 });
  mainLine.setData(points);

  extraSeries.forEach(function(s) {
    var ser = yieldChart.addSeries(LightweightCharts.LineSeries, { color: s.color, lineWidth: 1, title: s.name });
    ser.setData(s.data);
  });

  // Márgenes horizontales: el primer plazo no debe tocar el borde (la escala es lineal en meses).
  function fitYield() {
    var first = yieldChart.timeScale().timeToIndex(points[0].time, true);
    var last = yieldChart.timeScale().timeToIndex(points[points.length - 1].time, true);
    if (first === null || last === null) { yieldChart.timeScale().fitContent(); return; }
    var ypad = Math.max(1, (last - first) * 0.05);
    yieldChart.timeScale().setVisibleLogicalRange({ from: first - ypad, to: last + ypad });
  }
  fitYield();
  window.__afterFit = fitYield;

  // Etiqueta de cada plazo (1M, 6M, 2Y…) como marcador de tamaño 0 (solo texto). Los plazos cortos quedan
  // muy juntos: solo se rotulan los que distan al menos 26 px del anterior rotulado.
  function tenorLabel(m) {
    if (m < 12 || m % 12 !== 0) return m + ${jsString(dict(config.locale).tenorMonth)};
    return (m / 12) + ${jsString(dict(config.locale).tenorYear)};
  }
  var tenorMarkers = LightweightCharts.createSeriesMarkers(mainLine, []);
  function refreshTenorMarkers() {
    var lastX = -1e9;
    tenorMarkers.setMarkers(points.map(function(p) {
      var x = yieldChart.timeScale().logicalToCoordinate(p.time);
      var show = x !== null && x - lastX >= 26;
      if (show) lastX = x;
      // Texto unos px por encima del punto (posición por precio, recalculada al cambiar la escala).
      var y = mainLine.priceToCoordinate(p.value);
      var price = y === null ? p.value : mainLine.coordinateToPrice(y - 18);
      return { time: p.time, position: 'atPriceTop', price: price === null ? p.value : price, shape: 'circle', color: '#2196f3', size: 0, text: show ? tenorLabel(p.time) : '' };
    }));
  }
  refreshTenorMarkers();
  yieldChart.timeScale().subscribeVisibleLogicalRangeChange(refreshTenorMarkers);
  yieldChart.timeScale().subscribeSizeChange(refreshTenorMarkers);
  `;
}

// ── Render options (price-based horizontal axis) ──────────────────────────────
function renderOptionsChart(
  points: PointData[],
  series: SeriesInput[],
  config: ChartConfig,
  theme: Theme,
  bg: string, textColor: string, gridColor: string,
): string {
  const scaleMode = priceScaleMode(config.priceScale);
  const pointsJson = safeJson(points);
  const extraJson  = safeJson(series.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i + 1)) })));

  return `
  var points = ${pointsJson};
  var extraSeries = ${extraJson};

  var optChart = LightweightCharts.createOptionsChart(document.getElementById('main-chart'), {
    autoSize: true,
    localization: LOCALIZATION,
    layout: { background: { type: 'solid', color: ${jsString(bg)} }, textColor: ${jsString(textColor)} },
    grid: { vertLines: { color: ${jsString(gridColor)} }, horzLines: { color: ${jsString(gridColor)} } },
    leftPriceScale: { visible: false },
    rightPriceScale: { borderColor: ${jsString(theme.border)}, mode: ${scaleMode}, minimumWidth: 80 },
    timeScale: { borderColor: ${jsString(theme.border)}, rightOffset: 3 },
  });

  window.__charts.push(optChart);
  var mainLine = optChart.addSeries(LightweightCharts.LineSeries, { color: '#2196f3', lineWidth: 2 });
  mainLine.setData(points);

  extraSeries.forEach(function(s) {
    var ser = addTypedSeries(optChart, s.type, s.color, s.name, s.data);
    ser.setData(s.data);
  });

  optChart.timeScale().fitContent();
  var ovr = optChart.timeScale().getVisibleLogicalRange();
  if (ovr) optChart.timeScale().setVisibleLogicalRange({ from: ovr.from + 0.5, to: ovr.to - 0.5 });
  `;
}

// ── Render multi-series comparison (no OHLCV) ─────────────────────────────────
function renderMultiSeriesChart(
  items: MultiSeriesItem[],
  config: ChartConfig,
  theme: Theme,
  bg: string, textColor: string, gridColor: string,
): string {
  const scaleMode = priceScaleMode(config.priceScale);
  const itemsJson = safeJson(items.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i)) })));

  return `
  var items = ${itemsJson};

  var chart = LightweightCharts.createChart(document.getElementById('main-chart'), {
    autoSize: true,
    localization: LOCALIZATION,
    layout: { background: { type: 'solid', color: ${jsString(bg)} }, textColor: ${jsString(textColor)} },
    grid: { vertLines: { color: ${jsString(gridColor)} }, horzLines: { color: ${jsString(gridColor)} } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    leftPriceScale: { visible: false },
    rightPriceScale: { borderColor: ${jsString(theme.border)}, mode: ${scaleMode}, minimumWidth: 80 },
    timeScale: { borderColor: ${jsString(theme.border)}, timeVisible: true, rightOffset: 5 },
  });
  window.__charts.push(chart);

  items.forEach(function(s) {
    var ser = addTypedSeries(chart, s.type, s.color, s.name, s.data, s.priceFormat);
    ser.setData(s.data);
  });

  chart.timeScale().fitContent();
  var mvr = chart.timeScale().getVisibleLogicalRange();
  if (mvr) chart.timeScale().setVisibleLogicalRange({ from: mvr.from + 0.5, to: mvr.to - 0.5 });
  `;
}

// ── Entry point ───────────────────────────────────────────────────────────────
export function renderHtml(
  ohlcv: CandlestickData[],
  series: SeriesInput[],
  config: ChartConfig,
  _plots: PlotConfig[],
  pointData?: PointData[],
  multiSeries?: MultiSeriesItem[],
  visuals?: ChartVisuals,
  overlay?: OverlayPayload,
): string {
  const theme     = resolveTheme(config.theme, config);
  const bg        = theme.background;
  const textColor = theme.text;
  const gridColor = theme.grid;
  const chartType = config.chartType ?? 'standard';

  const layout = detectLayout(series, config);

  // CSS flex proportions for panel layout (unitless, treated as ratios)
  const flexMain   = layout === 'single' ? 1 : layout === 'dual' ? 65 : 50;
  const flexPanel1 = layout === 'dual'   ? 35 : layout === 'triple' ? 25 : 0;
  const flexPanel2 = layout === 'triple' ? 25 : 0;

  let chartScript: string;
  let extraPanels = '';

  if (chartType === 'yield-curve') {
    chartScript = renderYieldCurveChart(pointData ?? [], series, config, theme, bg, textColor, gridColor);
  } else if (chartType === 'options') {
    chartScript = renderOptionsChart(pointData ?? [], series, config, theme, bg, textColor, gridColor);
  } else if (multiSeries && multiSeries.length > 0 && ohlcv.length === 0) {
    chartScript = renderMultiSeriesChart(multiSeries, config, theme, bg, textColor, gridColor);
  } else {
    chartScript = renderStandardChart(ohlcv, series, config, theme, bg, textColor, gridColor, visuals, overlay);
    if (flexPanel1 > 0) extraPanels += `<div id="panel1-chart" class="chart-panel" style="flex:${flexPanel1}"></div>`;
    if (flexPanel2 > 0) extraPanels += `<div id="panel2-chart" class="chart-panel" style="flex:${flexPanel2}"></div>`;
  }

  const locale: Locale = config.locale ?? DEFAULT_LOCALE;
  const T = dict(locale);
  const chartTypeLabel = chartType === 'yield-curve' ? T.badgeYield : chartType === 'options' ? T.badgeOptions : '';

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(config.symbol)} — ${escapeHtml(config.timeframe)}</title>
<script src="${LIGHTWEIGHT_CHARTS_CDN}" integrity="${LIGHTWEIGHT_CHARTS_SRI}" crossorigin="anonymous"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: ${bg}; color: ${textColor}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; overflow: hidden; }
  #wrapper { display: flex; flex-direction: column; width: 100vw; width: 100dvw; height: 100vh; height: 100dvh; }
  .chart-panel { width: 100%; min-height: 0; position: relative; }
  .chart-panel + .chart-panel { border-top: 1px solid ${theme.border}; }
  .legend { position: absolute; top: 6px; left: 10px; right: 110px; z-index: 3; pointer-events: none; font-size: 12px; line-height: 1.6; padding: 2px 6px; display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; text-shadow: 0 0 3px ${bg}, 0 0 6px ${bg}; }
  .legend-title { font-weight: 600; opacity: 0.95; }
  .legend-row { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .legend .sw { width: 10px; height: 3px; border-radius: 2px; display: inline-block; }
  .legend .val { opacity: 0.75; font-variant-numeric: tabular-nums; }
  #header { height: 36px; padding: 0 16px; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid ${theme.border}; flex-shrink: 0; }
  #header .symbol { font-size: 15px; font-weight: 600; }
  #header .tf { font-size: 13px; opacity: 0.6; }
  #header .type-badge { font-size: 11px; background: rgba(33,150,243,0.15); color: #2196f3; border-radius: 4px; padding: 2px 6px; }
  #header .spacer { flex: 1; }
  #btn-export { display: flex; align-items: center; gap: 5px; padding: 4px 10px; border: 1px solid ${theme.border}; border-radius: 4px; background: transparent; color: ${textColor}; font-size: 12px; cursor: pointer; opacity: 0.7; transition: opacity 0.15s; }
  #btn-export:hover { opacity: 1; }
  #btn-export svg { width: 13px; height: 13px; }
</style>
</head>
<body>
<div id="wrapper">
  <div id="header">
    <span class="symbol">${escapeHtml(config.symbol)}</span>
    <span class="tf">${escapeHtml(config.timeframe)}</span>
    ${chartTypeLabel ? `<span class="type-badge">${chartTypeLabel}</span>` : ''}
    <span class="spacer"></span>
    <button id="btn-export" title="${escapeHtml(T.exportTitle)}">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M8 2v8M5 7l3 3 3-3M2 11v2a1 1 0 001 1h10a1 1 0 001-1v-2"/>
      </svg>
      PNG
    </button>
  </div>
  <div id="main-chart" class="chart-panel" style="flex:${flexMain}"></div>
  ${extraPanels}
</div>
<script>
(function() {
  // Helper: create a series with type-correct options and optional priceFormat
  function addTypedSeries(chart, type, color, title, data, priceFormat) {
    var values = data.filter(function(d) { return d.value != null; });
    var baseValue = values.length > 0 ? values[Math.floor(values.length / 2)].value : 0;
    var pf = priceFormat || null;
    var ser;
    switch (type) {
      case 'area':
        ser = chart.addSeries(LightweightCharts.AreaSeries, {
          lineColor: color,
          topColor: fade(color, 0.4),
          bottomColor: fade(color, 0),
          lineWidth: 2,
          title: title,
        });
        break;
      case 'histogram':
        ser = chart.addSeries(LightweightCharts.HistogramSeries, {
          color: color,
          title: title,
        });
        break;
      case 'baseline':
        ser = chart.addSeries(LightweightCharts.BaselineSeries, {
          baseValue: { type: 'price', price: baseValue },
          topLineColor: color,
          topFillColor1: fade(color, 0.28),
          topFillColor2: fade(color, 0.05),
          bottomLineColor: '#ef5350',
          bottomFillColor1: 'rgba(239,83,80,0.05)',
          bottomFillColor2: 'rgba(239,83,80,0.28)',
          title: title,
        });
        break;
      default:
        ser = chart.addSeries(LightweightCharts.LineSeries, {
          color: color,
          lineWidth: 2,
          title: title,
        });
    }
    if (pf) ser.applyOptions({ priceFormat: pf });
    return ser;
  }

  // Color con opacidad multiplicada por k (acepta #rgb, #rrggbb, #rrggbbaa y rgb()/rgba()).
  function fade(c, k) {
    var r, g, b, a = 1, m;
    if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c))) { var n = parseInt(m[1], 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; if (m[2]) a = parseInt(m[2], 16) / 255; }
    else if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c))) { r = parseInt(m[1] + m[1], 16); g = parseInt(m[2] + m[2], 16); b = parseInt(m[3] + m[3], 16); }
    else if ((m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c))) { r = +m[1]; g = +m[2]; b = +m[3]; if (m[4] != null) a = +m[4]; }
    else return c;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (+(a * k).toFixed(3)) + ')';
  }

  // Idioma: separador decimal y fechas del eje según options.locale (el eje de precios usa la misma coma que las etiquetas).
  var LOCALE_TAG = ${jsString(T.tag)};
  var velaFormats = {};
  function velaNum(v, digits) {
    var f = velaFormats[digits] || (velaFormats[digits] = new Intl.NumberFormat(LOCALE_TAG, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false, signDisplay: 'negative' }));
    return f.format(v);
  }
  var LOCALIZATION = { locale: LOCALE_TAG, priceFormatter: function(p) { var a = Math.abs(p); return velaNum(p, a === 0 || a >= 1 ? 2 : a >= 0.01 ? 4 : 6); } };

  window.__charts = [];
  ${chartScript}

  // autoSize puede medir el contenedor después de crear el gráfico: reajustar al ancho final
  requestAnimationFrame(function() {
    if (window.__afterFit) window.__afterFit();
    else window.__charts.forEach(function(c) { c.timeScale().fitContent(); });
  });

  // Export button
  document.getElementById('btn-export').addEventListener('click', function() {
    var canvases = window.__charts.map(function(c) { return c.takeScreenshot(); });
    if (!canvases.length) return;

    var headerH = 36;
    var totalH = canvases.reduce(function(s, c) { return s + c.height; }, 0) + headerH;
    var out = document.createElement('canvas');
    out.width = canvases[0].width;
    out.height = totalH;
    var ctx = out.getContext('2d');

    // Draw header background + text
    ctx.fillStyle = ${jsString(bg)};
    ctx.fillRect(0, 0, out.width, headerH);
    ctx.fillStyle = ${jsString(textColor)};
    ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(${jsString(config.symbol)}, 16, 23);
    ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.globalAlpha = 0.6;
    ctx.fillText(${jsString(config.timeframe)}, 16 + ctx.measureText(${jsString(config.symbol + '  ')}).width + 4, 23);
    ctx.globalAlpha = 1;

    // Draw chart canvases below header
    var y = headerH;
    canvases.forEach(function(c) { ctx.drawImage(c, 0, y); y += c.height; });

    var link = document.createElement('a');
    var slug = ${jsString(config.symbol)}.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    link.download = slug + '-' + ${jsString(config.timeframe)}.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() + '.png';
    link.href = out.toDataURL('image/png');
    link.click();
  });
})();
</script>
</body>
</html>`;
}
