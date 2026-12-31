// Regenera examples/*.html con el renderer actual (SRI y escape incluidos).
// Uso: pnpm start  (en otra terminal)  →  pnpm examples
// Opcional: MCP_URL=http://127.0.0.1:3100/mcp  EXAMPLES_OUT=./examples
// Los datos son sintéticos y deterministas: el resultado solo cambia si cambia el renderer.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const URL_MCP = process.env.MCP_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3100}/mcp`;
const OUT = process.env.EXAMPLES_OUT ?? 'examples';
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

// 200 velas diarias sintéticas, deterministas
const ohlcv = [];
let price = 100;
for (let i = 0; i < 200; i++) {
  const o = price;
  const c = o + Math.sin(i / 9) * 2.2 + ((i * 7) % 11 - 5) * 0.35;
  ohlcv.push({ time: 1700000000 + i * 86400, open: +o.toFixed(2), high: +(Math.max(o, c) + 1.1).toFixed(2), low: +(Math.min(o, c) - 1.1).toFixed(2), close: +c.toFixed(2), volume: 1000 + ((i * 13) % 17) * 80 });
  price = c;
}
const base = { symbol: 'DEMO', timeframe: '1d', ohlcv };

const examples = {
  'velas-rsi.html': { ...base, indicatorName: 'rsi' },
  'velas-macd.html': { ...base, indicatorName: 'macd' },
  'velas-bollinger.html': { ...base, indicatorName: 'bollinger' },
  'velas-squeeze.html': { ...base, indicatorName: 'squeeze' },
  'tema-nord.html': { ...base, indicatorName: 'rsi', options: { theme: 'nord' } },
  'tema-monokai.html': { ...base, indicatorName: 'macd', options: { theme: 'monokai' } },
  'indicador-propio.html': {
    ...base,
    pinetsCode: '//@version=5\nindicator("RSI + SMA", overlay=false)\nrsi = ta.rsi(close, 14)\nplot(rsi, "RSI", color=color.purple)\nplot(ta.sma(rsi, 10), "RSI SMA", color=color.orange)\nhline(70, "OB", color=color.red)\nhline(30, "OS", color=color.green)',
  },
  'curva-rendimiento.html': {
    symbol: 'US Treasury', timeframe: 'spot', chartType: 'yield-curve', options: { theme: 'light' },
    pointData: [1, 3, 6, 12, 24, 60, 120, 360].map((t, i) => ({ time: t, value: +(5 - i * 0.1).toFixed(2) })),
  },
};

await mkdir(OUT, { recursive: true });
// Quita los .html anteriores para que no queden ejemplos obsoletos.
for (const f of await readdir(OUT)) if (f.endsWith('.html')) await rm(join(OUT, f));
for (const [file, args] of Object.entries(examples)) {
  await writeFile(join(OUT, file), await generate(args));
  console.log(`✔ ${join(OUT, file)}`);
}
