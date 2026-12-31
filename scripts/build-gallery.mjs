// Galería de indicadores: genera examples/galeria/*.html con el servidor en marcha y
// captura docs/img/galeria/*.png (1280×720) con Chrome headless.
// Uso: pnpm start  (en otra terminal)  →  pnpm gallery
// Opcional: MCP_URL, GALLERY_ONLY=supertrend,rsi  GALLERY_NO_CAPTURE=true
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { daily, intraday } from './gallery-data.mjs';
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
];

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
