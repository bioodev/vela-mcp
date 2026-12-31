import { loadStore, writeJsonAtomic } from './utils/json-store.js';

export interface IndicatorEntry {
  code: string;
  description: string;
  builtin: boolean;
}

// Indicadores incluidos (solo lectura). El código Pine se escribió desde las fórmulas públicas.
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
    description: 'Squeeze Momentum — BB vs KC squeeze with linear regression momentum',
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

  // ── Galería: indicadores famosos escritos desde sus fórmulas públicas ──────
  supertrend: {
    description: 'Supertrend (10, 3) — línea verde/roja según la tendencia, relleno hacia el precio y flechas en cada cambio',
    builtin: true,
    code: `//@version=5
indicator("Supertrend", overlay=true)
atrPeriod = input.int(10, "Periodo ATR", minval=1)
factor = input.float(3.0, "Factor", minval=0.1)
[st, dir] = ta.supertrend(factor, atrPeriod)
// dir < 0: tendencia alcista (la línea va por debajo del precio)
mid = plot((open + close) / 2, "Precio medio", display=display.none)
upLine = plot(dir < 0 ? st : na, "Alcista", color=#22c55e, linewidth=2, style=plot.style_linebr)
dnLine = plot(dir < 0 ? na : st, "Bajista", color=#ef4444, linewidth=2, style=plot.style_linebr)
fill(mid, upLine, color=color.new(#22c55e, 86))
fill(mid, dnLine, color=color.new(#ef4444, 86))
plotshape(dir < 0 and dir[1] > 0, "Cambio alcista", shape.labelup, location.belowbar, #22c55e, text="Compra")
plotshape(dir > 0 and dir[1] < 0, "Cambio bajista", shape.labeldown, location.abovebar, #ef4444, text="Venta")`,
  },

  ichimoku: {
    description: 'Ichimoku Kinko Hyo (9, 26, 52) — Tenkan, Kijun, Chikou y nube verde/roja desplazada 26 barras',
    builtin: true,
    code: `//@version=5
indicator("Ichimoku Kinko Hyo", shorttitle="Ichimoku", overlay=true)
convLen = input.int(9, "Tenkan-sen", minval=1)
baseLen = input.int(26, "Kijun-sen", minval=1)
spanBLen = input.int(52, "Senkou Span B", minval=1)
disp = input.int(26, "Desplazamiento", minval=1)
// Punto medio del rango (máximo + mínimo) / 2 de cada periodo
tenkan = (ta.highest(high, convLen) + ta.lowest(low, convLen)) / 2
kijun = (ta.highest(high, baseLen) + ta.lowest(low, baseLen)) / 2
spanA = (tenkan + kijun) / 2
spanB = (ta.highest(high, spanBLen) + ta.lowest(low, spanBLen)) / 2
// Como en TradingView, el desplazamiento cuenta la barra actual: disp - 1
a = plot(spanA, "Senkou A", color=color.new(#22c55e, 30), offset=disp - 1)
b = plot(spanB, "Senkou B", color=color.new(#ef4444, 30), offset=disp - 1)
fill(a, b, color=spanA > spanB ? color.new(#22c55e, 78) : color.new(#ef4444, 78))
plot(tenkan, "Tenkan-sen", color=#38bdf8, linewidth=2)
plot(kijun, "Kijun-sen", color=#f472b6, linewidth=2)
plot(close, "Chikou Span", color=color.new(#a3e635, 20), offset=1 - disp)`,
  },

  macd_color: {
    description: 'MACD (12, 26, 9) con histograma de 4 colores (crece/decrece sobre/bajo cero) y cruces marcados',
    builtin: true,
    code: `//@version=5
indicator("MACD", overlay=false)
fastLen = input.int(12, "Rápida", minval=1)
slowLen = input.int(26, "Lenta", minval=1)
sigLen = input.int(9, "Señal", minval=1)
[macdLine, signalLine, hist] = ta.macd(close, fastLen, slowLen, sigLen)
// 4 colores: sobre cero creciendo/decreciendo, bajo cero cayendo/recuperando
histColor = hist >= 0 ? (hist > hist[1] ? #26a69a : #8fd3c9) : (hist < hist[1] ? #ef5350 : #f5a3a1)
plot(hist, "Histograma", color=histColor, style=plot.style_columns)
plot(macdLine, "MACD", color=#3b82f6, linewidth=2)
plot(signalLine, "Señal", color=#f59e0b, linewidth=2)
hline(0, "Cero", color=color.new(#787b86, 40), linestyle=hline.style_dotted)
// Se omiten los cruces del calentamiento de las medias
bull = ta.crossover(macdLine, signalLine) and bar_index > slowLen
bear = ta.crossunder(macdLine, signalLine) and bar_index > slowLen
plotshape(bull ? macdLine : na, "Cruce alcista", shape.circle, location.absolute, #26a69a, size=size.tiny)
plotshape(bear ? macdLine : na, "Cruce bajista", shape.circle, location.absolute, #ef5350, size=size.tiny)
plotshape(bull, "Compra", shape.triangleup, location.belowbar, #26a69a, size=size.tiny, force_overlay=true)
plotshape(bear, "Venta", shape.triangledown, location.abovebar, #ef5350, size=size.tiny, force_overlay=true)`,
  },

  rsi_zonas: {
    description: 'RSI (14) con banda 30–70 sombreada, zonas extremas resaltadas y línea coloreada por zona',
    builtin: true,
    code: `//@version=5
indicator("RSI", overlay=false)
len = input.int(14, "Longitud", minval=1)
src = input.source(close, "Fuente")
obLevel = input.int(70, "Sobrecompra")
osLevel = input.int(30, "Sobreventa")
r = ta.rsi(src, len)
rsiColor = r > obLevel ? #ef5350 : r < osLevel ? #26a69a : #b39ddb
top = hline(obLevel, "Sobrecompra", color=color.new(#ef5350, 30), linestyle=hline.style_dashed)
hline(50, "Media", color=color.new(#787b86, 50), linestyle=hline.style_dotted)
bot = hline(osLevel, "Sobreventa", color=color.new(#26a69a, 30), linestyle=hline.style_dashed)
fill(top, bot, color=color.new(#7e57c2, 85))
// Relleno entre la línea y el nivel cuando el RSI sale de la banda
obHi = plot(math.max(r, obLevel), display=display.none)
obLo = plot(obLevel, display=display.none)
fill(obHi, obLo, color=r > obLevel ? color.new(#ef5350, 55) : na)
osHi = plot(osLevel, display=display.none)
osLo = plot(math.min(r, osLevel), display=display.none)
fill(osHi, osLo, color=r < osLevel ? color.new(#26a69a, 55) : na)
plot(r, "RSI", color=rsiColor, linewidth=2)`,
  },

  squeeze_momentum: {
    description: 'Squeeze Momentum — Bollinger dentro de Keltner, histograma de momento de 4 colores y puntos de squeeze',
    builtin: true,
    code: `//@version=5
indicator("Squeeze Momentum", shorttitle="Squeeze", overlay=false)
length = input.int(20, "Longitud BB", minval=1)
mult = input.float(2.0, "Multiplicador BB")
lengthKC = input.int(20, "Longitud KC", minval=1)
multKC = input.float(1.5, "Multiplicador KC")
[basis, upperBB, lowerBB] = ta.bb(close, length, mult)
[kcMid, upperKC, lowerKC] = ta.kc(close, lengthKC, multKC)
// Squeeze: las bandas de Bollinger quedan dentro del canal de Keltner
sqzOn = lowerBB > lowerKC and upperBB < upperKC
sqzOff = lowerBB < lowerKC and upperBB > upperKC
center = math.avg(math.avg(ta.highest(high, lengthKC), ta.lowest(low, lengthKC)), ta.sma(close, lengthKC))
val = ta.linreg(close - center, lengthKC, 0)
barColor = val > 0 ? (val > nz(val[1]) ? #00e676 : #2e7d32) : (val < nz(val[1]) ? #ff1744 : #9c2a3a)
plot(val, "Momento", color=barColor, style=plot.style_columns)
plot(0, "Squeeze", color=sqzOn ? #fbbf24 : sqzOff ? #4b5563 : #3b82f6, style=plot.style_circles, linewidth=2)`,
  },

  vwap_bandas: {
    description: 'VWAP diario con bandas ±1σ y ±2σ (para datos intradía)',
    builtin: true,
    code: `//@version=5
indicator("VWAP con bandas", shorttitle="VWAP", overlay=true)
src = input.source(hlc3, "Fuente")
m1 = input.float(1.0, "Banda 1 (σ)")
m2 = input.float(2.0, "Banda 2 (σ)")
newDay = timeframe.change("D")
[vw, up1, lo1] = ta.vwap(src, newDay, m1)
[vw2, up2, lo2] = ta.vwap(src, newDay, m2)
// na en la primera vela de cada sesión: corta las líneas entre días
pU2 = plot(newDay ? na : up2, "+2σ", color=color.new(#ef5350, 40), style=plot.style_linebr)
pU1 = plot(newDay ? na : up1, "+1σ", color=color.new(#ef5350, 10), style=plot.style_linebr)
pV = plot(newDay ? na : vw, "VWAP", color=#fbbf24, linewidth=2, style=plot.style_linebr)
pL1 = plot(newDay ? na : lo1, "−1σ", color=color.new(#26a69a, 10), style=plot.style_linebr)
pL2 = plot(newDay ? na : lo2, "−2σ", color=color.new(#26a69a, 40), style=plot.style_linebr)
fill(pU2, pU1, color=color.new(#ef5350, 92))
fill(pU1, pL1, color=color.new(#fbbf24, 93))
fill(pL1, pL2, color=color.new(#26a69a, 92))`,
  },

  emas_cruces: {
    description: 'EMAs 9/21/50/200 con cruces dorados y de la muerte (EMA 50 sobre/bajo EMA 200) marcados',
    builtin: true,
    code: `//@version=5
indicator("EMAs 9/21/50/200", shorttitle="EMAs", overlay=true)
e9 = ta.ema(close, 9)
e21 = ta.ema(close, 21)
e50 = ta.ema(close, 50)
e200 = ta.ema(close, 200)
plot(e9, "EMA 9", color=#22d3ee, linewidth=1)
plot(e21, "EMA 21", color=#facc15, linewidth=1)
plot(e50, "EMA 50", color=#fb923c, linewidth=2)
plot(e200, "EMA 200", color=#c084fc, linewidth=3)
// Se ignoran las primeras barras mientras la EMA 200 se estabiliza
golden = ta.crossover(e50, e200) and bar_index > 50
death = ta.crossunder(e50, e200) and bar_index > 50
// Marcas en el punto del cruce (precio de la EMA 200)
plotshape(golden ? e200 : na, "Cruce dorado", shape.labelup, location.absolute, #facc15, size=size.normal, text="Cruce dorado")
plotshape(death ? e200 : na, "Cruce de la muerte", shape.labeldown, location.absolute, #ef4444, size=size.normal, text="Cruce de la muerte")`,
  },

  parabolic_sar: {
    description: 'Parabolic SAR (0.02, 0.02, 0.2) en puntos sobre/bajo las velas con marcas de giro',
    builtin: true,
    code: `//@version=5
indicator("Parabolic SAR", shorttitle="SAR", overlay=true)
start = input.float(0.02, "Inicio")
inc = input.float(0.02, "Incremento")
mx = input.float(0.2, "Máximo")
sar = ta.sar(start, inc, mx)
up = sar < close
plot(sar, "SAR", color=up ? #26a69a : #ef5350, style=plot.style_circles, linewidth=2)
plotshape(up and not up[1] and bar_index > 1, "Giro alcista", shape.triangleup, location.belowbar, #26a69a, size=size.tiny)
plotshape(not up and up[1] and bar_index > 1, "Giro bajista", shape.triangledown, location.abovebar, #ef5350, size=size.tiny)`,
  },
};

// Nombres válidos: evita claves peligrosas (__proto__, constructor…) y entradas absurdas.
export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const has = (o: object, k: string) => Object.hasOwn(o, k);

type Stored = Omit<IndicatorEntry, 'builtin'>;
// defaults: data/defaults/indicators.json (versionado). user: VELA_DATA_DIR/indicators.json (ignorado por git).
const store = loadStore<Stored>('indicators.json', 'INDICATORS_PATH');
const defaults: Record<string, Stored> = Object.assign(Object.create(null), store.defaults);
const custom: Record<string, Stored> = Object.assign(Object.create(null), store.user);

function save() {
  writeJsonAtomic(store.userPath, custom);
}

export function getIndicator(name: string): IndicatorEntry | undefined {
  if (has(BUILT_IN, name)) return BUILT_IN[name];
  if (has(custom, name)) return { ...custom[name], builtin: false };
  if (has(defaults, name)) return { ...defaults[name], builtin: false };
  return undefined;
}

export function listIndicators(): Record<string, IndicatorEntry> {
  const result: Record<string, IndicatorEntry> = {};
  for (const [k, v] of Object.entries(BUILT_IN)) result[k] = v;
  for (const [k, v] of Object.entries({ ...defaults, ...custom })) result[k] = { ...v, builtin: false };
  return result;
}

export function upsertIndicator(name: string, code: string, description: string): void {
  if (!NAME_RE.test(name) || RESERVED.has(name)) throw new Error('Invalid indicator name (1-64 chars: letters, digits, space, _ . -).');
  if (has(BUILT_IN, name)) throw new Error(`"${name}" is a built-in indicator and cannot be overwritten. Choose a different name.`);
  custom[name] = { code, description };
  save();
}

export function deleteIndicator(name: string): void {
  if (has(BUILT_IN, name)) throw new Error(`"${name}" is a built-in indicator and cannot be deleted.`);
  if (!has(custom, name)) {
    if (has(defaults, name)) throw new Error(`"${name}" is a default indicator shipped with the server and cannot be deleted (you can override it with upsert).`);
    throw new Error(`Indicator "${name}" not found.`);
  }
  delete custom[name];
  save();
}
