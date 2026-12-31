// Datos sintéticos deterministas para la galería: una semilla y una lista de "regímenes"
// (tendencia, rango, compresión, ruptura…) producen siempre las mismas velas.

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r) {
  const u = Math.max(r(), 1e-12), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const round = (x) => Math.round(x * 100) / 100;

/**
 * Velas diarias por regímenes. Cada régimen: { bars, drift, vol, revert?, wick? } con drift y vol
 * como rendimiento logarítmico por barra; la volatilidad se suaviza entre regímenes y
 * `revert` (0–1) atrae el precio hacia el nivel de inicio del régimen (rangos laterales);
 * `wick` multiplica las mechas.
 */
export function daily({ seed, price = 100, start = 1704067200, step = 86400, regimes }) {
  const r = rng(seed);
  const out = [];
  let close = price, vol = regimes[0].vol;
  let t = start;
  for (const reg of regimes) {
    const anchor = close;
    for (let k = 0; k < reg.bars; k++) {
      vol += (reg.vol - vol) * 0.15;
      const ret = reg.drift + vol * gauss(r) - (reg.revert ?? 0) * Math.log(close / anchor);
      const open = close * Math.exp(vol * 0.25 * gauss(r));
      const c = open * Math.exp(ret);
      const wick = () => Math.abs(gauss(r)) * vol * 0.55 * (reg.wick ?? 1);
      const high = Math.max(open, c) * (1 + wick());
      const low = Math.min(open, c) * (1 - wick());
      const volume = Math.round(8e5 * (0.6 + r() * 0.5) * (1 + 18 * Math.abs(ret)) * (vol / 0.015));
      out.push({ time: t, open: round(open), high: round(high), low: round(low), close: round(c), volume });
      close = c;
      t += step;
    }
  }
  return out;
}

/** Velas intradía de 5 min en sesiones de 6,5 h (78 velas), con volumen en forma de U y huecos de apertura. */
export function intraday({ seed, price = 420, sessions = 3, start = 1717421400, sessionDrifts }) {
  const r = rng(seed);
  const out = [];
  let close = price;
  for (let d = 0; d < sessions; d++) {
    const dayStart = start + d * 86400;
    let c = close * Math.exp(0.004 * gauss(r));
    const drift = sessionDrifts?.[d] ?? 0;
    for (let k = 0; k < 78; k++) {
      const x = k / 77;
      const u = 1 + 2.2 * (Math.pow(1 - x, 6) + Math.pow(x, 8)); // más actividad en apertura y cierre
      const vol = 0.0011 * u;
      const open = c;
      c = open * Math.exp(drift / 78 + vol * gauss(r) + 0.0004 * Math.sin(k / 9 + d));
      const high = Math.max(open, c) * (1 + Math.abs(gauss(r)) * vol * 0.5);
      const low = Math.min(open, c) * (1 - Math.abs(gauss(r)) * vol * 0.5);
      out.push({ time: dayStart + k * 300, open: round(open), high: round(high), low: round(low), close: round(c), volume: Math.round(12000 * u * (0.6 + r() * 0.8)) });
    }
    close = c;
  }
  return out;
}

// ── Ayudas para las capturas de dibujos y operaciones ─────────────────────────

/** EMA como `ta.ema` de Pine: semilla con la SMA de las primeras `n` barras. */
export function ema(values, n) {
  const a = 2 / (n + 1), out = [];
  let prev = NaN;
  values.forEach((v, i) => {
    if (i < n - 1) { out.push(NaN); return; }
    prev = Number.isNaN(prev) ? values.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n : a * v + (1 - a) * prev;
    out.push(prev);
  });
  return out;
}

/**
 * Simula una operación desde el cierre de la vela `i`: sale en la primera vela que toca el SL o el TP
 * (el SL gana si ambos caen en la misma vela), en `exitAt(j)` si devuelve true, o sigue abierta.
 */
export function simulate(ohlcv, { side, i, stopLoss, takeProfit, qty, label, exitAt, maxBars = 500 }) {
  const long = side === 'long';
  const entry = { time: ohlcv[i].time, price: ohlcv[i].close };
  for (let j = i + 1; j < Math.min(ohlcv.length, i + 1 + maxBars); j++) {
    const k = ohlcv[j];
    const hitSl = stopLoss != null && (long ? k.low <= stopLoss : k.high >= stopLoss);
    const hitTp = takeProfit != null && (long ? k.high >= takeProfit : k.low <= takeProfit);
    let price = null;
    if (hitSl) price = stopLoss;
    else if (hitTp) price = takeProfit;
    else if (exitAt?.(j)) price = k.close;
    if (price != null) return { side, entry, exit: { time: k.time, price: round(price) }, stopLoss, takeProfit, qty, label };
  }
  return { side, entry, stopLoss, takeProfit, qty, label };
}

export const lowest = (ohlcv, from, to) => Math.min(...ohlcv.slice(from, to + 1).map(k => k.low));
export const highest = (ohlcv, from, to) => Math.max(...ohlcv.slice(from, to + 1).map(k => k.high));
export const argMin = (ohlcv, from, to) => { let b = from; for (let i = from; i <= to; i++) if (ohlcv[i].low < ohlcv[b].low) b = i; return b; };
export const argMax = (ohlcv, from, to) => { let b = from; for (let i = from; i <= to; i++) if (ohlcv[i].high > ohlcv[b].high) b = i; return b; };

/** ATR como `ta.atr` de Pine (RMA del True Range). */
export function atr(ohlcv, n) {
  const tr = ohlcv.map((k, i) => (i ? Math.max(k.high - k.low, Math.abs(k.high - ohlcv[i - 1].close), Math.abs(k.low - ohlcv[i - 1].close)) : k.high - k.low));
  const out = [];
  let prev = NaN;
  tr.forEach((v, i) => {
    if (i < n - 1) { out.push(NaN); return; }
    prev = Number.isNaN(prev) ? tr.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n : (prev * (n - 1) + v) / n;
    out.push(prev);
  });
  return out;
}
