import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

export interface IndicatorEntry {
  code: string;
  description: string;
  builtin: boolean;
}

// Built-in indicators sourced from the paper-trader project
const BUILT_IN: Record<string, IndicatorEntry> = {
  rsi: {
    description: 'Relative Strength Index (14) — momentum oscillator 0-100',
    builtin: true,
    code: `//@version=5
indicator("RSI", overlay=false)
length = input.int(14, "RSI Length")
rsi = ta.rsi(close, length)
plot(rsi, "RSI", color=color.purple)
hline(70, "Overbought", color=color.red, linestyle=hline.style_dashed)
hline(30, "Oversold", color=color.green, linestyle=hline.style_dashed)
hline(50, "Midline", color=color.gray, linestyle=hline.style_dotted)`,
  },

  macd: {
    description: 'MACD (12,26,9) — trend + momentum with signal line and histogram',
    builtin: true,
    code: `//@version=5
indicator("MACD", overlay=false)
[macd, signal, hist] = ta.macd(close, 12, 26, 9)
plot(macd, "MACD", color=color.blue)
plot(signal, "Signal", color=color.red)
plot(hist, "Histogram", color=color.gray, style=plot.style_histogram)`,
  },

  bollinger: {
    description: 'Bollinger Bands (20, 2σ) — price channel overlay with basis SMA',
    builtin: true,
    code: `//@version=5
indicator("Bollinger Bands", overlay=true)
length = input.int(20, "Length")
mult = input.float(2.0, "Multiplier")
basis = ta.sma(close, length)
dev = mult * ta.stdev(close, length)
upper = basis + dev
lower = basis - dev
plot(basis, "Basis", color=color.blue)
plot(upper, "Upper", color=color.red)
plot(lower, "Lower", color=color.green)`,
  },

  ema_cross: {
    description: 'EMA 20/50 crossover — fast/slow moving average overlay with trend signals',
    builtin: true,
    code: `//@version=5
indicator("EMA Crossover", overlay=true)
fast = input.int(20, "Fast EMA")
slow = input.int(50, "Slow EMA")
ema_fast = ta.ema(close, fast)
ema_slow = ta.ema(close, slow)
cross_up = ta.crossover(ema_fast, ema_slow)
cross_down = ta.crossunder(ema_fast, ema_slow)
plot(ema_fast, "Fast EMA", color=color.blue, linewidth=2)
plot(ema_slow, "Slow EMA", color=color.red, linewidth=2)`,
  },

  sma: {
    description: 'Simple Moving Average (20) — price trend overlay',
    builtin: true,
    code: `//@version=5
indicator("SMA", overlay=true)
length = input.int(20, "Length")
sma = ta.sma(close, length)
plot(sma, "SMA", color=color.blue)`,
  },

  atr: {
    description: 'Average True Range (14) — volatility measurement in price units',
    builtin: true,
    code: `//@version=5
indicator("ATR", overlay=false)
length = input.int(14, "ATR Length")
atr = ta.atr(length)
atr_sma = ta.sma(atr, 20)
plot(atr, "ATR", color=color.orange)
plot(atr_sma, "ATR SMA", color=color.blue, linestyle=line.style_dashed)`,
  },

  roc: {
    description: 'Rate of Change (14) — percentage price change over N periods',
    builtin: true,
    code: `//@version=5
indicator("Rate of Change", overlay=false)
length = input.int(14, "ROC Length")
roc = (close - close[length]) / close[length] * 100
roc_sma = ta.sma(roc, 10)
plot(roc, "ROC %", color=color.blue)
plot(roc_sma, "ROC SMA", color=color.orange)
hline(0, "Zero", color=color.gray)`,
  },

  squeeze: {
    description: 'Squeeze Momentum (LazyBear) — BB vs KC squeeze with linear regression momentum',
    builtin: true,
    code: `//@version=5
indicator("Squeeze Momentum", overlay=false, shorttitle="SQZ")
length = input.int(20, "BB Length")
mult = input.float(2.0, "BB MultFactor")
lengthKC = input.int(20, "KC Length")
multKC = input.float(1.5, "KC MultFactor")
basis = ta.sma(close, length)
dev = multKC * ta.stdev(close, length)
upperBB = basis + dev
lowerBB = basis - dev
ma = ta.sma(close, lengthKC)
rangema = ta.sma(ta.tr, lengthKC)
upperKC = ma + rangema * multKC
lowerKC = ma - rangema * multKC
sqzOn = lowerBB > lowerKC and upperBB < upperKC
val = ta.linreg(close - ta.sma(close, lengthKC), lengthKC, 0)
plot(val, "Momentum", color=val > 0 ? color.lime : color.red, style=plot.style_histogram, linewidth=4)
plot(0, "Zero", color=sqzOn ? color.black : color.gray, style=plot.style_cross, linewidth=2)`,
  },
};

const INDICATORS_PATH = resolve(process.env.INDICATORS_PATH ?? './indicators.json');

let custom: Record<string, Omit<IndicatorEntry, 'builtin'>> = {};

function load() {
  if (!existsSync(INDICATORS_PATH)) return;
  try {
    custom = JSON.parse(readFileSync(INDICATORS_PATH, 'utf8'));
  } catch {
    custom = {};
  }
}

function save() {
  writeFileSync(INDICATORS_PATH, JSON.stringify(custom, null, 2), 'utf8');
}

load();

export function getIndicator(name: string): IndicatorEntry | undefined {
  if (name in BUILT_IN) return BUILT_IN[name];
  if (name in custom) return { ...custom[name], builtin: false };
  return undefined;
}

export function listIndicators(): Record<string, IndicatorEntry> {
  const result: Record<string, IndicatorEntry> = {};
  for (const [k, v] of Object.entries(BUILT_IN)) result[k] = v;
  for (const [k, v] of Object.entries(custom)) result[k] = { ...v, builtin: false };
  return result;
}

export function upsertIndicator(name: string, code: string, description: string): void {
  if (name in BUILT_IN) throw new Error(`"${name}" is a built-in indicator and cannot be overwritten. Choose a different name.`);
  custom[name] = { code, description };
  save();
}

export function deleteIndicator(name: string): void {
  if (name in BUILT_IN) throw new Error(`"${name}" is a built-in indicator and cannot be deleted.`);
  if (!(name in custom)) throw new Error(`Indicator "${name}" not found.`);
  delete custom[name];
  save();
}
