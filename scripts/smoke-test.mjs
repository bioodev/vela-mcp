// Smoke test end-to-end contra un servidor en marcha.
// Uso: pnpm start  (en otra terminal)  →  pnpm smoke
// Opcional: MCP_URL=http://localhost:3100/mcp  SMOKE_OUT=./out  (guarda los HTML generados)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const URL_MCP = process.env.MCP_URL ?? `http://localhost:${process.env.PORT ?? 3100}/mcp`;
const OUT = process.env.SMOKE_OUT;
let id = 0;

async function rpc(method, params) {
  const res = await fetch(URL_MCP, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  const text = await res.text();
  const line = text.split('\n').find(l => l.startsWith('data: '));
  const msg = JSON.parse(line ? line.slice(6) : text);
  if (msg.error) throw new Error(JSON.stringify(msg.error));
  return msg.result;
}

async function call(name, args) {
  const r = await rpc('tools/call', { name, arguments: args });
  const text = r.content?.[0]?.text ?? '';
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { isError: !!r.isError, data };
}

// 120 velas sintéticas (4h) con tendencia + ruido determinista
const ohlcv = [];
let price = 42000;
for (let i = 0; i < 120; i++) {
  const o = price;
  const c = o + Math.sin(i / 6) * 400 + (i % 7 - 3) * 60;
  ohlcv.push({ time: 1704067200 + i * 14400, open: o, high: Math.max(o, c) + 150, low: Math.min(o, c) - 150, close: c, volume: 1000 + (i % 10) * 90 });
  price = c;
}
const csv = 'date;o;h;l;c;v\n' + ohlcv.map(k => [new Date(k.time * 1000).toISOString(), k.open, k.high, k.low, k.close, k.volume].join(';')).join('\n');

const results = [];
async function check(label, fn) {
  try {
    const detail = await fn();
    results.push({ label, ok: true, detail });
  } catch (e) {
    results.push({ label, ok: false, detail: e.message });
  }
}

function expectChart(r, file) {
  if (r.isError) throw new Error(JSON.stringify(r.data));
  if (!r.data.html?.includes('LightweightCharts')) throw new Error('html sin LightweightCharts');
  if (OUT && file) writeFile(join(OUT, file), r.data.html);
  return `plots=${JSON.stringify(r.data.plots)} signals=${r.data.signals?.length ?? 0} ${r.data.parseInfo ?? ''} ${r.data.imageUrl ?? ''}`.trim();
}

if (OUT) await mkdir(OUT, { recursive: true });

await check('initialize', async () => (await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } })).serverInfo.name);
await check('tools/list', async () => (await rpc('tools/list', {})).tools.map(t => t.name).join(','));
await check('prompts/list', async () => (await rpc('prompts/list', {})).prompts.map(p => p.name).join(','));

await check('mode A: series', async () => expectChart(await call('generate_chart', {
  symbol: 'BTC/USDT', timeframe: '4h', ohlcv,
  series: [{ name: 'Close x', data: ohlcv.map(k => k.close * 1.01), position: 'overlay' }],
}), 'mode-a-series.html'));

await check('mode B: pinetsCode', async () => expectChart(await call('generate_chart', {
  symbol: 'BTC/USDT', timeframe: '4h', ohlcv,
  pinetsCode: '//@version=5\nindicator("RSI", overlay=false)\nrsi = ta.rsi(close, 14)\nplot(rsi, "RSI", color=color.purple)',
}), 'mode-b-pine.html'));

for (const name of ['rsi', 'macd', 'bollinger', 'ema_cross', 'sma', 'atr', 'roc', 'squeeze', 'rsi_macd_combo',
  'supertrend', 'ichimoku', 'macd_color', 'rsi_zonas', 'squeeze_momentum', 'vwap_bandas', 'emas_cruces', 'parabolic_sar']) {
  await check(`mode C: ${name}`, async () => expectChart(await call('generate_chart', {
    symbol: 'BTC/USDT', timeframe: '4h', ohlcv, indicatorName: name,
  }), `mode-c-${name}.html`));
}

await check('mode B: var, if/else, fill y plotshape', async () => expectChart(await call('generate_chart', {
  symbol: 'BTC/USDT', timeframe: '4h', ohlcv,
  pinetsCode: [
    '//@version=5',
    'indicator("Racha", overlay=true)',
    'var int streak = 0',
    'if close > open',
    '    streak := streak + 1',
    'else',
    '    streak := 0',
    'a = plot(ta.ema(close, 9), "EMA 9", color=streak >= 3 ? color.lime : color.gray)',
    'b = plot(ta.ema(close, 21), "EMA 21", color=color.orange)',
    'fill(a, b, color=color.new(color.blue, 85))',
    'plotshape(streak == 3, "Racha", shape.triangleup, location.belowbar, color.lime)',
  ].join('\n'),
}), 'mode-b-bloques.html'));

await check('mode C + inputs (sobrescritura)', async () => {
  const r = await call('generate_chart', { symbol: 'BTC/USDT', timeframe: '4h', ohlcv, indicatorName: 'supertrend', inputs: { atrPeriod: 7, Factor: 2 } });
  return expectChart(r, 'mode-c-supertrend-inputs.html');
});

await check('Pine inválido → error con línea', async () => {
  const r = await call('generate_chart', { symbol: 'x', timeframe: 'y', ohlcv, pinetsCode: '//@version=5\nindicator("x")\nplot(foo)' });
  if (!r.isError || !/Línea 3/.test(JSON.stringify(r.data))) throw new Error(JSON.stringify(r.data));
  return 'isError ok';
});

await check('ohlcvText (CSV ; + ISO)', async () => expectChart(await call('generate_chart', {
  symbol: 'CSV', timeframe: '4h', ohlcvText: csv, indicatorName: 'rsi', options: { theme: 'nord' },
}), 'csv-nord.html'));

await check('multiSeries', async () => expectChart(await call('generate_chart', {
  symbol: 'Inventory', timeframe: 'weekly',
  multiSeries: [
    { name: 'Apples', type: 'area', data: [{ time: 1704067200, value: 1200 }, { time: 1704672000, value: 980 }] },
    { name: 'Pears', data: [{ time: 1704067200, value: 430 }, { time: 1704672000, value: 510 }] },
  ],
}), 'multi-series.html'));

await check('yield-curve', async () => expectChart(await call('generate_chart', {
  symbol: 'US Treasury', timeframe: 'spot', chartType: 'yield-curve',
  pointData: [1, 3, 6, 12, 24, 60, 120, 360].map((t, i) => ({ time: t, value: 5 - i * 0.1 })),
}), 'yield-curve.html'));

await check('options', async () => expectChart(await call('generate_chart', {
  symbol: 'BTC options', timeframe: '30d', chartType: 'options',
  pointData: [45000, 47500, 50000, 52500].map((t, i) => ({ time: t, value: 0.5 - i * 0.1 })),
}), 'options.html'));

await check('validación: sin datos → error', async () => {
  const r = await call('generate_chart', { symbol: 'x', timeframe: 'y' });
  if (!r.isError) throw new Error('se esperaba isError');
  return 'isError ok';
});

await check('analyze_pine_code', async () => {
  const r = await call('analyze_pine_code', { pinetsCode: '//@version=5\nindicator("RSI")\nrsi = ta.rsi(close, 14)\nplot(rsi)' });
  if (r.isError) throw new Error(JSON.stringify(r.data));
  return JSON.stringify(r.data).slice(0, 120);
});

await check('manage_themes list/upsert/get/delete', async () => {
  const listed = await call('manage_themes', { action: 'list' });
  if (!JSON.stringify(listed.data).includes('crypto-neon')) throw new Error('falta el tema por defecto crypto-neon (data/defaults)');
  const name = `smoke-${Date.now()}`;
  const theme = { background: '#000000', text: '#ffffff', grid: '#111111', border: '#222222', up: '#00ff00', down: '#ff0000' };
  for (const args of [{ action: 'list' }, { action: 'upsert', name, theme }, { action: 'get', name }, { action: 'delete', name }]) {
    const r = await call('manage_themes', args);
    if (r.isError) throw new Error(`${args.action}: ${JSON.stringify(r.data)}`);
  }
  return 'ok';
});

await check('manage_indicators list/upsert/get/delete', async () => {
  const listed = await call('manage_indicators', { action: 'list' });
  if (!JSON.stringify(listed.data).includes('rsi_macd_combo')) throw new Error('falta el indicador por defecto rsi_macd_combo (data/defaults)');
  const name = `smoke_${Date.now()}`;
  const code = '//@version=5\nindicator("S")\nplot(ta.sma(close, 5), "S")';
  for (const args of [{ action: 'list' }, { action: 'upsert', name, description: 'smoke', code }, { action: 'get', name }, { action: 'delete', name }]) {
    const r = await call('manage_indicators', args);
    if (r.isError) throw new Error(`${args.action}: ${JSON.stringify(r.data)}`);
  }
  return 'ok';
});

if (process.env.SMOKE_SCREENSHOT === 'true') {
  await check('screenshot png', async () => expectChart(await call('generate_chart', {
    symbol: 'BTC/USDT', timeframe: '4h', ohlcv, indicatorName: 'macd', options: { outputFormat: ['html', 'png'] },
  })));
}

for (const r of results) console.log(`${r.ok ? '✔' : '✘'} ${r.label}${r.detail ? `  — ${r.detail}` : ''}`);
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} OK`);
process.exit(failed ? 1 : 0);
