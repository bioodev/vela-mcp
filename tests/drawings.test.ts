// Pruebas de dibujos y operaciones: esquemas, cálculo de R:R / P&L / resumen, carga útil y escape.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DrawingsSchema, TradesSchema, TradeSchema, toUnixSeconds, MAX_DRAWINGS, MAX_TRADES } from '../src/drawings/schema.ts';
import { tradeStats, summarizeTrades, fmtRR, fmtSigned, pricePrecision } from '../src/drawings/trades.ts';
import { buildOverlay, toLogical, barIndex, barStep, OverlayError, DEFAULT_FIB_LEVELS } from '../src/drawings/overlay.ts';
import { renderHtml } from '../src/renderer/html-renderer.ts';
import { DRAWINGS_JS } from '../src/renderer/drawings-script.ts';
import { GenerateChartSchema } from '../src/tools/generate-chart.ts';
import { cleanText } from '../src/utils/sanitize.ts';
import type { CandlestickData } from '../src/types.ts';

const DAY = 86400;
const T0 = 1704067200; // 2024-01-01
const bars: CandlestickData[] = Array.from({ length: 60 }, (_, i) => {
  const c = 100 + i;
  return { time: T0 + i * DAY, open: c - 0.5, high: c + 1, low: c - 1, close: c };
});
const t = (i: number) => T0 + i * DAY;
const up = '#26a69a', down = '#ef5350';
const approx = (a: number | null, b: number, eps = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

describe('esquema de drawings', () => {
  test('acepta todos los tipos', () => {
    const r = DrawingsSchema.safeParse([
      { type: 'hline', price: 110, label: 'R1', color: '#ef5350', style: 'dashed', width: 2 },
      { type: 'trendline', from: { time: t(1), price: 101 }, to: { time: '2024-01-20', price: 120 }, extend: 'right' },
      { type: 'rect', from: { time: t(5), price: 104 }, to: { time: t(10), price: 108 }, fillOpacity: 0.2, extend: 'right' },
      { type: 'zone', from: { time: t(5), price: 104 }, to: { time: t(10), price: 108 } },
      { type: 'fib', from: { time: t(0), price: 100 }, to: { time: t(30), price: 130 }, levels: [0, 0.5, 1, 1.618] },
      { type: 'label', time: t(3), price: 103, text: 'Ruptura', position: 'below' },
      { type: 'note', time: t(3), price: 103, text: 'Nota' },
      { type: 'marker', time: t(4), shape: 'arrowUp', text: 'Compra' },
    ]);
    assert.ok(r.success, JSON.stringify(r.error?.issues));
  });

  const bad = (d: unknown, re: RegExp) => {
    const r = DrawingsSchema.safeParse([d]);
    assert.ok(!r.success, `debía fallar: ${JSON.stringify(d)}`);
    assert.match(JSON.stringify(r.error.issues), re);
  };
  test('rechaza tipo desconocido, color inseguro, texto largo, números no finitos y tiempos inválidos', () => {
    bad({ type: 'circle', price: 1 }, /type|discriminator|union/i);
    bad({ type: 'hline', price: 1, color: 'red;background:url(x)' }, /Invalid color/);
    bad({ type: 'label', time: t(1), price: 1, text: 'x'.repeat(81) }, /too_big|80/);
    bad({ type: 'hline', price: Infinity }, /number|finite|Infinity/i);
    bad({ type: 'hline', price: Number.NaN }, /number|NaN/i);
    bad({ type: 'label', time: 'ayer', price: 1, text: 'x' }, /Invalid time/);
    bad({ type: 'trendline', from: { time: t(1), price: 1 }, to: { time: 'no-date', price: 2 } }, /Invalid time/);
    bad({ type: 'fib', from: { time: t(1), price: 1 }, to: { time: t(2), price: 2 }, levels: Array(21).fill(0.5) }, /too_big|20/);
    bad({ type: 'rect', from: { time: t(1), price: 1 }, to: { time: t(2), price: 2 }, fillOpacity: 2 }, /too_big|1/);
  });
  test(`límite de ${MAX_DRAWINGS} dibujos`, () => {
    const one = { type: 'hline', price: 1 };
    assert.ok(DrawingsSchema.safeParse(Array(MAX_DRAWINGS).fill(one)).success);
    assert.ok(!DrawingsSchema.safeParse(Array(MAX_DRAWINGS + 1).fill(one)).success);
  });
  test('toUnixSeconds: segundos, milisegundos e ISO', () => {
    assert.equal(toUnixSeconds(T0), T0);
    assert.equal(toUnixSeconds(T0 * 1000), T0);
    assert.equal(toUnixSeconds('2024-01-01'), T0);
    assert.equal(toUnixSeconds('2024-01-01T00:00:00Z'), T0);
    assert.equal(toUnixSeconds(String(T0)), T0);
    assert.equal(toUnixSeconds('nunca'), null);
  });
});

describe('esquema de trades', () => {
  const long = { side: 'long', entry: { time: t(10), price: 100 }, stopLoss: 95, takeProfit: 112.5 };
  const short = { side: 'short', entry: { time: t(10), price: 100 }, stopLoss: 104, takeProfit: 90 };
  const issues = (x: unknown) => { const r = TradeSchema.safeParse(x); return r.success ? '' : JSON.stringify(r.error.issues); };
  test('acepta long y short coherentes, con y sin salida', () => {
    assert.equal(issues(long), '');
    assert.equal(issues(short), '');
    assert.equal(issues({ ...long, exit: { time: '2024-01-20', price: 110 }, qty: 10, label: 'Breakout', bars: 15 }), '');
  });
  test('SL y TP del lado correcto según side', () => {
    assert.match(issues({ ...long, stopLoss: 101 }), /stopLoss must be below entry\.price for a long/);
    assert.match(issues({ ...long, takeProfit: 99 }), /takeProfit must be above entry\.price for a long/);
    assert.match(issues({ ...short, stopLoss: 99 }), /stopLoss must be above entry\.price for a short/);
    assert.match(issues({ ...short, takeProfit: 101 }), /takeProfit must be below entry\.price for a short/);
    assert.match(issues({ ...long, stopLoss: 100 }), /stopLoss/);
  });
  test('la salida debe ser posterior a la entrada', () => {
    assert.match(issues({ ...long, exit: { time: t(10), price: 110 } }), /exit\.time must be after entry\.time/);
    assert.match(issues({ ...long, exit: { time: t(9), price: 110 } }), /exit\.time must be after entry\.time/);
  });
  test('precios positivos, qty positiva y tiempos válidos', () => {
    assert.match(issues({ ...long, entry: { time: t(1), price: 0 }, stopLoss: undefined, takeProfit: undefined }), /entry\.price must be > 0/);
    assert.match(issues({ ...long, qty: -1 }), /qty|too_small/);
    assert.match(issues({ ...long, entry: { time: 'x', price: 100 } }), /Invalid time/);
  });
  test(`límite de ${MAX_TRADES} operaciones`, () => {
    assert.ok(TradesSchema.safeParse(Array(MAX_TRADES).fill(long)).success);
    assert.ok(!TradesSchema.safeParse(Array(MAX_TRADES + 1).fill(long)).success);
  });
});

describe('cálculo de R:R, P&L y resumen', () => {
  test('long ganadora: R:R 1:2.5, P&L en %, absoluto y en R', () => {
    const s = tradeStats({ side: 'long', entry: { time: t(1), price: 100 }, exit: { time: t(5), price: 110 }, stopLoss: 96, takeProfit: 110, qty: 10 });
    approx(s.rr, 2.5); approx(s.tpPct, 10); approx(s.slPct, 4);
    approx(s.pnlPct, 10); approx(s.pnlAbs, 100); approx(s.rMultiple, 2.5);
    assert.equal(s.outcome, 'win');
    assert.equal(fmtRR(s.rr!, 'en'), 'R:R 1:2.5');
    assert.equal(fmtRR(s.rr!), 'R:R 1:2,5');
  });
  test('short perdedora: P&L negativo y -1R', () => {
    const s = tradeStats({ side: 'short', entry: { time: t(1), price: 200 }, exit: { time: t(3), price: 210 }, stopLoss: 210, takeProfit: 180 });
    approx(s.rr, 2); approx(s.pnlPct, -5); approx(s.rMultiple, -1);
    assert.equal(s.pnlAbs, null);
    assert.equal(s.outcome, 'loss');
  });
  test('abierta y en tablas', () => {
    const open = tradeStats({ side: 'long', entry: { time: t(1), price: 50 }, takeProfit: 60 });
    assert.equal(open.outcome, 'open'); assert.equal(open.rr, null); assert.equal(open.pnlPct, null);
    const be = tradeStats({ side: 'long', entry: { time: t(1), price: 50 }, exit: { time: t(2), price: 50 } });
    assert.equal(be.outcome, 'breakeven');
  });
  test('resumen: nº, ganadoras/perdedoras, % acierto, P&L total y R promedio', () => {
    const stats = [
      tradeStats({ side: 'long', entry: { time: t(1), price: 100 }, exit: { time: t(2), price: 110 }, stopLoss: 95, qty: 2 }),  // +10 %, +20, +2R
      tradeStats({ side: 'short', entry: { time: t(3), price: 100 }, exit: { time: t(4), price: 104 }, stopLoss: 104, qty: 1 }), // -4 %, -4, -1R
      tradeStats({ side: 'long', entry: { time: t(5), price: 100 }, exit: { time: t(6), price: 103 } }),                          // +3 %, sin qty ni SL
      tradeStats({ side: 'long', entry: { time: t(7), price: 100 } }),                                                            // abierta
    ];
    const s = summarizeTrades(stats);
    assert.equal(s.trades, 4); assert.equal(s.closed, 3); assert.equal(s.open, 1);
    assert.equal(s.winners, 2); assert.equal(s.losers, 1); assert.equal(s.breakeven, 0);
    approx(s.winRate, (2 / 3) * 100);
    approx(s.totalPnlPct, 9);
    approx(s.totalPnlAbs, 16);
    approx(s.avgR, 0.5);
  });
  test('resumen sin cerradas ni qty', () => {
    const s = summarizeTrades([tradeStats({ side: 'long', entry: { time: t(1), price: 10 } })]);
    assert.equal(s.winRate, null); assert.equal(s.totalPnlAbs, null); assert.equal(s.avgR, null); assert.equal(s.totalPnlPct, 0);
  });
  test('formato: signo, menos tipográfico y precisión por magnitud', () => {
    assert.equal(fmtSigned(2.345, 2, '%', 'en'), '+2.35%');
    assert.equal(fmtSigned(2.345, 2, '%'), '+2,35%');
    assert.equal(fmtSigned(-1, 2, 'R', 'en'), '\u22121.00R');
    assert.equal(fmtSigned(0, 2, '', 'en'), '0.00');
    assert.equal(fmtSigned(-0.001), '0,00');
    assert.equal(pricePrecision(42000), 2);
    assert.equal(pricePrecision(0.5), 4);
    assert.equal(pricePrecision(0.0001), 6);
  });
});

describe('carga útil (overlay)', () => {
  const times = bars.map(b => b.time);
  const step = barStep(times);
  test('tiempo → índice lógico: exacto, interpolado y extrapolado', () => {
    assert.equal(step, DAY);
    assert.equal(toLogical(times, step, t(10)), 10);
    assert.equal(toLogical(times, step, t(10) + DAY / 2), 10.5);
    assert.equal(toLogical(times, step, t(59) + 3 * DAY), 62);
    assert.equal(toLogical(times, step, t(0) - 2 * DAY), -2);
  });
  test('vela que contiene un tiempo; null fuera de los datos', () => {
    assert.equal(barIndex(times, step, t(7) + 3600), 7);
    assert.equal(barIndex(times, step, t(59) + 3600), 59);
    assert.equal(barIndex(times, step, t(0) - 1), null);
    assert.equal(barIndex(times, step, t(59) + DAY), null);
  });
  test('dibujos: fib por defecto, marcador ajustado a la vela y barras futuras', () => {
    const o = buildOverlay(bars, [
      { type: 'fib', from: { time: t(0), price: 100 }, to: { time: t(20), price: 120 } },
      { type: 'marker', time: t(5) + 7200, shape: 'arrowUp', text: 'Compra' },
      { type: 'trendline', from: { time: t(50), price: 150 }, to: { time: t(59) + 10 * DAY, price: 170 } },
    ], [], { up, down, locale: 'en' });
    const fib = o.payload.items.find(i => i.k === 'fib');
    assert.ok(fib && fib.k === 'fib');
    assert.equal(fib.levels.length, DEFAULT_FIB_LEVELS.length);
    approx(fib.levels.find(l => l.text.startsWith('0.618'))!.price, 120 - 20 * 0.618);
    assert.equal(fib.levels[0].text, '0 (120.00)');
    assert.deepEqual(o.markers[0], { i: 5, shape: 'arrowUp', position: 'belowBar', color: up, text: 'Compra' });
    assert.equal(o.futureBars, 11);
  });
  test('trades: caja hasta la salida, flechas en las velas exactas y textos de R:R, TP, SL y P&L', () => {
    const o = buildOverlay(bars, [], [
      { side: 'long', entry: { time: t(10), price: 110 }, exit: { time: t(20), price: 120 }, stopLoss: 106, takeProfit: 120, qty: 5 },
      { side: 'short', entry: { time: t(30), price: 130 }, stopLoss: 133, bars: 8 },
    ], { up, down, tradeSummary: true, locale: 'en' });
    const [a, b] = o.payload.trades;
    assert.equal(a.x1, 10); assert.equal(a.x2, 20); assert.equal(a.exitX, 20);
    assert.equal(a.rrText, 'R:R 1:2.5');
    assert.equal(a.tpText, 'TP 120.00 (+9.09%)');
    assert.equal(a.slText, 'SL 106.00 (\u22123.64%)');
    assert.equal(a.pnlText, 'Exit 120.00 · +9.09% · +50.00 · +2.50R');
    assert.equal(a.entryText, 'Long 110.00 ×5');
    assert.equal(b.x2, 38); assert.equal(b.exitX, null); assert.equal(b.pnlText, '');
    assert.equal(b.slText, 'SL 133.00 (+2.31%)');
    assert.deepEqual(o.markers.map(m => [m.i, m.shape, m.position]), [[10, 'arrowUp', 'belowBar'], [20, 'arrowDown', 'aboveBar'], [30, 'arrowDown', 'aboveBar']]);
    assert.equal(o.summary?.trades, 2);
    assert.ok(o.payload.summary?.rows.some(r => r.k === 'Win rate' && r.v === '100.0%'));
    assert.equal(o.payload.summary?.title, 'Trade summary');
  });
  test('idioma por defecto es: etiquetas, resumen y fib con coma decimal', () => {
    const trades = [
      { side: 'long' as const, entry: { time: t(10), price: 110 }, exit: { time: t(20), price: 120 }, stopLoss: 106, takeProfit: 120, qty: 5 },
      { side: 'short' as const, entry: { time: t(30), price: 130 }, stopLoss: 133, bars: 8 },
    ];
    const o = buildOverlay(bars, [{ type: 'fib', from: { time: t(0), price: 100 }, to: { time: t(20), price: 120 } }], trades, { up, down, tradeSummary: true });
    const [a, b] = o.payload.trades;
    assert.equal(a.rrText, 'R:R 1:2,5');
    assert.equal(a.tpText, 'TP 120,00 (+9,09%)');
    assert.equal(a.pnlText, 'Salida 120,00 · +9,09% · +50,00 · +2,50R');
    assert.equal(a.entryText, 'Largo 110,00 ×5');
    assert.equal(b.entryText, 'Corto 130,00');
    const sm = o.payload.summary!;
    assert.equal(sm.title, 'Resumen de operaciones');
    assert.deepEqual(sm.rows.map(r => r.k), ['Operaciones', 'Ganadas / perdidas', 'Tasa de acierto', 'P&L total', 'P&L total (abs.)', 'R medio']);
    assert.equal(sm.rows[0].v, '2 (1 abierta)');
    assert.equal(sm.rows[2].v, '100,0%');
    const fib = o.payload.items.find(i => i.k === 'fib');
    assert.ok(fib && fib.k === 'fib');
    assert.equal(fib.levels[3].text, '0,5 (110,00)');
    // Los textos del usuario no se traducen.
    const lbl = buildOverlay(bars, [], [{ side: 'long', entry: { time: t(10), price: 110 }, label: 'Long A' }], { up, down });
    assert.equal(lbl.payload.trades[0].entryText, 'Long A 110,00');
  });
  test('locale en: textos en inglés', () => {
    const o = buildOverlay(bars, [], [{ side: 'short', entry: { time: t(10), price: 110 }, exit: { time: t(20), price: 100 }, qty: 2.5 }], { up, down, tradeSummary: true, locale: 'en' });
    assert.equal(o.payload.trades[0].entryText, 'Short 110.00 ×2.5');
    assert.equal(o.payload.trades[0].pnlText.split(' ')[0], 'Exit');
    assert.deepEqual(o.payload.summary!.rows.map(r => r.k).slice(0, 3), ['Trades', 'Won / lost', 'Win rate']);
  });
  test('errores claros: operaciones fuera de las velas y sin velas', () => {
    assert.throws(() => buildOverlay(bars, [], [{ side: 'long', entry: { time: t(0) - DAY, price: 100 } }], { up, down }), /trades\[0\]\.entry: time .* outside the candles/);
    assert.throws(() => buildOverlay(bars, [{ type: 'marker', time: t(80) }], [], { up, down }), OverlayError);
    assert.throws(() => buildOverlay([], [{ type: 'hline', price: 1 }], [], { up, down }), /require ohlcv/);
  });
});

describe('seguridad: escape y código fijo', () => {
  const evil = '</script><img src=x onerror=alert(1)>';
  test('cleanText quita controles y overrides bidi y recorta', () => {
    assert.equal(cleanText('a\u0000b\u202ec\nd'), 'a b c d');
    assert.equal(cleanText('x'.repeat(100)).length, 80);
    assert.ok(cleanText('x'.repeat(100)).endsWith('…'));
  });
  test('textos maliciosos no rompen el <script> ni crean HTML', () => {
    const o = buildOverlay(bars, [
      { type: 'label', time: t(5), price: 105, text: evil },
      { type: 'hline', price: 110, label: evil },
      { type: 'rect', from: { time: t(1), price: 101 }, to: { time: t(4), price: 104 }, label: '<!--' + evil },
    ], [{ side: 'long', entry: { time: t(10), price: 110 }, label: evil }], { up, down });
    const html = renderHtml(bars, [], { symbol: 'X', timeframe: '1d' }, [], undefined, undefined,
      { markers: [{ pane: 'overlay', items: o.markers }], futureBars: o.futureBars }, o.payload);
    assert.ok(!html.includes('<img'), 'no debe haber <img');
    assert.ok(!html.includes('<!--'), 'no debe haber <!--');
    assert.equal(html.split('</script>').length - 1, 2, 'solo los dos </script> propios (CDN y script principal)');
    assert.ok(html.includes('\\u003c/script\\u003e\\u003cimg'));
    assert.ok(html.includes('attachDrawings(priceSeries'));
  });
  test('GenerateChartSchema rechaza colores con CSS inyectado en drawings', () => {
    const base = { symbol: 'X', timeframe: '1d', ohlcv: bars.slice(0, 5) };
    assert.ok(GenerateChartSchema.safeParse({ ...base, drawings: [{ type: 'hline', price: 1, color: '#fff' }], trades: [], options: { tradeSummary: true } }).success);
    assert.ok(!GenerateChartSchema.safeParse({ ...base, drawings: [{ type: 'hline', price: 1, color: 'red"};alert(1);//' }] }).success);
  });
  test('options.locale: es por defecto, en opcional y valor inválido con error claro', () => {
    const base = { symbol: 'X', timeframe: '1d', ohlcv: bars.slice(0, 5) };
    assert.ok(GenerateChartSchema.safeParse({ ...base, options: { locale: 'en' } }).success);
    assert.ok(GenerateChartSchema.safeParse({ ...base, options: {} }).success);
    const bad = GenerateChartSchema.safeParse({ ...base, options: { locale: 'fr' } });
    assert.ok(!bad.success);
    assert.match(JSON.stringify(bad.error!.issues), /options\.locale must be \\"es\\" or \\"en\\"/);
  });
  test('renderer: idioma del botón, lang y localization de Lightweight Charts', () => {
    const es = renderHtml(bars, [], { symbol: 'X', timeframe: '1d' }, []);
    assert.match(es, /<html lang="es">/);
    assert.match(es, /title="Descargar como PNG"/);
    assert.match(es, /var LOCALE_TAG = "es-ES"/);
    assert.match(es, /localization: LOCALIZATION/);
    const en = renderHtml(bars, [], { symbol: 'X', timeframe: '1d', locale: 'en' }, []);
    assert.match(en, /<html lang="en">/);
    assert.match(en, /title="Export as PNG"/);
    assert.match(en, /var LOCALE_TAG = "en-US"/);
  });
  test('el código de dibujo no usa eval, Function ni innerHTML', () => {
    assert.doesNotMatch(DRAWINGS_JS, /\beval\s*\(|new\s+Function|\bFunction\s*\(|innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});
