// Galería de indicadores: genera examples/galeria/*.html con el servidor en marcha y
// captura docs/img/galeria/*.png (1280×720) con Chrome headless.
// Uso: pnpm start  (en otra terminal)  →  pnpm gallery
// Opcional: MCP_URL, GALLERY_ONLY=supertrend,rsi  GALLERY_NO_CAPTURE=true
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { daily, intraday, ema, atr, simulate, lowest, highest, argMin, argMax } from './gallery-data.mjs';
import { capture, launch } from './capture.mjs';

const URL_MCP = process.env.MCP_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3100}/mcp`;
const HTML_OUT = 'examples/galeria';
const PNG_OUT = 'docs/img/galeria';
const MAX_PNG = 400 * 1024;
let id = 0;

async function generate(args) {
  const res = await fetch(URL_MCP, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(process.env.MCP_AUTH_TOKEN ? { authorization: `Bearer ${process.env.MCP_AUTH_TOKEN}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'generate_chart', arguments: args } }),
  });
  const text = await res.text();
  const line = text.split('\n').find(l => l.startsWith('data: '));
  const msg = JSON.parse(line ? line.slice(6) : text);
  if (msg.error) throw new Error(JSON.stringify(msg.error));
  const out = JSON.parse(msg.result.content[0].text);
  if (msg.result.isError || !out.html) throw new Error(JSON.stringify(out));
  return out.html;
}

const TF = 'diario · datos sintéticos';
const theme = { theme: 'vela-dark' };

export const GALLERY = [
  {
    slug: 'supertrend', indicatorName: 'supertrend', symbol: 'Supertrend (10, 3)', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 11, price: 120, regimes: [
      { bars: 45, drift: 0.006, vol: 0.013 }, { bars: 25, drift: -0.001, vol: 0.016 }, { bars: 45, drift: -0.007, vol: 0.02 },
      { bars: 30, drift: 0.001, vol: 0.012 }, { bars: 55, drift: 0.008, vol: 0.015 },
    ] }),
  },
  {
    slug: 'ichimoku', indicatorName: 'ichimoku', symbol: 'Ichimoku Kinko Hyo (9, 26, 52)', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 21, price: 80, regimes: [
      { bars: 60, drift: 0.005, vol: 0.014 }, { bars: 35, drift: -0.002, vol: 0.016 }, { bars: 45, drift: -0.006, vol: 0.018 },
      { bars: 40, drift: 0.004, vol: 0.014 },
    ] }),
  },
  {
    slug: 'macd', indicatorName: 'macd_color', symbol: 'MACD (12, 26, 9) · histograma de 4 colores', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 31, price: 50, regimes: [
      { bars: 35, drift: 0.007, vol: 0.018 }, { bars: 30, drift: -0.006, vol: 0.02 }, { bars: 30, drift: 0.005, vol: 0.017 },
      { bars: 35, drift: -0.008, vol: 0.021 }, { bars: 40, drift: 0.007, vol: 0.018 },
    ] }),
  },
  {
    slug: 'rsi', indicatorName: 'rsi_zonas', symbol: 'RSI (14) · zonas de sobrecompra y sobreventa', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 41, price: 200, regimes: [
      { bars: 30, drift: 0.001, vol: 0.016, revert: 0.1 }, { bars: 25, drift: 0.009, vol: 0.016 }, { bars: 25, drift: -0.011, vol: 0.018 },
      { bars: 30, drift: 0.001, vol: 0.015, revert: 0.15 }, { bars: 25, drift: 0.011, vol: 0.016 }, { bars: 35, drift: -0.008, vol: 0.018 },
    ] }),
  },
  {
    slug: 'squeeze', indicatorName: 'squeeze_momentum', symbol: 'Squeeze Momentum · Bollinger dentro de Keltner', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 51, price: 64, regimes: [
      { bars: 45, drift: 0.004, vol: 0.02 }, { bars: 35, drift: 0, vol: 0.009, revert: 0.6, wick: 2.2 }, { bars: 30, drift: 0.012, vol: 0.022 },
      { bars: 35, drift: 0, vol: 0.009, revert: 0.6, wick: 2.2 }, { bars: 30, drift: -0.013, vol: 0.024 }, { bars: 25, drift: 0.002, vol: 0.014, revert: 0.3, wick: 1.6 },
    ] }),
  },
  {
    slug: 'vwap', indicatorName: 'vwap_bandas', symbol: 'VWAP con bandas ±1σ / ±2σ', timeframe: '5 min · 3 sesiones · datos sintéticos',
    options: { ...theme },
    ohlcv: intraday({ seed: 61, price: 420, sessions: 3, sessionDrifts: [0.012, -0.009, 0.006] }),
  },
  {
    slug: 'emas', indicatorName: 'emas_cruces', symbol: 'EMAs 9 / 21 / 50 / 200 · cruces dorado y de la muerte', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 71, price: 150, regimes: [
      { bars: 70, drift: 0.003, vol: 0.012 }, { bars: 70, drift: -0.005, vol: 0.015 }, { bars: 50, drift: -0.001, vol: 0.013 },
      { bars: 90, drift: 0.006, vol: 0.013 }, { bars: 40, drift: 0.001, vol: 0.012 },
    ] }),
  },
  {
    slug: 'parabolic-sar', indicatorName: 'parabolic_sar', symbol: 'Parabolic SAR (0,02 · 0,02 · 0,2)', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv: daily({ seed: 81, price: 30, regimes: [
      { bars: 35, drift: 0.007, vol: 0.014 }, { bars: 25, drift: -0.006, vol: 0.016 }, { bars: 30, drift: 0.008, vol: 0.013 },
      { bars: 25, drift: -0.009, vol: 0.017 }, { bars: 30, drift: 0.006, vol: 0.013 },
    ] }),
  },
  operaciones(),
  analisisTecnico(),
  backtest(),
];

// ── Dibujos y operaciones (parámetros drawings y trades) ──────────────────────

// Una long ganadora con caja de posición (TP/SL y R:R) y una short perdedora.
function operaciones() {
  const ohlcv = daily({ seed: 101, price: 100, regimes: [
    { bars: 30, drift: -0.004, vol: 0.014 }, { bars: 45, drift: 0.008, vol: 0.014 }, { bars: 20, drift: 0, vol: 0.012, revert: 0.3 },
    { bars: 35, drift: 0.006, vol: 0.015 }, { bars: 15, drift: 0, vol: 0.012, revert: 0.3 },
  ] });
  const iL = 32, slL = Math.round(lowest(ohlcv, iL - 5, iL) * 0.995 * 100) / 100;
  const eL = ohlcv[iL].close, tpL = Math.round((eL + 2.5 * (eL - slL)) * 100) / 100;
  const iS = 86, slS = Math.round(highest(ohlcv, iS - 8, iS) * 1.03 * 100) / 100;
  const eS = ohlcv[iS].close, tpS = Math.round((eS - 2 * (slS - eS)) * 100) / 100;
  return {
    slug: 'operaciones', symbol: 'Operaciones · Long ganadora y Short perdedora', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv,
    trades: [
      simulate(ohlcv, { side: 'long', i: iL, stopLoss: slL, takeProfit: tpL, qty: 100, label: 'Long' }),
      simulate(ohlcv, { side: 'short', i: iS, stopLoss: slS, takeProfit: tpS, qty: 100, label: 'Short' }),
    ],
  };
}

// Soportes y resistencias, línea de tendencia, zona de demanda y retroceso de Fibonacci.
function analisisTecnico() {
  const ohlcv = daily({ seed: 202, price: 60, regimes: [
    { bars: 25, drift: -0.006, vol: 0.016 }, { bars: 55, drift: 0.009, vol: 0.015 }, { bars: 35, drift: -0.006, vol: 0.016 },
    { bars: 35, drift: 0.004, vol: 0.014 },
  ] });
  const iLow = argMin(ohlcv, 15, 35), iHigh = argMax(ohlcv, 60, 90), iLow2 = argMin(ohlcv, iHigh, iHigh + 40);
  const low = ohlcv[iLow].low, high = ohlcv[iHigh].high;
  const t = i => ohlcv[i].time;
  return {
    slug: 'analisis-tecnico', symbol: 'Análisis técnico · soportes, tendencia, demanda y Fibonacci', timeframe: TF,
    options: { ...theme, showVolume: false },
    ohlcv,
    drawings: [
      { type: 'hline', price: Math.round(high * 100) / 100, label: 'Resistencia', color: '#ef5350', style: 'dashed' },
      { type: 'hline', price: ohlcv[iLow2].low, label: 'Soporte', color: '#26a69a', style: 'dashed' },
      { type: 'rect', from: { time: t(iLow - 6), price: low }, to: { time: t(iLow + 6), price: Math.round(low * 1.06 * 100) / 100 }, extend: 'right', label: 'Zona de demanda', color: '#26a69a', fillOpacity: 0.12 },
      { type: 'trendline', from: { time: t(iLow), price: low }, to: { time: t(iLow2), price: ohlcv[iLow2].low }, extend: 'right', label: 'Directriz alcista', color: '#2962ff', width: 2 },
      { type: 'fib', from: { time: t(iLow), price: low }, to: { time: t(iHigh), price: high }, extend: 'right' },
      { type: 'label', time: t(iHigh), price: high, text: 'Máximo del impulso', position: 'above', color: '#ef5350' },
      { type: 'label', time: t(iLow2), price: ohlcv[iLow2].low, text: 'Mínimo creciente', position: 'below', color: '#2962ff' },
    ],
  };
}

// Backtest de un cruce de EMAs 9/21 (long y short), SL a 1,5 ATR y TP a 2R; sale también en el cruce contrario.
function backtest() {
  const ohlcv = daily({ seed: 506, price: 100, regimes: [
    { bars: 30, drift: 0.008, vol: 0.013 }, { bars: 25, drift: -0.008, vol: 0.015 }, { bars: 30, drift: 0.008, vol: 0.013 },
    { bars: 25, drift: -0.009, vol: 0.015 }, { bars: 30, drift: 0.009, vol: 0.013 }, { bars: 25, drift: -0.007, vol: 0.015 },
    { bars: 30, drift: 0.008, vol: 0.013 },
  ] });
  const c = ohlcv.map(k => k.close), f = ema(c, 9), s = ema(c, 21), a = atr(ohlcv, 14);
  const r2 = x => Math.round(x * 100) / 100;
  const trades = [];
  let busyUntil = -1;
  for (let i = 22; i < ohlcv.length - 1; i++) {
    if (i <= busyUntil) continue;
    const up = f[i] > s[i] && f[i - 1] <= s[i - 1], dn = f[i] < s[i] && f[i - 1] >= s[i - 1];
    if (!up && !dn) continue;
    const e = c[i], sl = r2(up ? e - 1.5 * a[i] : e + 1.5 * a[i]), tp = r2(e + 2 * (e - sl));
    const tr = simulate(ohlcv, { side: up ? 'long' : 'short', i, stopLoss: sl, takeProfit: tp, qty: 50,
      exitAt: j => (up ? f[j] < s[j] : f[j] > s[j]) });
    trades.push(tr);
    busyUntil = tr.exit ? ohlcv.findIndex(k => k.time === tr.exit.time) : ohlcv.length;
  }
  return {
    slug: 'backtest', symbol: 'Backtest · cruce de EMAs 9 / 21 · SL 1,5 ATR · TP 2R', timeframe: TF,
    options: { ...theme, showVolume: false, tradeSummary: true },
    ohlcv,
    pinetsCode: [
      '//@version=5',
      'indicator("EMA 9 / 21", overlay=true)',
      'plot(ta.ema(close, 9), "EMA 9", color=#ffb300, linewidth=2)',
      'plot(ta.ema(close, 21), "EMA 21", color=#ab47bc, linewidth=2)',
    ].join('\n'),
    trades,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.env.GALLERY_ONLY?.split(',').map(s => s.trim()).filter(Boolean);
  const items = GALLERY.filter(g => !only || only.includes(g.slug));
  await mkdir(HTML_OUT, { recursive: true });
  await mkdir(PNG_OUT, { recursive: true });
  for (const { slug, ...args } of items) {
    await writeFile(join(HTML_OUT, `${slug}.html`), await generate(args));
    console.log(`✔ ${join(HTML_OUT, `${slug}.html`)}`);
  }
  if (process.env.GALLERY_NO_CAPTURE !== 'true') {
    const browser = await launch();
    let tooBig = 0;
    try {
      for (const { slug } of items) {
        const png = join(PNG_OUT, `${slug}.png`);
        await capture(browser, join(HTML_OUT, `${slug}.html`), png, 1280, 720);
        const { size } = await stat(png);
        if (size > MAX_PNG) tooBig++;
        console.log(`${size > MAX_PNG ? '✘' : '✔'} ${png} (${Math.round(size / 1024)} KB)`);
      }
    } finally {
      await browser.close();
    }
    if (tooBig) { console.error(`${tooBig} capturas superan ${MAX_PNG / 1024} KB`); process.exit(1); }
  }
}
