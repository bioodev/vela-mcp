import type { CandlestickData, SeriesInput, ChartConfig, ChartVisuals, PlotConfig, PointData, MultiSeriesItem } from '../types.js';
import { resolveTheme, type Theme } from '../themes.js';
import { escapeHtml, jsString, safeColor, safeJson } from '../utils/sanitize.js';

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


// ── Render estándar (time-based OHLCV) ───────────────────────────────────────
function renderStandardChart(
  ohlcv: CandlestickData[],
  series: SeriesInput[],
  config: ChartConfig,
  theme: Theme,
  bg: string, textColor: string, gridColor: string,
): string {
  const layout = detectLayout(series, config);
  const candleType = config.candleType ?? 'candlestick';
  const showVolume = config.showVolume !== false;
  const scaleMode = priceScaleMode(config.priceScale);

  const overlaySeries = series.filter(s => s.position !== 'panel');
  const panelSeries   = series.filter(s => s.position === 'panel');

  const ohlcvJson   = safeJson(ohlcv);
  const overlayJson = safeJson(overlaySeries.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i)) })));
  // All panel series share panel1. panel2 only used when layout is explicitly 'triple'.
  const half        = Math.ceil(panelSeries.length / 2);
  const panel1Src   = layout === 'triple' ? panelSeries.slice(0, half)      : panelSeries;
  const panel2Src   = layout === 'triple' ? panelSeries.slice(half)         : [];
  const panel1Json  = safeJson(panel1Src.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i + overlaySeries.length)) })));
  const panel2Json  = safeJson(panel2Src.map((s, i) => ({ ...s, color: safeColor(s.color, seriesColor(i + overlaySeries.length + half)) })));

  return `
  var ohlcv = ${ohlcvJson};
  var overlaySeries = ${overlayJson};
  var panel1Series = ${panel1Json};
  var panel2Series = ${panel2Json};

  var chartOptions = {
    autoSize: true,
    layout: { background: { type: 'solid', color: ${jsString(bg)} }, textColor: ${jsString(textColor)} },
    grid: { vertLines: { color: ${jsString(gridColor)} }, horzLines: { color: ${jsString(gridColor)} } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    leftPriceScale: { visible: false },
    rightPriceScale: { borderColor: ${jsString(theme.border)}, mode: ${scaleMode}, minimumWidth: 80 },
    timeScale: { borderColor: ${jsString(theme.border)}, timeVisible: true, rightOffset: 5 },
  };

  var mainChart = LightweightCharts.createChart(document.getElementById('main-chart'), chartOptions);
  window.__charts.push(mainChart);

  // Serie alineada a ohlcv: el warm-up (NaN/null) se emite como whitespace ({ time })
  // para que todos los paneles tengan los mismos índices lógicos y el scroll quede sincronizado.
  function plotAligned(chart, s) {
    var mapped = ohlcv.map(function(c, i) {
      var v = s.data[i];
      if (v == null || isNaN(v)) return { time: c.time };
      var point = { time: c.time, value: v };
      if (s.colors && s.colors[i]) point.color = s.colors[i];
      return point;
    });
    var ser = addTypedSeries(chart, s.type, s.color, s.name, mapped);
    ser.setData(mapped);
    (s.priceLines || []).forEach(function(pl) {
      ser.createPriceLine({ price: pl.price, color: pl.color || ${jsString(theme.border)}, lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: pl.title || '' });
    });
  }

  var UP = ${jsString(theme.up)};
  var DOWN = ${jsString(theme.down)};
  var priceSeries;
  var candleType = ${jsString(candleType)};
  if (candleType === 'bar') {
    priceSeries = mainChart.addSeries(LightweightCharts.BarSeries, { upColor: UP, downColor: DOWN });
    priceSeries.setData(ohlcv);
  } else if (candleType === 'line') {
    priceSeries = mainChart.addSeries(LightweightCharts.LineSeries, { color: UP });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }));
  } else if (candleType === 'area') {
    priceSeries = mainChart.addSeries(LightweightCharts.AreaSeries, { lineColor: UP, topColor: UP + '66', bottomColor: UP + '00' });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }));
  } else if (candleType === 'baseline') {
    priceSeries = mainChart.addSeries(LightweightCharts.BaselineSeries, { baseValue: { type: 'price', price: ohlcv[0].close } });
    priceSeries.setData(ohlcv.map(function(c) { return { time: c.time, value: c.close }; }));
  } else {
    priceSeries = mainChart.addSeries(LightweightCharts.CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN });
    priceSeries.setData(ohlcv);
  }

  ${showVolume ? `
  var volumeSeries = mainChart.addSeries(LightweightCharts.HistogramSeries, {
    color: 'rgba(38,166,154,0.3)',
    priceFormat: { type: 'volume' },
    priceScaleId: 'volume',
  });
  mainChart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
  volumeSeries.setData(ohlcv.filter(function(c) { return c.volume != null; }).map(function(c) {
    return { time: c.time, value: c.volume, color: c.close >= c.open ? UP + '4d' : DOWN + '4d' };
  }));
  ` : ''}

  overlaySeries.forEach(function(s) { plotAligned(mainChart, s); });

  mainChart.timeScale().fitContent();

  ${layout !== 'single' ? `
  var panel1Chart = LightweightCharts.createChart(document.getElementById('panel1-chart'), chartOptions);
  window.__charts.push(panel1Chart);
  panel1Chart.timeScale().applyOptions({ visible: ${layout !== 'triple'} });
  panel1Series.forEach(function(s) { plotAligned(panel1Chart, s); });
  panel1Chart.timeScale().fitContent();
  ` : ''}

  ${layout === 'triple' ? `
  var panel2Chart = LightweightCharts.createChart(document.getElementById('panel2-chart'), chartOptions);
  window.__charts.push(panel2Chart);
  panel2Series.forEach(function(s) { plotAligned(panel2Chart, s); });
  panel2Chart.timeScale().fitContent();
  ` : ''}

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
  var mainLine = yieldChart.addSeries(LightweightCharts.LineSeries, { color: '#2196f3', lineWidth: 2 });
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

  // Marcadores con la etiqueta de cada plazo (1M, 6M, 2Y…). Los plazos cortos quedan muy juntos:
  // solo se rotulan los que distan al menos 26 px del anterior rotulado; todos llevan punto.
  function tenorLabel(m) {
    if (m < 12 || m % 12 !== 0) return m + 'M';
    return (m / 12) + 'Y';
  }
  var tenorMarkers = LightweightCharts.createSeriesMarkers(mainLine, []);
  function refreshTenorMarkers() {
    var lastX = -1e9;
    tenorMarkers.setMarkers(points.map(function(p) {
      var x = yieldChart.timeScale().logicalToCoordinate(p.time);
      var show = x !== null && x - lastX >= 26;
      if (show) lastX = x;
      return { time: p.time, position: 'aboveBar', shape: 'circle', color: '#2196f3', size: 1, text: show ? tenorLabel(p.time) : '' };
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
  _visuals?: ChartVisuals,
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
    chartScript = renderStandardChart(ohlcv, series, config, theme, bg, textColor, gridColor);
    if (flexPanel1 > 0) extraPanels += `<div id="panel1-chart" class="chart-panel" style="flex:${flexPanel1}"></div>`;
    if (flexPanel2 > 0) extraPanels += `<div id="panel2-chart" class="chart-panel" style="flex:${flexPanel2}"></div>`;
  }

  const chartTypeLabel = chartType === 'yield-curve' ? 'Yield Curve' : chartType === 'options' ? 'Options' : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(config.symbol)} — ${escapeHtml(config.timeframe)}</title>
<script src="${LIGHTWEIGHT_CHARTS_CDN}" integrity="${LIGHTWEIGHT_CHARTS_SRI}" crossorigin="anonymous"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: ${bg}; color: ${textColor}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; overflow: hidden; }
  #wrapper { display: flex; flex-direction: column; width: 100vw; width: 100dvw; height: 100vh; height: 100dvh; }
  .chart-panel { width: 100%; min-height: 0; }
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
    <button id="btn-export" title="Export as PNG">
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
          topColor: color + '66',
          bottomColor: color + '00',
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
          topFillColor1: color + '47',
          topFillColor2: color + '0d',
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
