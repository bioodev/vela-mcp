// Librería `ta.*` nativa en TypeScript, en forma incremental (una llamada por barra).
// Cada sitio de llamada del script tiene su propio estado, igual que en Pine:
// la "serie" de una función es la secuencia de valores con que se la llamó.
// na se representa como NaN.

export const MAX_LENGTH = 5000;

const isNa = (x: number) => x !== x; // NaN

/** Historial de los valores que recibe un sitio de llamada. */
export class Hist {
  private v: number[] = [];
  push(x: number): void { this.v.push(x); }
  get size(): number { return this.v.length; }
  /** Valor `back` posiciones atrás (0 = el último). */
  at(back: number): number { const j = this.v.length - 1 - back; return j >= 0 ? this.v[j] : NaN; }
  /** Últimos `len` valores (más antiguo primero) o undefined si no hay suficientes. */
  window(len: number): number[] | undefined {
    return this.v.length < len ? undefined : this.v.slice(this.v.length - len);
  }
}

export function checkLength(len: number, fn: string, min = 1): number {
  if (isNa(len)) return NaN;
  const n = Math.round(len);
  if (n < min || n > MAX_LENGTH) throw new RangeError(`${fn}: la longitud debe estar entre ${min} y ${MAX_LENGTH} (recibido ${len})`);
  return n;
}

// ── Promedios ────────────────────────────────────────────────────────────────

export class Sma {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    if (isNa(len)) return NaN;
    const w = this.h.window(len);
    if (!w) return NaN;
    let s = 0;
    for (const v of w) s += v;
    return s / len; // NaN si hay na en la ventana
  }
}

export class Sum {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let s = 0;
    for (const v of w) s += v;
    return s;
  }
}

// Pine: sum := na(sum[1]) ? src : alpha * src + (1 - alpha) * nz(sum[1])
export class Ema {
  private prev = NaN;
  next(x: number, len: number): number {
    const a = 2 / (len + 1);
    const out = isNa(this.prev) ? x : a * x + (1 - a) * this.prev;
    this.prev = out;
    return out;
  }
}

// Pine: sum := na(sum[1]) ? ta.sma(src, length) : alpha * src + (1 - alpha) * nz(sum[1])
export class Rma {
  private prev = NaN;
  private sma = new Sma();
  next(x: number, len: number): number {
    const s = this.sma.next(x, len);
    const out = isNa(this.prev) ? s : (x + (len - 1) * this.prev) / len;
    this.prev = out;
    return out;
  }
}

export class Wma {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let s = 0, norm = 0;
    for (let j = 0; j < len; j++) { s += w[j] * (j + 1); norm += j + 1; }
    return s / norm;
  }
}

export class Vwma {
  private a = new Sma();
  private b = new Sma();
  next(x: number, vol: number, len: number): number {
    return this.a.next(x * vol, len) / this.b.next(vol, len);
  }
}

// ── Dispersión y rangos ──────────────────────────────────────────────────────

export class Stdev {
  private h = new Hist();
  constructor(private biased = true) {}
  next(x: number, len: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let s = 0;
    for (const v of w) s += v;
    const m = s / len;
    let q = 0;
    for (const v of w) q += (v - m) ** 2;
    return Math.sqrt(q / (this.biased ? len : len - 1));
  }
}

export class Extreme {
  private h = new Hist();
  constructor(private max: boolean) {}
  next(x: number, len: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let r = NaN;
    for (const v of w) if (!isNa(v) && (isNa(r) || (this.max ? v > r : v < r))) r = v;
    return r;
  }
}

/** Cambio respecto a `len` llamadas atrás. */
export class Change {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    return isNa(len) ? NaN : x - this.h.at(len);
  }
}

export class Roc {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    const p = isNa(len) ? NaN : this.h.at(len);
    return 100 * (x - p) / p;
  }
}

export class Linreg {
  private h = new Hist();
  next(x: number, len: number, offset: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let sx = 0, sy = 0, sxy = 0, sx2 = 0;
    for (let j = 0; j < len; j++) { sx += j; sy += w[j]; sxy += j * w[j]; sx2 += j * j; }
    const den = len * sx2 - sx * sx;
    if (den === 0) return w[len - 1];
    const slope = (len * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / len;
    return intercept + slope * (len - 1 - offset);
  }
}

export class Cci {
  private h = new Hist();
  next(x: number, len: number): number {
    this.h.push(x);
    const w = isNa(len) ? undefined : this.h.window(len);
    if (!w) return NaN;
    let s = 0;
    for (const v of w) s += v;
    const m = s / len;
    let dev = 0;
    for (const v of w) dev += Math.abs(v - m);
    dev /= len;
    return dev === 0 ? 0 : (x - m) / (0.015 * dev);
  }
}

// ── Osciladores ──────────────────────────────────────────────────────────────

// Pine: u = max(x - x[1], 0); d = max(x[1] - x, 0); rs = rma(u)/rma(d); 100 - 100/(1+rs)
export class Rsi {
  private prev = NaN;
  private up = new Rma();
  private dn = new Rma();
  next(x: number, len: number): number {
    const d = x - this.prev;
    this.prev = x;
    const u = this.up.next(isNa(d) ? NaN : Math.max(d, 0), len);
    const v = this.dn.next(isNa(d) ? NaN : Math.max(-d, 0), len);
    if (isNa(u) || isNa(v)) return NaN;
    if (v === 0) return 100;
    if (u === 0) return 0;
    return 100 - 100 / (1 + u / v);
  }
}

export class Macd {
  private f = new Ema();
  private s = new Ema();
  private sig = new Ema();
  next(x: number, fast: number, slow: number, signal: number): [number, number, number] {
    const m = this.f.next(x, fast) - this.s.next(x, slow);
    const sg = this.sig.next(m, signal);
    return [m, sg, m - sg];
  }
}

export class Stoch {
  private hi = new Extreme(true);
  private lo = new Extreme(false);
  next(src: number, high: number, low: number, len: number): number {
    const h = this.hi.next(high, len), l = this.lo.next(low, len);
    return 100 * (src - l) / (h - l);
  }
}

// ── Bandas ───────────────────────────────────────────────────────────────────

export class Bb {
  private m = new Sma();
  private sd = new Stdev();
  next(x: number, len: number, mult: number): [number, number, number] {
    const basis = this.m.next(x, len);
    const dev = mult * this.sd.next(x, len);
    return [basis, basis + dev, basis - dev];
  }
}

export class Kc {
  private m = new Ema();
  private r = new Ema();
  next(x: number, len: number, mult: number, rangeValue: number): [number, number, number] {
    const basis = this.m.next(x, len);
    const range = this.r.next(rangeValue, len);
    return [basis, basis + range * mult, basis - range * mult];
  }
}

// ── Velas: True Range, ATR, Supertrend, SAR, DMI, VWAP ──────────────────────

export interface Bar { open: number; high: number; low: number; close: number; volume: number; time: number }

/** True Range. Con `handleNa`, en la primera barra devuelve high - low. */
export function trueRange(bars: Bar[], i: number, handleNa = true): number {
  const b = bars[i];
  if (i === 0) return handleNa ? b.high - b.low : NaN;
  const pc = bars[i - 1].close;
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
}

export class Atr {
  private r = new Rma();
  next(bars: Bar[], i: number, len: number): number {
    return this.r.next(trueRange(bars, i), len);
  }
}

// Supertrend según la referencia de Pine v5: dirección -1 = alcista (banda inferior), 1 = bajista.
export class Supertrend {
  private atr = new Atr();
  private prevAtr = NaN;
  private prevUpper = NaN;
  private prevLower = NaN;
  private prevSt = NaN;
  next(bars: Bar[], i: number, factor: number, atrLen: number): [number, number] {
    const b = bars[i];
    const atr = this.atr.next(bars, i, atrLen);
    const src = (b.high + b.low) / 2;
    let upper = src + factor * atr;
    let lower = src - factor * atr;
    const pl = isNa(this.prevLower) ? 0 : this.prevLower;
    const pu = isNa(this.prevUpper) ? 0 : this.prevUpper;
    const prevClose = i > 0 ? bars[i - 1].close : NaN;
    lower = lower > pl || prevClose < pl ? lower : pl;
    upper = upper < pu || prevClose > pu ? upper : pu;
    let dir: number;
    if (isNa(this.prevAtr)) dir = 1;
    else if (this.prevSt === pu) dir = b.close > upper ? -1 : 1;
    else dir = b.close < lower ? 1 : -1;
    const st = dir === -1 ? lower : upper;
    this.prevAtr = atr; this.prevUpper = upper; this.prevLower = lower; this.prevSt = st;
    return [isNa(atr) ? NaN : st, dir];
  }
}

// Parabolic SAR, traducción del algoritmo de referencia de Pine v5.
export class Sar {
  private result = NaN;
  private maxMin = NaN;
  private acc = NaN;
  private isBelow = false;
  next(bars: Bar[], i: number, start: number, inc: number, max: number): number {
    if (i === 0) return NaN;
    const b = bars[i];
    let first = false;
    if (i === 1) {
      const p = bars[0];
      if (b.close > p.close) { this.isBelow = true; this.maxMin = b.high; this.result = p.low; }
      else { this.isBelow = false; this.maxMin = b.low; this.result = p.high; }
      first = true;
      this.acc = start;
    }
    this.result = this.result + this.acc * (this.maxMin - this.result);
    if (this.isBelow) {
      if (this.result > b.low) {
        first = true; this.isBelow = false;
        this.result = Math.max(b.high, this.maxMin);
        this.maxMin = b.low; this.acc = start;
      }
    } else if (this.result < b.high) {
      first = true; this.isBelow = true;
      this.result = Math.min(b.low, this.maxMin);
      this.maxMin = b.high; this.acc = start;
    }
    if (!first) {
      if (this.isBelow) {
        if (b.high > this.maxMin) { this.maxMin = b.high; this.acc = Math.min(this.acc + inc, max); }
      } else if (b.low < this.maxMin) { this.maxMin = b.low; this.acc = Math.min(this.acc + inc, max); }
    }
    if (this.isBelow) {
      this.result = Math.min(this.result, bars[i - 1].low);
      if (i > 1) this.result = Math.min(this.result, bars[i - 2].low);
    } else {
      this.result = Math.max(this.result, bars[i - 1].high);
      if (i > 1) this.result = Math.max(this.result, bars[i - 2].high);
    }
    return this.result;
  }
}

// DMI/ADX según la referencia de Pine v5 → [+DI, -DI, ADX]
export class Dmi {
  private tr = new Rma();
  private p = new Rma();
  private m = new Rma();
  private adx = new Rma();
  private lastPlus = NaN;
  private lastMinus = NaN;
  next(bars: Bar[], i: number, diLen: number, adxLen: number): [number, number, number] {
    const b = bars[i];
    const up = i > 0 ? b.high - bars[i - 1].high : NaN;
    const down = i > 0 ? bars[i - 1].low - b.low : NaN;
    const plusDM = isNa(up) ? NaN : up > down && up > 0 ? up : 0;
    const minusDM = isNa(down) ? NaN : down > up && down > 0 ? down : 0;
    const trur = this.tr.next(trueRange(bars, i), diLen);
    let plus = 100 * this.p.next(plusDM, diLen) / trur;
    let minus = 100 * this.m.next(minusDM, diLen) / trur;
    // fixnan: arrastra el último valor válido
    if (isNa(plus)) plus = this.lastPlus; else this.lastPlus = plus;
    if (isNa(minus)) minus = this.lastMinus; else this.lastMinus = minus;
    const sum = plus + minus;
    const adx = 100 * this.adx.next(Math.abs(plus - minus) / (sum === 0 ? 1 : sum), adxLen);
    return [plus, minus, adx];
  }
}

/** VWAP con reinicio cuando `reset` es true. Devuelve [vwap, desviación típica ponderada]. */
export class Vwap {
  private sv = 0;
  private spv = 0;
  private sp2v = 0;
  private started = false;
  next(src: number, vol: number, reset: boolean): [number, number] {
    if (reset || !this.started) { this.sv = 0; this.spv = 0; this.sp2v = 0; this.started = true; }
    if (!isNa(src) && !isNa(vol)) { this.sv += vol; this.spv += src * vol; this.sp2v += src * src * vol; }
    const v = this.spv / this.sv;
    const variance = this.sp2v / this.sv - v * v;
    return [v, Math.sqrt(Math.max(variance, 0))];
  }
}

// ── Eventos ──────────────────────────────────────────────────────────────────

export class Cross {
  private pa = NaN;
  private pb = NaN;
  /** mode: 1 = crossover, -1 = crossunder, 0 = cualquiera */
  next(a: number, b: number, mode: 1 | -1 | 0): boolean {
    const { pa, pb } = this;
    this.pa = a; this.pb = b;
    if (isNa(a) || isNa(b) || isNa(pa) || isNa(pb)) return false;
    const over = a > b && pa <= pb;
    const under = a < b && pa >= pb;
    return mode === 1 ? over : mode === -1 ? under : over || under;
  }
}

export class ValueWhen {
  private vals: number[] = [];
  next(cond: boolean, src: number, occurrence: number): number {
    if (cond) { this.vals.push(src); if (this.vals.length > MAX_LENGTH + 1) this.vals.shift(); }
    const j = this.vals.length - 1 - occurrence;
    return j >= 0 ? this.vals[j] : NaN;
  }
}

export class BarsSince {
  private count = NaN;
  next(cond: boolean): number {
    if (cond) this.count = 0;
    else if (!isNa(this.count)) this.count++;
    return this.count;
  }
}

export class Cum {
  private s = 0;
  next(x: number): number { if (!isNa(x)) this.s += x; return this.s; }
}
