import type { CandlestickData, SeriesInput, Signal } from '../types.js';
import type { PineAST } from './parser.js';
import * as ta from './compiler.js';
import { evalCondition, parseConditionalColor, plotStyleToType, resolvePineColor, staticColor } from './colors.js';

// Ejecuta un indicador compilado sobre datos OHLCV y retorna series + señales
export function executeIndicator(
  ast: PineAST,
  data: CandlestickData[],
): { series: SeriesInput[]; signals: Signal[] } {
  const close = data.map(c => c.close);
  const high  = data.map(c => c.high);
  const low   = data.map(c => c.low);
  const open  = data.map(c => c.open);
  const vol   = data.map(c => c.volume ?? 0);

  // Construye un mapa de variables a partir del cuerpo Pine
  const vars = buildVarMap(ast, close, high, low, open, vol, data);

  const series: SeriesInput[] = ast.plots.map(plot => {
    const literal = Number(plot.source);
    const values = vars[plot.source] ?? vars[plot.name] ?? (isNaN(literal) ? NaN : literal);
    const arr = Array.isArray(values) ? values : new Array(data.length).fill(values);

    // Color por barra para ternarios simples: `val > 0 ? color.lime : color.red`
    const cond = parseConditionalColor(plot.color);
    const condVar = cond && vars[cond.variable];
    const colors = cond && Array.isArray(condVar)
      ? condVar.map(v => (isNaN(v) ? undefined : evalCondition(v, cond.op, cond.threshold) ? cond.whenTrue : cond.whenFalse))
      : undefined;

    return {
      name: plot.name,
      data: arr,
      type: plotStyleToType(plot.style),
      color: staticColor(plot.color),
      position: ast.overlay ? 'overlay' : 'panel',
      ...(colors ? { colors } : {}),
    } as SeriesInput;
  });

  // hline() → líneas de precio sobre la primera serie del indicador
  if (series.length > 0 && ast.hlines.length > 0) {
    series[0].priceLines = ast.hlines.map(h => ({ price: h.value, title: h.title, color: resolvePineColor(h.color) }));
  }

  const signals = extractSignals(ast, vars, data);

  return { series, signals };
}

// Resuelve variables del cuerpo Pine usando las funciones TA del compiler
function buildVarMap(
  ast: PineAST,
  close: number[],
  high: number[],
  low: number[],
  open: number[],
  vol: number[],
  data: CandlestickData[],
): Record<string, number[] | number> {
  const trArr = ta.trueRange(data);
  const vars: Record<string, number[] | number> = { close, high, low, open, volume: vol, 'ta.tr': trArr };

  // Obtener longitudes desde inputs del AST
  const inputValues: Record<string, number> = {};
  for (const inp of ast.inputs) {
    inputValues[inp.name] = inp.defaultValue as number;
  }

  // Heurística: detectar los patrones más comunes y ejecutarlos
  const body = ast.rawBody;

  // RSI
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.rsi\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 14;
    vars[varName] = ta.rsi(srcArr, len);
  }

  // SMA
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.sma\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    vars[varName] = ta.sma(srcArr, len);
  }

  // EMA
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.ema\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    vars[varName] = ta.ema(srcArr, len);
  }

  // ATR
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.atr\((\w+)\)/g)) {
    const [, varName, lenName] = m;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 14;
    vars[varName] = ta.atr(data, len);
  }

  // MACD — [macdLine, signalLine, hist] = ta.macd(src, fast, slow, signal)
  for (const m of body.matchAll(/\[(\w+),\s*(\w+),\s*(\w+)\]\s*=\s*ta\.macd\((\w+),\s*(\w+),\s*(\w+),\s*(\w+)\)/g)) {
    const [, v1, v2, v3, src, fast, slow, sig] = m;
    const srcArr = vars[src] as number[] ?? close;
    const [macdLine, signalLine, hist] = ta.macd(
      srcArr,
      inputValues[fast] ?? parseInt(fast, 10) ?? 12,
      inputValues[slow] ?? parseInt(slow, 10) ?? 26,
      inputValues[sig]  ?? parseInt(sig, 10)  ?? 9,
    );
    vars[v1] = macdLine;
    vars[v2] = signalLine;
    vars[v3] = hist;
  }

  // Bollinger Bands — [upper, basis, lower] = ta.bb(src, len, mult)
  for (const m of body.matchAll(/\[(\w+),\s*(\w+),\s*(\w+)\]\s*=\s*ta\.bb\((\w+),\s*(\w+),\s*([\d.]+)\)/g)) {
    const [, v1, v2, v3, src, lenName, mult] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    const [upper, basis, lower] = ta.bb(srcArr, len, parseFloat(mult));
    vars[v1] = upper;
    vars[v2] = basis;
    vars[v3] = lower;
  }

  // Stdev
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.stdev\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    vars[varName] = ta.stdev(srcArr, len);
  }

  // MOM
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.mom\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 10;
    vars[varName] = ta.mom(srcArr, len);
  }

  // ROC
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.roc\((\w+),\s*(\w+)\)/g)) {
    const [, varName, src, lenName] = m;
    const srcArr = vars[src] as number[] ?? close;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 10;
    vars[varName] = ta.roc(srcArr, len);
  }

  // SMA of ta.tr  e.g.  rangema = ta.sma(ta.tr, lengthKC)
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.sma\(ta\.tr,\s*(\w+)\)/g)) {
    const [, varName, lenName] = m;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    vars[varName] = ta.sma(trArr, len);
  }

  // Array subtraction: x = a - b  (where a and b are known array vars)
  for (const m of body.matchAll(/(\w+)\s*=\s*(\w+)\s*-\s*(\w+)(?!\s*\*|\s*\/)/g)) {
    const [, varName, aName, bName] = m;
    if (varName in vars) continue; // already computed
    const a = vars[aName] as number[] | undefined;
    const b = vars[bName] as number[] | undefined;
    if (Array.isArray(a) && Array.isArray(b)) vars[varName] = ta.arraySubtract(a, b);
  }

  // linreg with simple variable: val = ta.linreg(src, len, offset)
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.linreg\((\w+),\s*(\w+),\s*(\d+)\)/g)) {
    const [, varName, src, lenName, offsetStr] = m;
    const srcArr = vars[src] as number[] | undefined;
    if (!srcArr) continue;
    const len = inputValues[lenName] ?? parseInt(lenName, 10) ?? 20;
    vars[varName] = ta.linreg(srcArr, len, parseInt(offsetStr, 10));
  }

  // linreg with inline subtraction: val = ta.linreg(a - ta.sma(b, len), len, offset)
  for (const m of body.matchAll(/(\w+)\s*=\s*ta\.linreg\((\w+)\s*-\s*ta\.sma\((\w+),\s*(\w+)\),\s*(\w+),\s*(\d+)\)/g)) {
    const [, varName, aName, bName, innerLen, outerLen, offsetStr] = m;
    const a = vars[aName] as number[] | undefined ?? (aName === 'close' ? close : undefined);
    const b = vars[bName] as number[] | undefined ?? (bName === 'close' ? close : undefined);
    if (!a || !b) continue;
    const len1 = inputValues[innerLen] ?? parseInt(innerLen, 10) ?? 20;
    const len2 = inputValues[outerLen] ?? parseInt(outerLen, 10) ?? 20;
    const diff = ta.arraySubtract(a, ta.sma(b, len1));
    vars[varName] = ta.linreg(diff, len2, parseInt(offsetStr, 10));
  }

  return vars;
}

function extractSignals(
  ast: PineAST,
  vars: Record<string, number[] | number>,
  data: CandlestickData[],
): Signal[] {
  const signals: Signal[] = [];
  const body = ast.rawBody;

  // RSI signals
  const rsiMatch = body.match(/(\w+)\s*=\s*ta\.rsi\(/);
  if (rsiMatch) {
    const rsiVals = vars[rsiMatch[1]] as number[] | undefined;
    if (rsiVals) {
      rsiVals.forEach((v, i) => {
        if (i === 0 || isNaN(v)) return;
        const prev = rsiVals[i - 1];
        if (prev <= 30 && v > 30) {
          signals.push({ time: data[i].time, type: 'BUY', indicator: 'RSI', reason: 'RSI crossed above 30 (oversold)', price: data[i].close, strength: 0.7 });
        } else if (prev >= 70 && v < 70) {
          signals.push({ time: data[i].time, type: 'SELL', indicator: 'RSI', reason: 'RSI crossed below 70 (overbought)', price: data[i].close, strength: 0.7 });
        }
      });
    }
  }

  // MACD signals
  const macdMatch = body.match(/\[(\w+),\s*(\w+)/);
  if (macdMatch && body.includes('ta.macd')) {
    const macdLine   = vars[macdMatch[1]] as number[] | undefined;
    const signalLine = vars[macdMatch[2]] as number[] | undefined;
    if (macdLine && signalLine) {
      macdLine.forEach((v, i) => {
        if (i === 0 || isNaN(v) || isNaN(signalLine[i])) return;
        const prevM = macdLine[i - 1], prevS = signalLine[i - 1];
        if (prevM <= prevS && v > signalLine[i]) {
          signals.push({ time: data[i].time, type: 'BUY', indicator: 'MACD', reason: 'MACD crossed above signal', price: data[i].close, strength: 0.65 });
        } else if (prevM >= prevS && v < signalLine[i]) {
          signals.push({ time: data[i].time, type: 'SELL', indicator: 'MACD', reason: 'MACD crossed below signal', price: data[i].close, strength: 0.65 });
        }
      });
    }
  }

  return signals;
}
