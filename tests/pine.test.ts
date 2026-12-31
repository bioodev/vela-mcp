// Pruebas del intérprete de Pine: `pnpm test` (node --test con tsx).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runPine, checkPine, PineSyntaxError, PineRuntimeError, type PineResult } from '../src/pine/interp.ts';
import { toVisuals } from '../src/pine/visuals.ts';
import { analyzePine } from '../src/pine/analyzer.ts';
import { listIndicators } from '../src/indicators.ts';
import type { CandlestickData } from '../src/types.ts';

// ── Datos deterministas ─────────────────────────────────────────────────────
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function makeBars(n: number, seed = 1, step = 86400, start = 1704067200): CandlestickData[] {
  const r = rng(seed);
  const out: CandlestickData[] = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const o = p, c = o * (1 + (r() - 0.48) * 0.04);
    out.push({ time: start + i * step, open: o, high: Math.max(o, c) * (1 + r() * 0.01), low: Math.min(o, c) * (1 - r() * 0.01), close: c, volume: 1000 + Math.round(r() * 5000) });
    p = c;
  }
  return out;
}
const BARS = makeBars(300);
const close = BARS.map(b => b.close);
const high = BARS.map(b => b.high);
const low = BARS.map(b => b.low);

const src = (body: string) => `//@version=5\nindicator("t")\n${body}`;
const run = (body: string, data = BARS, inputs = {}): PineResult => runPine(src(body), data, inputs);
const plots = (body: string, data = BARS) => run(body, data).plots.map(p => p.values);

function approx(actual: number[], expected: number[], eps = 1e-9, msg = '') {
  assert.equal(actual.length, expected.length, `${msg} longitud`);
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i], e = expected[i];
    if (Number.isNaN(e)) { assert.ok(Number.isNaN(a), `${msg} [${i}] se esperaba NaN y llegó ${a}`); continue; }
    assert.ok(Math.abs(a - e) <= eps * Math.max(1, Math.abs(e)), `${msg} [${i}] ${a} ≠ ${e}`);
  }
}

// ── Referencias ingenuas (fórmulas públicas) ────────────────────────────────
const refSma = (x: number[], n: number) => x.map((_, i) => (i < n - 1 ? NaN : x.slice(i - n + 1, i + 1).reduce((s, v) => s + v, 0) / n));
const refEma = (x: number[], n: number) => { const a = 2 / (n + 1); const o: number[] = []; x.forEach((v, i) => o.push(i === 0 ? v : a * v + (1 - a) * o[i - 1])); return o; };
const refRma = (x: number[], n: number) => {
  const o: number[] = [];
  x.forEach((v, i) => {
    const prev = o[i - 1];
    if (prev === undefined || Number.isNaN(prev)) {
      const w = i >= n - 1 ? x.slice(i - n + 1, i + 1) : [];
      o.push(w.length === n ? w.reduce((s, q) => s + q, 0) / n : NaN);
    } else o.push((v + (n - 1) * prev) / n);
  });
  return o;
};
const refStdev = (x: number[], n: number) => x.map((_, i) => {
  if (i < n - 1) return NaN;
  const w = x.slice(i - n + 1, i + 1), m = w.reduce((s, v) => s + v, 0) / n;
  return Math.sqrt(w.reduce((s, v) => s + (v - m) ** 2, 0) / n);
});
const refTr = BARS.map((b, i) => (i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - BARS[i - 1].close), Math.abs(b.low - BARS[i - 1].close))));
const refRsi = (x: number[], n: number) => {
  const u = x.map((v, i) => (i === 0 ? NaN : Math.max(v - x[i - 1], 0)));
  const d = x.map((v, i) => (i === 0 ? NaN : Math.max(x[i - 1] - v, 0)));
  const ru = refRma(u, n), rd = refRma(d, n);
  return ru.map((a, i) => (Number.isNaN(a) ? NaN : rd[i] === 0 ? 100 : a === 0 ? 0 : 100 - 100 / (1 + a / rd[i])));
};

// ── Lenguaje ────────────────────────────────────────────────────────────────
describe('lenguaje', () => {
  test('aritmética, precedencia y paréntesis', () => {
    const [a, b, c] = plots('plot(1 + 2 * 3 - 4 / 2)\nplot((1 + 2) * 3 % 4)\nplot(-2 * -3 + +1)', BARS.slice(0, 3));
    assert.deepEqual(a, [5, 5, 5]);
    assert.deepEqual(b, [1, 1, 1]);
    assert.deepEqual(c, [7, 7, 7]);
  });

  test('series integradas y bar_index', () => {
    const [h2, h3, o4, bi] = plots('plot(hl2)\nplot(hlc3)\nplot(ohlc4)\nplot(bar_index)', BARS.slice(0, 5));
    approx(h2, BARS.slice(0, 5).map(b => (b.high + b.low) / 2));
    approx(h3, BARS.slice(0, 5).map(b => (b.high + b.low + b.close) / 3));
    approx(o4, BARS.slice(0, 5).map(b => (b.open + b.high + b.low + b.close) / 4));
    assert.deepEqual(bi, [0, 1, 2, 3, 4]);
  });

  test('historial x[n] de series, variables y expresiones', () => {
    const [c2, v1, e1] = plots('x = close * 2\nplot(close[2])\nplot(x[1])\nplot((close + 1)[1])');
    approx(c2, close.map((_, i) => (i < 2 ? NaN : close[i - 2])));
    approx(v1, close.map((_, i) => (i < 1 ? NaN : close[i - 1] * 2)));
    approx(e1, close.map((_, i) => (i < 1 ? NaN : close[i - 1] + 1)));
  });

  test('var conserva el estado y := reasigna', () => {
    const [cnt, plain, cum] = plots('var c = 0\nc := c + 1\nx = 0\nx := x + 1\ns = 0.0\ns := nz(s[1]) + close\nplot(c)\nplot(x)\nplot(s)');
    assert.deepEqual(cnt, BARS.map((_, i) => i + 1));
    assert.deepEqual(plain, BARS.map(() => 1));
    let acc = 0;
    approx(cum, close.map(v => (acc += v)));
  });

  test('operadores compuestos += y tipos declarados', () => {
    const [a] = plots('var float total = 0\ntotal += 2\nint k = 3\nplot(total * k)', BARS.slice(0, 3));
    assert.deepEqual(a, [6, 12, 18]);
  });

  test('ternario, comparaciones y lógica', () => {
    const [a, b] = plots('plot(close > open ? 1 : -1)\nplot(not (close > open) and bar_index >= 0 or false ? 1 : 0)');
    assert.deepEqual(a, BARS.map(b => (b.close > b.open ? 1 : -1)));
    assert.deepEqual(b, BARS.map(b => (b.close > b.open ? 0 : 1)));
  });

  test('na, nz, fixnan y comparaciones con na', () => {
    const [a, b, c, d] = plots('x = bar_index % 2 == 0 ? close : na\nplot(nz(x))\nplot(nz(x, -1))\nplot(fixnan(x))\nplot(na(x) ? 1 : 0)', BARS.slice(0, 4));
    approx(a, [close[0], 0, close[2], 0]);
    approx(b, [close[0], -1, close[2], -1]);
    approx(c, [close[0], close[0], close[2], close[2]]);
    assert.deepEqual(d, [0, 1, 0, 1]);
  });

  test('if / else if / else en bloque con ámbito local', () => {
    const code = [
      'float y = na',
      'if close > open',
      '    t = 1',
      '    y := t',
      'else if close == open',
      '    y := 0',
      'else',
      '    y := -1',
      'plot(y)',
    ].join('\n');
    assert.deepEqual(plots(code)[0], BARS.map(b => (b.close > b.open ? 1 : b.close === b.open ? 0 : -1)));
    assert.throws(() => run('if close > open\n    t = 1\nplot(t)'), /identificador desconocido "t"/);
  });

  test('if anidado', () => {
    const code = 'var n = 0\nif bar_index > 1\n    if bar_index % 2 == 0\n        n := n + 1\nplot(n)';
    assert.deepEqual(plots(code, BARS.slice(0, 6))[0], [0, 0, 1, 1, 2, 2]);
  });

  test('líneas de continuación', () => {
    const [a] = plots('x = close > open ?\n     1 :\n     -1\ny = math.max(1,\n     2)\nplot(x * y)');
    assert.deepEqual(a, BARS.map(b => (b.close > b.open ? 2 : -2)));
  });

  test('math.*', () => {
    const [a, b, c, d, e, f, g, h] = plots([
      'plot(math.abs(-2.5))', 'plot(math.max(1, 5, 3))', 'plot(math.min(4, 2, 8))', 'plot(math.sqrt(16) + math.pow(2, 3))',
      'plot(math.round(2.567, 2))', 'plot(math.sign(-3) + math.round(2.5))', 'plot(math.avg(1, 2, 3, 6))', 'plot(math.log(math.e))',
    ].join('\n'), BARS.slice(0, 1));
    assert.deepEqual([a[0], b[0], c[0], d[0], e[0], f[0], g[0], h[0]], [2.5, 5, 2, 12, 2.57, 2, 3, 1]);
    approx(plots('plot(math.sum(close, 3))')[0], close.map((_, i) => (i < 2 ? NaN : close[i] + close[i - 1] + close[i - 2])));
  });

  test('colores: color.new, color.rgb, hex y por barra', () => {
    const r = run('plot(close, color = close > open ? color.new(color.green, 50) : #ff000080)\nplot(open, color=color.rgb(10, 20, 30))', BARS.slice(0, 4));
    BARS.slice(0, 4).forEach((b, i) => assert.equal(r.plots[0].colors[i], b.close > b.open ? 'rgba(76,175,80,0.5)' : 'rgba(255,0,0,0.502)'));
    assert.equal(r.plots[1].colors[0], '#0a141e');
  });
});

// ── Inputs ──────────────────────────────────────────────────────────────────
describe('inputs', () => {
  const code = 'len = input.int(14, "Length", minval=1)\nmult = input.float(2.0, "Mult")\nsrcIn = input.source(close, "Source")\nshow = input.bool(true, "Show")\nplot(show ? ta.sma(srcIn, len) * mult : na)';
  test('valores por defecto', () => {
    const r = run(code);
    approx(r.plots[0].values, refSma(close, 14).map(v => v * 2));
    assert.deepEqual(r.inputs.map(i => [i.name, i.type, i.defaultValue]), [['len', 'int', 14], ['mult', 'float', 2], ['srcIn', 'source', 'close'], ['show', 'bool', true]]);
  });
  test('sobrescritura por nombre y por título', () => {
    const r = run(code, BARS, { len: 5, Mult: 1, Source: 'high' });
    approx(r.plots[0].values, refSma(high, 5));
  });
  test('sobrescrituras inválidas', () => {
    assert.throws(() => run(code, BARS, { len: 2.5 }), /entero/);
    assert.throws(() => run(code, BARS, { len: 0 }), /mínimo 1/);
    assert.throws(() => run(code, BARS, { Source: 'foo' }), /fuente inválida/);
    assert.throws(() => run(code, BARS, { nope: 1 }), /Inputs desconocidos: nope/);
  });
});

// ── ta.* ────────────────────────────────────────────────────────────────────
describe('ta.*', () => {
  test('sma, ema, rma, wma, vwma', () => {
    const [s, e, r, w, vw] = plots('plot(ta.sma(close, 10))\nplot(ta.ema(close, 10))\nplot(ta.rma(close, 10))\nplot(ta.wma(close, 4))\nplot(ta.vwma(close, 5))');
    approx(s, refSma(close, 10), 1e-9, 'sma');
    approx(e, refEma(close, 10), 1e-9, 'ema');
    approx(r, refRma(close, 10), 1e-9, 'rma');
    approx(w, close.map((_, i) => (i < 3 ? NaN : (close[i - 3] + 2 * close[i - 2] + 3 * close[i - 1] + 4 * close[i]) / 10)), 1e-9, 'wma');
    const pv = BARS.map(b => b.close * b.volume!), vol = BARS.map(b => b.volume!);
    approx(vw, refSma(pv, 5).map((v, i) => v / refSma(vol, 5)[i]), 1e-9, 'vwma');
  });

  test('rsi (Wilder) y valores extremos', () => {
    approx(plots('plot(ta.rsi(close, 14))')[0], refRsi(close, 14), 1e-9);
    const up = makeBars(30).map((b, i) => ({ ...b, close: 100 + i }));
    const v = plots('plot(ta.rsi(close, 14))', up)[0];
    assert.equal(v[29], 100);
  });

  test('macd, bb, stdev', () => {
    const r = run('[m, s, h] = ta.macd(close, 12, 26, 9)\nplot(m)\nplot(s)\nplot(h)\n[mid, up, lo] = ta.bb(close, 20, 2)\nplot(mid)\nplot(up)\nplot(lo)\nplot(ta.stdev(close, 20))');
    const m = refEma(close, 12).map((v, i) => v - refEma(close, 26)[i]);
    const s = refEma(m, 9);
    approx(r.plots[0].values, m); approx(r.plots[1].values, s); approx(r.plots[2].values, m.map((v, i) => v - s[i]));
    const sd = refStdev(close, 20), mid = refSma(close, 20);
    approx(r.plots[3].values, mid); approx(r.plots[4].values, mid.map((v, i) => v + 2 * sd[i])); approx(r.plots[5].values, mid.map((v, i) => v - 2 * sd[i]));
    approx(r.plots[6].values, sd);
  });

  test('tr, atr (RMA), kc', () => {
    const r = run('plot(ta.tr)\nplot(ta.atr(14))\n[b, u, l] = ta.kc(close, 20, 1.5)\nplot(b)\nplot(u)\nplot(l)');
    approx(r.plots[0].values, refTr);
    approx(r.plots[1].values, refRma(refTr, 14));
    const basis = refEma(close, 20), rng = refEma(refTr, 20);
    approx(r.plots[2].values, basis); approx(r.plots[3].values, basis.map((v, i) => v + 1.5 * rng[i])); approx(r.plots[4].values, basis.map((v, i) => v - 1.5 * rng[i]));
    approx(plots('plot(ta.tr(false))', BARS.slice(0, 2))[0].slice(0, 1), [NaN]);
  });

  test('highest, lowest (formas larga y corta), change, mom, roc', () => {
    const [h, l, hs, ch, mo, ro] = plots('plot(ta.highest(close, 5))\nplot(ta.lowest(close, 5))\nplot(ta.highest(5))\nplot(ta.change(close))\nplot(ta.mom(close, 3))\nplot(ta.roc(close, 3))');
    approx(h, close.map((_, i) => (i < 4 ? NaN : Math.max(...close.slice(i - 4, i + 1)))));
    approx(l, close.map((_, i) => (i < 4 ? NaN : Math.min(...close.slice(i - 4, i + 1)))));
    approx(hs, high.map((_, i) => (i < 4 ? NaN : Math.max(...high.slice(i - 4, i + 1)))));
    approx(ch, close.map((v, i) => (i < 1 ? NaN : v - close[i - 1])));
    approx(mo, close.map((v, i) => (i < 3 ? NaN : v - close[i - 3])));
    approx(ro, close.map((v, i) => (i < 3 ? NaN : (100 * (v - close[i - 3])) / close[i - 3])));
  });

  test('linreg: recta exacta', () => {
    const line = makeBars(30).map((b, i) => ({ ...b, close: 10 + 2 * i }));
    const [a, b] = plots('plot(ta.linreg(close, 10, 0))\nplot(ta.linreg(close, 10, 2))', line);
    approx(a.slice(9), line.slice(9).map(b => b.close));
    approx(b.slice(9), line.slice(9).map(b => b.close - 4));
  });

  test('crossover, crossunder, cross', () => {
    const data = [1, 3, 2, 0, 4].map((c, i) => ({ time: i * 60, open: c, high: c, low: c, close: c, volume: 1 }));
    const [o, u, x] = plots('plot(ta.crossover(close, 2) ? 1 : 0)\nplot(ta.crossunder(close, 2) ? 1 : 0)\nplot(ta.cross(close, 2) ? 1 : 0)', data);
    assert.deepEqual(o, [0, 1, 0, 0, 1]);
    assert.deepEqual(u, [0, 0, 0, 1, 0]); // en la barra 2 close == 2: crossunder exige close < 2
    assert.deepEqual(x, [0, 1, 0, 1, 1]);
  });

  test('stoch, cci, cum, barssince, valuewhen', () => {
    const r = run('plot(ta.stoch(close, high, low, 14))\nplot(ta.cum(volume))\nup = close > open\nplot(ta.barssince(up))\nplot(ta.valuewhen(up, close, 0))\nplot(ta.valuewhen(up, close, 1))\nplot(ta.cci(close, 20))');
    const hh = high.map((_, i) => (i < 13 ? NaN : Math.max(...high.slice(i - 13, i + 1))));
    const ll = low.map((_, i) => (i < 13 ? NaN : Math.min(...low.slice(i - 13, i + 1))));
    approx(r.plots[0].values, close.map((c, i) => (100 * (c - ll[i])) / (hh[i] - ll[i])));
    let acc = 0;
    approx(r.plots[1].values, BARS.map(b => (acc += b.volume!)));
    const ups = BARS.map(b => b.close > b.open);
    let since = NaN; const last: number[] = [];
    const exp0: number[] = [], exp1: number[] = [], bs: number[] = [];
    ups.forEach((u, i) => { if (u) { since = 0; last.push(close[i]); } else if (!Number.isNaN(since)) since++; bs.push(since); exp0.push(last.at(-1) ?? NaN); exp1.push(last.at(-2) ?? NaN); });
    approx(r.plots[2].values, bs); approx(r.plots[3].values, exp0); approx(r.plots[4].values, exp1);
    const m = refSma(close, 20);
    approx(r.plots[5].values, close.map((c, i) => {
      if (i < 19) return NaN;
      const w = close.slice(i - 19, i + 1), md = w.reduce((s, v) => s + Math.abs(v - m[i]), 0) / 20;
      return (c - m[i]) / (0.015 * md);
    }));
  });

  test('supertrend: tendencia simple', () => {
    const up = makeBars(60).map((b, i) => ({ ...b, open: 100 + i, close: 100.5 + i, high: 101 + i, low: 99.5 + i }));
    const r = run('[st, dir] = ta.supertrend(3, 10)\nplot(st)\nplot(dir)', up);
    const [st, dir] = r.plots.map(p => p.values);
    assert.ok(Number.isNaN(st[5]), 'na durante el calentamiento del ATR');
    for (let i = 20; i < 60; i++) {
      assert.equal(dir[i], -1, `dirección alcista en ${i}`);
      assert.ok(st[i] < up[i].low, 'la línea queda bajo el precio');
    }
  });

  test('supertrend nativo = implementación Pine de referencia interpretada', () => {
    const ref = [
      'pine_atr = ta.rma(ta.tr(true), 10)',
      'factor = 3.0',
      'upperBand = hl2 + factor * pine_atr',
      'lowerBand = hl2 - factor * pine_atr',
      'prevLowerBand = nz(lowerBand[1])',
      'prevUpperBand = nz(upperBand[1])',
      'lowerBand := lowerBand > prevLowerBand or close[1] < prevLowerBand ? lowerBand : prevLowerBand',
      'upperBand := upperBand < prevUpperBand or close[1] > prevUpperBand ? upperBand : prevUpperBand',
      'int direction = na',
      'float superTrend = na',
      'prevSuperTrend = superTrend[1]',
      'if na(pine_atr[1])',
      '    direction := 1',
      'else if prevSuperTrend == prevUpperBand',
      '    direction := close > upperBand ? -1 : 1',
      'else',
      '    direction := close < lowerBand ? 1 : -1',
      'superTrend := direction == -1 ? lowerBand : upperBand',
      '[st, dir] = ta.supertrend(3, 10)',
      'plot(superTrend)', 'plot(direction)', 'plot(st)', 'plot(dir)',
    ].join('\n');
    const [rs, rd, st, dir] = plots(ref);
    const ok = st.map(v => !Number.isNaN(v));
    approx(st.filter((_, i) => ok[i]), rs.filter((_, i) => ok[i]));
    approx(dir.slice(10), rd.slice(10));
    assert.ok(dir.slice(10).includes(1) && dir.slice(10).includes(-1), 'los datos tienen cambios de tendencia');
  });

  test('sar: tendencia simple y referencia Pine interpretada', () => {
    const up = makeBars(40).map((b, i) => ({ ...b, open: 100 + i, close: 100.8 + i, high: 101 + i, low: 99.6 + i }));
    const s = plots('plot(ta.sar(0.02, 0.02, 0.2))', up)[0];
    assert.ok(Number.isNaN(s[0]));
    for (let i = 2; i < 40; i++) assert.ok(s[i] <= up[i].low, `SAR bajo el mínimo en ${i}`);
    const ref = [
      'start = 0.02', 'inc = 0.02', 'mx = 0.2',
      'var float result = na', 'var float maxMin = na', 'var float acceleration = na', 'var bool isBelow = false',
      'bool isFirstTrendBar = false',
      'if bar_index == 1',
      '    if close > close[1]',
      '        isBelow := true', '        maxMin := high', '        result := low[1]',
      '    else',
      '        isBelow := false', '        maxMin := low', '        result := high[1]',
      '    isFirstTrendBar := true', '    acceleration := start',
      'result := result + acceleration * (maxMin - result)',
      'if isBelow',
      '    if result > low',
      '        isFirstTrendBar := true', '        isBelow := false', '        result := math.max(high, maxMin)', '        maxMin := low', '        acceleration := start',
      'else',
      '    if result < high',
      '        isFirstTrendBar := true', '        isBelow := true', '        result := math.min(low, maxMin)', '        maxMin := high', '        acceleration := start',
      'if not isFirstTrendBar',
      '    if isBelow',
      '        if high > maxMin',
      '            maxMin := high', '            acceleration := math.min(acceleration + inc, mx)',
      '    else',
      '        if low < maxMin',
      '            maxMin := low', '            acceleration := math.min(acceleration + inc, mx)',
      'if isBelow',
      '    result := math.min(result, low[1])',
      '    if bar_index > 1',
      '        result := math.min(result, low[2])',
      'else',
      '    result := math.max(result, high[1])',
      '    if bar_index > 1',
      '        result := math.max(result, high[2])',
      'plot(result)', 'plot(ta.sar(start, inc, mx))',
    ].join('\n');
    const [a, b] = plots(ref);
    approx(b, a);
  });

  test('dmi nativo = referencia Pine interpretada', () => {
    const ref = [
      'up = ta.change(high)', 'down = -ta.change(low)',
      'plusDM = na(up) ? na : (up > down and up > 0 ? up : 0)',
      'minusDM = na(down) ? na : (down > up and down > 0 ? down : 0)',
      'trur = ta.rma(ta.tr(true), 14)',
      'plus = fixnan(100 * ta.rma(plusDM, 14) / trur)',
      'minus = fixnan(100 * ta.rma(minusDM, 14) / trur)',
      'sum = plus + minus',
      'adx = 100 * ta.rma(math.abs(plus - minus) / (sum == 0 ? 1 : sum), 14)',
      '[p, m, a] = ta.dmi(14, 14)',
      'plot(plus)', 'plot(minus)', 'plot(adx)', 'plot(p)', 'plot(m)', 'plot(a)',
    ].join('\n');
    const v = plots(ref);
    approx(v[3], v[0]); approx(v[4], v[1]); approx(v[5], v[2]);
    assert.ok(v[5].filter(x => !Number.isNaN(x)).length > 200);
  });

  test('vwap anclado diario y bandas', () => {
    const intraday = makeBars(48, 7, 3600, 1704067200); // 2 días de velas de 1 h
    const r = run('plot(ta.vwap(hlc3))\n[v, u, l] = ta.vwap(hlc3, timeframe.change("D"), 2)\nplot(v)\nplot(u)\nplot(l)\nplot(ta.vwap(close, false))', intraday);
    let sv = 0, spv = 0, sp2 = 0, acv = 0, acp = 0;
    const exp: number[] = [], up: number[] = [], acc: number[] = [];
    intraday.forEach((b, i) => {
      if (i % 24 === 0) { sv = 0; spv = 0; sp2 = 0; }
      const p = (b.high + b.low + b.close) / 3;
      sv += b.volume!; spv += p * b.volume!; sp2 += p * p * b.volume!;
      const vw = spv / sv;
      exp.push(vw); up.push(vw + 2 * Math.sqrt(Math.max(0, sp2 / sv - vw * vw)));
      acv += b.volume!; acp += b.close * b.volume!; acc.push(acp / acv);
    });
    approx(r.plots[0].values, exp); approx(r.plots[1].values, exp); approx(r.plots[2].values, up);
    approx(r.plots[4].values, acc, 1e-9, 'vwap acumulado (anchor=false)');
  });
});

// ── Salidas ─────────────────────────────────────────────────────────────────
describe('salidas', () => {
  test('plot con estilo, grosor, offset y display', () => {
    const r = runPine('//@version=5\nindicator("x", overlay=true)\nplot(close, "A", color.red, 3, plot.style_stepline, offset=5)\nplot(open, "B", display=display.none)\nplot(close, "C", style=plot.style_circles)', BARS.slice(0, 20));
    assert.deepEqual([r.plots[0].title, r.plots[0].linewidth, r.plots[0].style, r.plots[0].offset], ['A', 3, 'stepline', 5]);
    const v = toVisuals(r, BARS.slice(0, 20));
    assert.equal(v.visuals.futureBars, 5);
    assert.equal(v.series.length, 2, 'display.none no se dibuja');
    assert.equal(v.series[0].data.length, 25);
    assert.ok(Number.isNaN(v.series[0].data[4]));
    assert.equal(v.series[0].data[5], BARS[0].close);
    assert.equal(v.series[1].style, 'circles');
  });

  test('fill entre plots y entre hlines con color por barra', () => {
    const code = 'a = plot(high)\nb = plot(low)\nfill(a, b, color = close > open ? color.new(color.green, 80) : color.new(color.red, 80))\nh1 = hline(70)\nh2 = hline(30)\nfill(h1, h2, color.new(color.purple, 90))';
    const r = run(code, BARS.slice(0, 10));
    const v = toVisuals(r, BARS.slice(0, 10));
    assert.equal(v.visuals.fills!.length, 2);
    approx(v.visuals.fills![0].upper, high.slice(0, 10));
    assert.equal(v.visuals.fills![0].colors[0], BARS[0].close > BARS[0].open ? 'rgba(76,175,80,0.2)' : 'rgba(255,82,82,0.2)');
    assert.deepEqual(v.visuals.fills![1].upper.slice(0, 2), [70, 70]);
    assert.throws(() => run('a = plot(high)\nfill(a, close, color.red)'), /dos plot/);
  });

  test('plotshape, bgcolor, barcolor y señales', () => {
    const code = 'bull = ta.crossover(ta.ema(close, 5), ta.ema(close, 20))\nplotshape(bull, "Compra", shape.triangleup, location.belowbar, color.lime, text="C")\nbgcolor(close > open ? color.new(color.green, 90) : na)\nbarcolor(bull ? color.yellow : na)\nplot(close)';
    const r = runPine(code.replace(/^/, '//@version=5\nindicator("S", overlay=true)\n'), BARS);
    const v = toVisuals(r, BARS);
    const hits = r.shapes[0].hits.filter(Boolean).length;
    assert.ok(hits > 0);
    assert.equal(v.visuals.markers![0].items.length, hits);
    assert.deepEqual([v.visuals.markers![0].items[0].shape, v.visuals.markers![0].items[0].position, v.visuals.markers![0].items[0].text], ['arrowUp', 'belowBar', 'C']);
    assert.equal(v.signals.length, hits);
    assert.equal(v.signals[0].type, 'BUY');
    assert.ok(v.visuals.backgrounds![0].colors.some(c => c === null) && v.visuals.backgrounds![0].colors.some(Boolean));
    assert.equal(v.visuals.barColors!.filter(Boolean).length, hits);
  });
});

// ── Errores y límites ───────────────────────────────────────────────────────
describe('errores y límites', () => {
  const bad = (body: string, re: RegExp) => assert.throws(() => run(body), (e: Error) => (e instanceof PineSyntaxError || e instanceof PineRuntimeError) && re.test(e.message), `"${body}" debería fallar con ${re}`);
  test('sintaxis con número de línea', () => {
    bad('x = (1 + 2\nplot(x)', /Línea 3: se esperaba "\)"/);
    bad('x = 1 +\nplot(x', /Línea \d+:/);
    bad('x = "sin cerrar\nplot(x)', /cadena sin cerrar/);
    bad('x = 1 @ 2\nplot(x)', /carácter no soportado "@"/);
  });
  test('identificadores y funciones fuera de la lista blanca', () => {
    bad('plot(foo)', /Línea 3: identificador desconocido "foo"/);
    bad('plot(request.security("X", "D", close))', /función no soportada "request.security\(\)"/);
    bad('plot(ta.sma(close))', /falta el argumento "length"/);
    bad('plot(ta.sma(close, 10, 3))', /como mucho 2 argumentos/);
    bad('plot(ta.sma(close, lenght=10))', /argumento desconocido "lenght"/);
    bad('x := 1\nplot(x)', /no está declarada/);
    bad('x = 1\nx = 2\nplot(x)', /ya está declarada/);
    bad('close = 1\nplot(close)', /no se puede redefinir/);
  });
  test('construcciones no soportadas', () => {
    bad('f(x) => x * 2\nplot(f(close))', /funciones definidas por el usuario/);
    bad('for i = 0 to 10\n    x = i\nplot(close)', /no soportada: "for"/);
    bad('if close > open\n    plot(close)', /solo puede usarse en el ámbito global/);
    bad('[a, b] = ta.rsi(close, 14)\nplot(a)', /no devuelve una tupla/);
    bad('[a, b] = ta.macd(close, 12, 26, 9)\nplot(a)', /devuelve 3 valores/);
    assert.throws(() => runPine('indicator("x")\nplot(close)', BARS), /Falta la directiva/);
    assert.throws(() => runPine('//@version=5\nplot(close)', BARS), /Falta la llamada indicator/);
    assert.throws(() => runPine('//@version=5\nindicator("x")\nx = 1', BARS), /no tiene salidas/);
  });
  test('límites de tamaño, anidamiento e historial', () => {
    bad(`x = ${'('.repeat(80)}1${')'.repeat(80)}\nplot(x)`, /demasiado anidada/);
    bad(Array.from({ length: 501 }, (_, i) => `v${i} = ${i}`).join('\n') + '\nplot(v0)', /Demasiadas sentencias/);
    bad('plot(close[-1])', /índice de historial inválido/);
    bad('plot(ta.sma(close, 100000))', /longitud debe estar entre 1 y 5000/);
    bad('plot(ta.sma(close, 0))', /longitud/);
  });
  test('presupuesto de ejecución', async () => {
    const { RUN_LIMITS } = await import('../src/pine/interp.ts');
    const prev = RUN_LIMITS.maxOps;
    RUN_LIMITS.maxOps = 10_000;
    try { assert.throws(() => run('plot(ta.sma(close, 200))'), /presupuesto de ejecución/); } finally { RUN_LIMITS.maxOps = prev; }
  });
  test('checkPine valida sin datos', () => {
    assert.equal(checkPine(src('plot(ta.rsi(close, 14))')).plots.length, 1);
    assert.throws(() => checkPine(src('plot(nope)')), /identificador desconocido/);
  });
});

// ── Indicadores incluidos y seguridad ───────────────────────────────────────
describe('indicadores incluidos', () => {
  for (const [name, ind] of Object.entries(listIndicators())) {
    test(`${name} se ejecuta y tiene salidas`, () => {
      const data = name.startsWith('vwap') ? makeBars(300, 3, 300) : BARS; // VWAP diario: velas de 5 min
      const r = runPine(ind.code, data);
      const v = toVisuals(r, data);
      assert.ok(v.series.length > 0, 'al menos una serie');
      for (const s of v.series) assert.ok(s.data.some(x => Number.isFinite(x)), `${s.name} tiene valores`);
      const meta = analyzePine(ind.code);
      assert.equal(meta.isValid, true);
    });
  }
  test('rsi y macd conservan las señales heredadas', () => {
    const rsi = runPine(listIndicators().rsi.code, BARS);
    assert.ok(rsi.signals.length > 0 && rsi.signals.every(s => s.indicator === 'RSI'));
    const macd = runPine(listIndicators().macd.code, BARS);
    assert.ok(macd.signals.length > 0 && macd.signals.every(s => s.indicator === 'MACD'));
  });
});

test('src/pine no usa eval, new Function ni vm', () => {
  const dir = join(import.meta.dirname, '..', 'src', 'pine');
  for (const f of readdirSync(dir)) {
    const code = readFileSync(join(dir, f), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/\beval\s*\(|new\s+Function|from\s+['"](node:)?vm['"]/.test(code), `${f} usa construcciones prohibidas`);
  }
});
