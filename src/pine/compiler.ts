import { createHash } from 'crypto';
import type { CandlestickData } from '../types.js';
import type { PineAST, PineInput } from './parser.js';

export interface CompiledPine {
  hash: string;
  ast: PineAST;
  inputs: PineInput[];
}

// Cache: hash del código → CompiledPine
const cache = new Map<string, CompiledPine>();

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex').slice(0, 16);
}

export function compilePineScript(ast: PineAST, originalCode: string): CompiledPine {
  const hash = hashCode(originalCode);
  const cached = cache.get(hash);
  if (cached) return cached;

  const compiled: CompiledPine = { hash, ast, inputs: ast.inputs };
  cache.set(hash, compiled);
  return compiled;
}

export function clearCompilerCache(): void {
  cache.clear();
}

// ── TA helpers (ejecutados directamente sobre arrays, sin eval) ──────────────

export function sma(src: number[], len: number): number[] {
  return src.map((_, i) => {
    if (i < len - 1) return NaN;
    let s = 0;
    for (let j = i - len + 1; j <= i; j++) s += src[j];
    return s / len;
  });
}

export function ema(src: number[], len: number): number[] {
  const k = 2 / (len + 1);
  const out: number[] = [];
  src.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1] * (1 - k)));
  return out;
}

export function rsi(src: number[], len: number): number[] {
  const out = new Array<number>(src.length).fill(NaN);
  let gains = 0, losses = 0;
  for (let i = 1; i <= len; i++) {
    const d = src[i] - src[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  let avgG = gains / len, avgL = losses / len;
  out[len] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = len + 1; i < src.length; i++) {
    const d = src[i] - src[i - 1];
    avgG = (avgG * (len - 1) + (d > 0 ? d : 0)) / len;
    avgL = (avgL * (len - 1) + (d < 0 ? -d : 0)) / len;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

export function atr(data: CandlestickData[], len: number): number[] {
  const tr = data.map((c, i) => {
    if (i === 0) return c.high - c.low;
    return Math.max(c.high - c.low, Math.abs(c.high - data[i - 1].close), Math.abs(c.low - data[i - 1].close));
  });
  return sma(tr, len);
}

export function stdev(src: number[], len: number): number[] {
  return src.map((_, i) => {
    if (i < len - 1) return NaN;
    let s = 0;
    for (let j = i - len + 1; j <= i; j++) s += src[j];
    const m = s / len;
    let v = 0;
    for (let j = i - len + 1; j <= i; j++) v += (src[j] - m) ** 2;
    return Math.sqrt(v / len);
  });
}

export function highest(src: number[], len: number): number[] {
  return src.map((_, i) => (i < len - 1 ? NaN : Math.max(...src.slice(i - len + 1, i + 1))));
}

export function lowest(src: number[], len: number): number[] {
  return src.map((_, i) => (i < len - 1 ? NaN : Math.min(...src.slice(i - len + 1, i + 1))));
}

export function macd(src: number[], fast: number, slow: number, signal: number): [number[], number[], number[]] {
  const emaFast = ema(src, fast);
  const emaSlow = ema(src, slow);
  const macdLine = emaFast.map((v, i) => v - emaSlow[i]);
  const signalLine = ema(macdLine, signal);
  const hist = macdLine.map((v, i) => v - signalLine[i]);
  return [macdLine, signalLine, hist];
}

export function bb(src: number[], len: number, mult: number): [number[], number[], number[]] {
  const basis = sma(src, len);
  const sd = stdev(src, len);
  return [
    basis.map((v, i) => v + mult * sd[i]),
    basis,
    basis.map((v, i) => v - mult * sd[i]),
  ];
}

export function mom(src: number[], len: number): number[] {
  return src.map((v, i) => (i < len ? NaN : v - src[i - len]));
}

export function roc(src: number[], len: number): number[] {
  return src.map((v, i) => (i < len ? NaN : (v - src[i - len]) / src[i - len] * 100));
}

export function linreg(src: number[], len: number, offset: number): number[] {
  return src.map((_, i) => {
    if (i < len - 1) return NaN;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let j = 0; j < len; j++) {
      const y = src[i - len + 1 + j];
      sumX += j; sumY += y; sumXY += j * y; sumX2 += j * j;
    }
    const denom = len * sumX2 - sumX * sumX;
    if (denom === 0) return NaN;
    const slope = (len * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / len;
    return slope * (len - 1 - offset) + intercept;
  });
}

export function trueRange(data: CandlestickData[]): number[] {
  return data.map((c, i) =>
    i === 0 ? c.high - c.low
            : Math.max(c.high - c.low, Math.abs(c.high - data[i - 1].close), Math.abs(c.low - data[i - 1].close)),
  );
}

export function arraySubtract(a: number[], b: number[]): number[] {
  return a.map((v, i) => v - b[i]);
}
