// Intérprete de un subconjunto de Pine Script v5, barra por barra.
//
// El AST de `expr.ts` se traduce a clausuras TypeScript (no se genera código fuente:
// nada de eval, new Function ni vm). Cada variable es una serie con historial completo,
// cada llamada a `ta.*` tiene estado propio por sitio de llamada (como en Pine) y solo
// existen los identificadores y funciones de la lista blanca de este archivo.

import { createHash } from 'node:crypto';
import type { CandlestickData } from '../types.js';
import { parseProgram, PineSyntaxError, type Node, type Program, type Stmt } from './expr.js';
import * as T from './ta.js';
import { PINE_COLORS, gradient, normalizeColor, rgb, withTransp } from './colors.js';

export { PineSyntaxError };
export class PineRuntimeError extends Error {}

export const RUN_LIMITS = {
  maxOps: 300_000_000,   // evaluaciones de nodos + trabajo de ventanas (barras × coste)
  timeoutMs: 8_000,
  maxNodes: 20_000,      // nodos del AST en total
  maxOutputs: 64,        // por tipo de salida (plot, plotshape, fill, hline…)
  maxString: 1_000,
};

// ── Valores ─────────────────────────────────────────────────────────────────
// na = NaN. Colores = cadenas normalizadas (#rrggbb o rgba()). Tuplas = arrays.
export type Ref = { ref: 'plot' | 'hline'; id: number };
export type Val = number | boolean | string | Ref | Val[];
type Ev = () => Val;
type Ex = () => void;

const num = (v: Val): number => typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : NaN;
const truthy = (v: Val): boolean => v === true || (typeof v === 'number' && v !== 0 && v === v);
const isRef = (v: Val): v is Ref => typeof v === 'object' && v !== null && !Array.isArray(v) && 'ref' in v;
const colorOf = (v: Val): string | undefined => (typeof v === 'string' ? normalizeColor(v) : undefined);
const isNaVal = (v: Val) => v === undefined || (typeof v === 'number' && v !== v);

// ── Salidas ─────────────────────────────────────────────────────────────────
export type PlotStyle = 'line' | 'stepline' | 'histogram' | 'columns' | 'circles' | 'cross' | 'area';
export type LineStyle = 'solid' | 'dashed' | 'dotted';

export interface PlotOut {
  id: number; title: string; values: number[]; colors: (string | undefined)[];
  style: PlotStyle; linewidth: number; linestyle: LineStyle; offset: number; display: boolean; forceOverlay: boolean;
  histbase: number;
}
export interface ShapeOut {
  title: string; hits: boolean[]; values: number[]; colors: (string | undefined)[];
  style: string; location: string; text: string; textcolor?: string; size: string; offset: number; forceOverlay: boolean;
}
export interface HlineOut { id: number; title: string; price: number; color?: string; linestyle: LineStyle; linewidth: number; display: boolean }
export interface FillOut { a: Ref; b: Ref; colors: (string | undefined)[]; title: string }
export interface BgOut { colors: (string | undefined)[]; offset: number; forceOverlay: boolean }
export interface BarColorOut { colors: (string | undefined)[]; offset: number }
export interface InputInfo {
  name?: string; title?: string; type: 'int' | 'float' | 'bool' | 'string' | 'source' | 'color';
  defaultValue: number | boolean | string; value: number | boolean | string;
}
export interface Signal { i: number; type: 'BUY' | 'SELL'; indicator: string; reason: string; strength: number }

export interface PineResult {
  title: string; shortTitle?: string; overlay: boolean;
  plots: PlotOut[]; shapes: ShapeOut[]; hlines: HlineOut[]; fills: FillOut[];
  bgcolors: BgOut[]; barcolors: BarColorOut[];
  inputs: InputInfo[]; warnings: string[]; signals: Signal[]; dependencies: string[];
}

export type InputOverrides = Record<string, number | boolean | string>;

// ── Constantes e identificadores de la lista blanca ────────────────────────
const CONSTANTS: Record<string, Val> = Object.assign(Object.create(null), {
  'math.pi': Math.PI, 'math.e': Math.E, 'math.phi': 1.618033988749895,
  'plot.style_line': 'line', 'plot.style_linebr': 'line', 'plot.style_stepline': 'stepline',
  'plot.style_stepline_diamond': 'stepline', 'plot.style_histogram': 'histogram', 'plot.style_columns': 'columns',
  'plot.style_circles': 'circles', 'plot.style_cross': 'cross', 'plot.style_area': 'area', 'plot.style_areabr': 'area',
  'hline.style_solid': 'solid', 'hline.style_dashed': 'dashed', 'hline.style_dotted': 'dotted',
  'line.style_solid': 'solid', 'line.style_dashed': 'dashed', 'line.style_dotted': 'dotted',
  'display.all': 'all', 'display.none': 'none', 'display.pane': 'all', 'display.data_window': 'none',
  'display.status_line': 'none', 'display.price_scale': 'all',
  'format.price': 'price', 'format.percent': 'percent', 'format.volume': 'volume', 'format.inherit': 'inherit',
  'scale.right': 'right', 'scale.left': 'left', 'scale.none': 'none',
  'size.auto': 'auto', 'size.tiny': 'tiny', 'size.small': 'small', 'size.normal': 'normal', 'size.large': 'large', 'size.huge': 'huge',
  'location.abovebar': 'abovebar', 'location.belowbar': 'belowbar', 'location.top': 'top', 'location.bottom': 'bottom', 'location.absolute': 'absolute',
});
for (const s of ['xcross', 'cross', 'triangleup', 'triangledown', 'flag', 'circle', 'arrowup', 'arrowdown', 'labelup', 'labeldown', 'square', 'diamond']) CONSTANTS[`shape.${s}`] = s;
for (const [k, v] of Object.entries(PINE_COLORS)) CONSTANTS[`color.${k}`] = v;

type SeriesGetter = (bars: T.Bar[], j: number) => number;
const SERIES: Record<string, SeriesGetter> = Object.assign(Object.create(null), {
  open: (b: T.Bar[], j: number) => b[j].open,
  high: (b: T.Bar[], j: number) => b[j].high,
  low: (b: T.Bar[], j: number) => b[j].low,
  close: (b: T.Bar[], j: number) => b[j].close,
  volume: (b: T.Bar[], j: number) => b[j].volume,
  hl2: (b: T.Bar[], j: number) => (b[j].high + b[j].low) / 2,
  hlc3: (b: T.Bar[], j: number) => (b[j].high + b[j].low + b[j].close) / 3,
  ohlc4: (b: T.Bar[], j: number) => (b[j].open + b[j].high + b[j].low + b[j].close) / 4,
  hlcc4: (b: T.Bar[], j: number) => (b[j].high + b[j].low + 2 * b[j].close) / 4,
  bar_index: (_b: T.Bar[], j: number) => j,
  time: (b: T.Bar[], j: number) => b[j].time * 1000,
});
const SOURCE_NAMES = ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4'];

// ── Compilador a clausuras ──────────────────────────────────────────────────
interface Slot { name: string; isVar: boolean; hist: Val[] }
interface Scope { vars: Map<string, Slot>; parent?: Scope }
type Args = (Ev | undefined)[];
interface Fn {
  p: string[];                         // nombres de parámetros (orden posicional)
  min?: number;                        // obligatorios
  tuple?: number | ((a: Args) => number);
  top?: boolean;                       // solo en el ámbito global (salidas, indicator, input)
  c: (a: Args, cx: Compiler, call: CallInfo) => Ev;
}
interface CallInfo { line: number; node: Extract<Node, { k: 'call' }>; declName?: string }

class Rt { i = 0; ops = 0; deadline = 0 }

export class Compiler {
  readonly rt = new Rt();
  readonly slots: Slot[] = [];
  readonly varSlots: Slot[] = [];
  private scope: Scope = { vars: new Map() };
  private depth = 0;
  nodeCount = 0;
  line = 0;
  readonly warnings: string[] = [];
  readonly deps = new Set<string>();

  // metadatos y salidas
  title = '';
  shortTitle?: string;
  overlay = false;
  hasIndicator = false;
  readonly plots: PlotOut[] = [];
  readonly shapes: ShapeOut[] = [];
  readonly hlines: HlineOut[] = [];
  readonly fills: FillOut[] = [];
  readonly bgcolors: BgOut[] = [];
  readonly barcolors: BarColorOut[] = [];
  readonly inputs: InputInfo[] = [];
  readonly usedOverrides = new Set<string>();
  legacyRsi?: Slot;
  legacyMacd?: [Slot, Slot];

  constructor(readonly bars: T.Bar[], readonly overrides: InputOverrides = {}) {}

  err(msg: string): never { throw new PineSyntaxError(`Línea ${this.line}: ${msg}`); }

  // Lectura perezosa de parámetros "estáticos" (título, estilo…): se evalúan en la primera barra.
  once<R>(f: () => R): () => R {
    let done = false, v!: R;
    return () => { if (!done) { v = f(); done = true; } return v; };
  }

  // ── sentencias ──
  block(stmts: Stmt[]): Ex[] {
    return stmts.map(s => this.stmt(s));
  }

  private lookup(name: string): Slot | undefined {
    for (let s: Scope | undefined = this.scope; s; s = s.parent) {
      const v = s.vars.get(name);
      if (v) return v;
    }
    return undefined;
  }

  private declare(name: string, isVar: boolean): Slot {
    if (SERIES[name] || name in CONSTANTS || name === 'na' || name === 'true' || name === 'false') this.err(`no se puede redefinir el identificador integrado "${name}"`);
    if (this.scope.vars.has(name) && name !== '_') this.err(`la variable "${name}" ya está declarada (usa := para reasignar)`);
    const slot: Slot = { name, isVar, hist: [] };
    this.scope.vars.set(name, slot);
    this.slots.push(slot);
    if (isVar) this.varSlots.push(slot);
    return slot;
  }

  stmt(s: Stmt): Ex {
    this.line = s.line;
    const line = s.line;
    const rt = this.rt;
    const wrap = (f: Ex): Ex => () => {
      try { f(); } catch (e) {
        if (e instanceof PineRuntimeError || e instanceof PineSyntaxError) throw e;
        throw new PineRuntimeError(`Línea ${line}: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    switch (s.kind) {
      case 'decl': {
        const ev = this.expr(s.expr, s.name);
        if (s.expr.k === 'call' && s.expr.name === 'ta.rsi' && this.depth === 0 && !this.legacyRsi) {
          const slot = this.declare(s.name, s.isVar); this.legacyRsi = slot;
          return wrap(this.declExec(slot, ev, s.isVar));
        }
        const slot = this.declare(s.name, s.isVar);
        return wrap(this.declExec(slot, ev, s.isVar));
      }
      case 'assign': {
        const slot = this.lookup(s.name);
        if (!slot) this.err(`la variable "${s.name}" no está declarada (usa = para declararla)`);
        const ev = this.expr(s.expr);
        const h = slot.hist;
        return wrap(() => { h[rt.i] = ev(); });
      }
      case 'tuple': {
        if (s.expr.k !== 'call') this.err('una tupla solo puede asignarse desde una función que devuelva varios valores');
        const ev = this.expr(s.expr);
        const spec = FUNCS[s.expr.name];
        const arity = typeof spec?.tuple === 'function' ? spec.tuple(this.lastArgs) : spec?.tuple;
        if (!arity) this.err(`${s.expr.name}() no devuelve una tupla`);
        if (arity !== s.names.length) this.err(`${s.expr.name}() devuelve ${arity} valores y la tupla tiene ${s.names.length}`);
        const slots = s.names.map(n => this.declare(n, false));
        if (s.expr.name === 'ta.macd' && this.depth === 0 && !this.legacyMacd) this.legacyMacd = [slots[0], slots[1]];
        return wrap(() => {
          const v = ev() as Val[];
          for (let k = 0; k < slots.length; k++) slots[k].hist[rt.i] = v[k];
        });
      }
      case 'if': {
        const cond = this.expr(s.cond);
        this.depth++;
        this.scope = { vars: new Map(), parent: this.scope };
        const then = this.block(s.then);
        this.scope = this.scope.parent!;
        this.scope = { vars: new Map(), parent: this.scope };
        const els = this.block(s.else);
        this.scope = this.scope.parent!;
        this.depth--;
        return wrap(() => {
          const list = truthy(cond()) ? then : els;
          for (let k = 0; k < list.length; k++) list[k]();
        });
      }
      case 'expr': {
        const ev = this.expr(s.expr);
        return wrap(() => { ev(); });
      }
    }
  }

  private declExec(slot: Slot, ev: Ev, isVar: boolean): Ex {
    const h = slot.hist, rt = this.rt;
    if (!isVar) return () => { h[rt.i] = ev(); };
    let init = false;
    return () => { if (!init) { h[rt.i] = ev(); init = true; } };
  }

  // ── expresiones ──
  private lastArgs: Args = [];

  expr(n: Node, declName?: string): Ev {
    if (++this.nodeCount > RUN_LIMITS.maxNodes) this.err(`el script es demasiado grande (máx. ${RUN_LIMITS.maxNodes} nodos)`);
    const rt = this.rt, bars = this.bars;
    switch (n.k) {
      case 'num': { const v = n.v; return () => v; }
      case 'str': { const v = n.v; return () => v; }
      case 'bool': { const v = n.v; return () => v; }
      case 'color': { const v = normalizeColor(n.v)!; return () => v; }
      case 'id': {
        const slot = this.lookup(n.name);
        if (slot) { const h = slot.hist; return () => { const v = h[rt.i]; return v === undefined ? NaN : v; }; }
        if (n.name === 'na') return () => NaN;
        const g = SERIES[n.name];
        if (g) return () => g(bars, rt.i);
        if (n.name === 'last_bar_index') { const v = bars.length - 1; return () => v; }
        if (n.name in CONSTANTS) { const v = CONSTANTS[n.name]; return () => v; }
        const builtinVar = BUILTIN_VARS[n.name];
        if (builtinVar) { this.deps.add(n.name); return builtinVar(this); }
        if (FUNCS[n.name]) this.err(`"${n.name}" es una función: llámala con paréntesis`);
        return this.err(`identificador desconocido "${n.name}"`);
      }
      case 'un': {
        const a = this.expr(n.a);
        return n.op === '-' ? () => -num(a()) : () => !truthy(a());
      }
      case 'bin': return this.binary(n.op, this.expr(n.a), this.expr(n.b));
      case 'tern': {
        const c = this.expr(n.c), a = this.expr(n.a), b = this.expr(n.b);
        return () => (truthy(c()) ? a() : b());
      }
      case 'idx': {
        const off = this.expr(n.i);
        const offset = (): number => {
          const k = num(off());
          if (k !== k) return NaN;
          if (k < 0 || !Number.isInteger(k) || k > T.MAX_LENGTH) throw new RangeError(`índice de historial inválido [${k}] (entero entre 0 y ${T.MAX_LENGTH})`);
          return k;
        };
        if (n.a.k === 'id') {
          const slot = this.lookup(n.a.name);
          if (slot) {
            const h = slot.hist;
            return () => { const j = rt.i - offset(); if (!(j >= 0)) return NaN; const v = h[j]; return v === undefined ? NaN : v; };
          }
          const g = SERIES[n.a.name];
          if (g) return () => { const j = rt.i - offset(); return j >= 0 ? g(bars, j) : NaN; };
        }
        // Historial de una expresión arbitraria: búfer propio de este nodo.
        const base = this.expr(n.a);
        const buf: Val[] = [];
        return () => {
          buf[rt.i] = base();
          const j = rt.i - offset();
          if (!(j >= 0)) return NaN;
          const v = buf[j];
          return v === undefined ? NaN : v;
        };
      }
      case 'call': return this.call(n, declName);
    }
  }

  private binary(op: string, a: Ev, b: Ev): Ev {
    switch (op) {
      case '+': return () => {
        const x = a(), y = b();
        if (typeof x === 'string' && typeof y === 'string') {
          if (x.length + y.length > RUN_LIMITS.maxString) throw new RangeError('cadena demasiado larga');
          return x + y;
        }
        return num(x) + num(y);
      };
      case '-': return () => num(a()) - num(b());
      case '*': return () => num(a()) * num(b());
      case '/': return () => num(a()) / num(b());
      case '%': return () => num(a()) % num(b());
      case '<': return () => num(a()) < num(b());
      case '>': return () => num(a()) > num(b());
      case '<=': return () => num(a()) <= num(b());
      case '>=': return () => num(a()) >= num(b());
      case '==': return () => { const x = a(), y = b(); return typeof x === 'string' || typeof y === 'string' ? x === y : num(x) === num(y); };
      case '!=': return () => { const x = a(), y = b(); return typeof x === 'string' || typeof y === 'string' ? x !== y : !(num(x) === num(y)); };
      // Evaluación completa de ambos lados (Pine v5): el estado de las ta.* se actualiza siempre.
      case 'and': return () => { const x = truthy(a()); const y = truthy(b()); return x && y; };
      case 'or': return () => { const x = truthy(a()); const y = truthy(b()); return x || y; };
    }
    return this.err(`operador no soportado "${op}"`);
  }

  private call(n: Extract<Node, { k: 'call' }>, declName?: string): Ev {
    const spec = FUNCS[n.name];
    if (!spec) this.err(`función no soportada "${n.name}()"`);
    if (spec.top && this.depth > 0) this.err(`${n.name}() solo puede usarse en el ámbito global, no dentro de un bloque`);
    if (n.args.length > spec.p.length) this.err(`${n.name}() admite como mucho ${spec.p.length} argumentos`);
    const args: Args = new Array(spec.p.length).fill(undefined);
    n.args.forEach((a, k) => { args[k] = this.expr(a); });
    for (const [k, v] of Object.entries(n.named)) {
      const idx = spec.p.indexOf(k);
      if (idx < 0) this.err(`${n.name}(): argumento desconocido "${k}"`);
      if (args[idx]) this.err(`${n.name}(): argumento "${k}" repetido`);
      args[idx] = this.expr(v);
    }
    const min = spec.min ?? 0;
    for (let k = 0; k < min; k++) if (!args[k]) this.err(`${n.name}(): falta el argumento "${spec.p[k]}"`);
    if (n.name.startsWith('ta.') || n.name.startsWith('math.')) this.deps.add(n.name);
    this.lastArgs = args;
    return spec.c(args, this, { line: this.line, node: n, declName });
  }

  // ── ejecución ──
  run(execs: Ex[]): void {
    const rt = this.rt, n = this.bars.length;
    rt.deadline = Date.now() + RUN_LIMITS.timeoutMs;
    const perBar = this.nodeCount + execs.length;
    for (let i = 0; i < n; i++) {
      rt.i = i;
      if (i > 0) for (const s of this.varSlots) s.hist[i] = s.hist[i - 1];
      for (let k = 0; k < execs.length; k++) execs[k]();
      rt.ops += perBar;
      if (rt.ops > RUN_LIMITS.maxOps) throw new PineRuntimeError(`El script supera el presupuesto de ejecución (${RUN_LIMITS.maxOps.toLocaleString('es')} operaciones). Reduce barras, longitudes o sentencias.`);
      if ((i & 255) === 0 && Date.now() > rt.deadline) throw new PineRuntimeError(`El script tardó más de ${RUN_LIMITS.timeoutMs / 1000} s`);
    }
  }
}

// ── Utilidades para definir funciones ───────────────────────────────────────
const N = (e: Ev | undefined, d = NaN): (() => number) => (e ? () => num(e()) : () => d);
const B = (e: Ev | undefined, d = false): (() => boolean) => (e ? () => truthy(e()) : () => d);
const S = (e: Ev | undefined, d = ''): (() => string) => (e ? () => { const v = e(); return typeof v === 'string' ? v : typeof v === 'number' && v !== v ? d : String(v); } : () => d);

function lenOf(e: Ev | undefined, fn: string, cx: Compiler, d?: number): () => number {
  const g = N(e, d ?? NaN);
  const rt = cx.rt;
  return () => { const l = T.checkLength(g(), fn); if (l === l) rt.ops += l; return l; };
}

// Funciones (fuente, longitud) con estado por sitio de llamada.
function srcLen<S extends { next(x: number, len: number): number }>(name: string, make: () => S, defLen?: number): Fn {
  return {
    p: ['source', 'length'], min: defLen === undefined ? 2 : 1,
    c: (a, cx) => {
      const st = make(), src = N(a[0]), len = lenOf(a[1], name, cx, defLen);
      return () => st.next(src(), len());
    },
  };
}

function mathFn(f: (x: number) => number): Fn {
  return { p: ['number'], min: 1, c: a => { const x = N(a[0]); return () => f(x()); } };
}

const variadic = Array.from({ length: 10 }, (_, k) => `number${k}`);
const barsOf = (cx: Compiler) => cx.bars;

// Comprueba que una salida no supere el máximo y devuelve su índice.
function addOut<T>(cx: Compiler, list: T[], item: T, kind: string): number {
  if (list.length >= RUN_LIMITS.maxOutputs) cx.err(`demasiadas llamadas a ${kind}() (máx. ${RUN_LIMITS.maxOutputs})`);
  list.push(item);
  return list.length - 1;
}

function lineStyleOf(v: string): LineStyle { return v === 'dashed' || v === 'dotted' ? v : 'solid'; }
function plotStyleOf(v: string): PlotStyle {
  return (['line', 'stepline', 'histogram', 'columns', 'circles', 'cross', 'area'] as const).find(s => s === v) ?? 'line';
}

// Nodo constante: literales, constantes con nombre, aritmética y color.new/rgb sobre constantes.
function isConstNode(n: Node): boolean {
  switch (n.k) {
    case 'num': case 'str': case 'bool': case 'color': return true;
    case 'id': return n.name in CONSTANTS || n.name === 'na';
    case 'un': return isConstNode(n.a);
    case 'bin': return isConstNode(n.a) && isConstNode(n.b);
    case 'tern': return isConstNode(n.c) && isConstNode(n.a) && isConstNode(n.b);
    case 'call': return ['color.new', 'color.rgb'].includes(n.name) && n.args.every(isConstNode) && Object.values(n.named).every(isConstNode);
    default: return false;
  }
}

function constValue(cx: Compiler, n: Node | undefined, what: string): Val | undefined {
  if (!n) return undefined;
  if (!isConstNode(n)) cx.err(`${what} debe ser un valor constante`);
  return cx.expr(n)();
}

function argNode(info: CallInfo, k: number, name: string): Node | undefined {
  return info.node.args[k] ?? info.node.named[name];
}

// ── input.* ─────────────────────────────────────────────────────────────────
function inputFn(type: InputInfo['type'] | 'any'): Fn {
  return {
    p: ['defval', 'title', 'minval', 'maxval', 'step', 'tooltip', 'inline', 'group', 'confirm', 'options', 'display', 'active'],
    min: 1, top: true,
    c: (_a, cx, info) => {
      const defNode = argNode(info, 0, 'defval')!;
      const titleV = constValue(cx, argNode(info, 1, 'title'), 'el título del input');
      const title = typeof titleV === 'string' ? titleV : undefined;
      const name = info.declName;
      let t: InputInfo['type'];
      let def: number | boolean | string;
      if (type === 'source' || (type === 'any' && defNode.k === 'id' && SOURCE_NAMES.includes(defNode.name))) {
        if (defNode.k !== 'id' || !SOURCE_NAMES.includes(defNode.name)) return cx.err(`input.source(): el valor por defecto debe ser una fuente (${SOURCE_NAMES.join(', ')})`);
        t = 'source'; def = defNode.name;
      } else {
        const v = constValue(cx, defNode, 'el valor por defecto del input');
        if (type === 'any') {
          const isColorNode = defNode.k === 'color' || (defNode.k === 'id' && (defNode as { name: string }).name.startsWith('color.')) || (defNode.k === 'call' && defNode.name.startsWith('color.'));
          t = typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'float' : isColorNode ? 'color' : 'string';
        } else t = type;
        if ((t === 'int' || t === 'float') && typeof v !== 'number') cx.err(`input.${t}(): el valor por defecto debe ser numérico`);
        if (t === 'bool' && typeof v !== 'boolean') cx.err('input.bool(): el valor por defecto debe ser true o false');
        if ((t === 'string' || t === 'color') && typeof v !== 'string') cx.err(`input.${t}(): el valor por defecto debe ser una cadena`);
        def = v as number | boolean | string;
      }
      const minv = constValue(cx, argNode(info, 2, 'minval'), 'minval');
      const maxv = constValue(cx, argNode(info, 3, 'maxval'), 'maxval');

      // Sobrescritura desde el cliente MCP: por nombre de variable o por título.
      const key = name !== undefined && Object.hasOwn(cx.overrides, name) ? name : title !== undefined && Object.hasOwn(cx.overrides, title) ? title : undefined;
      let value = def;
      if (key !== undefined) {
        cx.usedOverrides.add(key);
        const o = cx.overrides[key];
        const label = `input "${key}"`;
        if (t === 'int' && !(typeof o === 'number' && Number.isInteger(o))) cx.err(`${label}: se esperaba un entero`);
        if (t === 'float' && !(typeof o === 'number' && Number.isFinite(o))) cx.err(`${label}: se esperaba un número`);
        if (t === 'bool' && typeof o !== 'boolean') cx.err(`${label}: se esperaba true o false`);
        if (t === 'string' && typeof o !== 'string') cx.err(`${label}: se esperaba una cadena`);
        if (t === 'source' && !(typeof o === 'string' && SOURCE_NAMES.includes(o))) cx.err(`${label}: fuente inválida (usa ${SOURCE_NAMES.join(', ')})`);
        if (t === 'color' && !(typeof o === 'string' && normalizeColor(o))) cx.err(`${label}: color inválido (usa #rrggbb)`);
        if (typeof o === 'number') {
          if (typeof minv === 'number' && o < minv) cx.err(`${label}: mínimo ${minv}`);
          if (typeof maxv === 'number' && o > maxv) cx.err(`${label}: máximo ${maxv}`);
        }
        value = t === 'color' ? normalizeColor(o)! : o;
      }
      cx.inputs.push({ name, title, type: t, defaultValue: def, value });
      if (t === 'source') { const g = SERIES[value as string], bars = cx.bars, rt = cx.rt; return () => g(bars, rt.i); }
      const v = value;
      return () => v;
    },
  };
}

// ── Variables integradas con estado (ta.tr, ta.vwap, ta.obv) ────────────────
const BUILTIN_VARS_DEF: Record<string, (cx: Compiler) => Ev> = {
  'ta.tr': (cx: Compiler) => { const bars = cx.bars, rt = cx.rt; return () => T.trueRange(bars, rt.i, true); },
  'ta.vwap': (cx: Compiler) => {
    const st = new T.Vwap(), bars = cx.bars, rt = cx.rt;
    return () => { const b = bars[rt.i]; return st.next((b.high + b.low + b.close) / 3, b.volume, newPeriod(bars, rt.i, 'D'))[0]; };
  },
  'ta.obv': (cx: Compiler) => {
    const st = new T.Cum(), bars = cx.bars, rt = cx.rt;
    return () => { const i = rt.i; const d = i > 0 ? Math.sign(bars[i].close - bars[i - 1].close) : 0; return st.next(d * bars[i].volume); };
  },
};
const BUILTIN_VARS: Record<string, (cx: Compiler) => Ev> = Object.assign(Object.create(null), BUILTIN_VARS_DEF);

function periodKey(t: number, tf: string): number {
  const d = new Date(t * 1000);
  if (tf === 'W') return Math.floor((t / 86400 + 3) / 7); // semanas desde un lunes
  if (tf === 'M') return d.getUTCFullYear() * 12 + d.getUTCMonth();
  if (tf === '12M' || tf === 'Y') return d.getUTCFullYear();
  return Math.floor(t / 86400);
}
function newPeriod(bars: T.Bar[], i: number, tf: string): boolean {
  return i === 0 || periodKey(bars[i].time, tf) !== periodKey(bars[i - 1].time, tf);
}

// ── Tabla de funciones (lista blanca) ───────────────────────────────────────
const FUNCS_DEF: Record<string, Fn> = {
  // metadatos
  indicator: {
    p: ['title', 'shorttitle', 'overlay', 'format', 'precision', 'scale', 'max_bars_back', 'timeframe', 'timeframe_gaps',
      'explicit_plot_zorder', 'max_lines_count', 'max_labels_count', 'max_boxes_count', 'max_polylines_count', 'calc_bars_count', 'dynamic_requests', 'behind_chart'],
    min: 1, top: true,
    c: (_a, cx, info) => {
      if (cx.hasIndicator) cx.err('indicator() aparece más de una vez');
      cx.hasIndicator = true;
      const t = constValue(cx, argNode(info, 0, 'title'), 'el título de indicator()');
      if (typeof t !== 'string') return cx.err('indicator(): el título debe ser una cadena');
      cx.title = t;
      const st = constValue(cx, argNode(info, 1, 'shorttitle'), 'shorttitle');
      if (typeof st === 'string') cx.shortTitle = st;
      const ov = constValue(cx, argNode(info, 2, 'overlay'), 'overlay');
      cx.overlay = ov === true;
      return () => NaN;
    },
  },
  input: inputFn('any'),
  'input.int': inputFn('int'),
  'input.float': inputFn('float'),
  'input.bool': inputFn('bool'),
  'input.string': inputFn('string'),
  'input.source': inputFn('source'),
  'input.color': inputFn('color'),

  // ── salidas ──
  plot: {
    p: ['series', 'title', 'color', 'linewidth', 'style', 'trackprice', 'histbase', 'offset', 'join', 'editable', 'show_last', 'display', 'format', 'precision', 'force_overlay', 'linestyle'],
    min: 1, top: true,
    c: (a, cx) => {
      const id = cx.plots.length;
      const out: PlotOut = { id, title: '', values: [], colors: [], style: 'line', linewidth: 1, linestyle: 'solid', offset: 0, display: true, forceOverlay: false, histbase: 0 };
      addOut(cx, cx.plots, out, 'plot');
      const series = N(a[0]), color = a[2], rt = cx.rt;
      const statics = cx.once(() => {
        out.title = S(a[1], `Plot ${id + 1}`)() || `Plot ${id + 1}`;
        out.linewidth = Math.min(10, Math.max(1, Math.round(N(a[3], 1)()) || 1));
        out.style = plotStyleOf(S(a[4], 'line')());
        out.histbase = N(a[6], 0)() || 0;
        out.offset = Math.round(N(a[7], 0)()) || 0;
        out.display = S(a[11], 'all')() !== 'none';
        out.forceOverlay = B(a[14])();
        out.linestyle = lineStyleOf(S(a[15], 'solid')());
      });
      const ref: Ref = { ref: 'plot', id };
      return () => {
        statics();
        out.values[rt.i] = series();
        out.colors[rt.i] = color ? colorOf(color()) ?? '' : undefined;
        return ref;
      };
    },
  },
  plotshape: {
    p: ['series', 'title', 'style', 'location', 'color', 'offset', 'text', 'textcolor', 'editable', 'size', 'show_last', 'display', 'format', 'precision', 'force_overlay'],
    min: 1, top: true,
    c: (a, cx) => {
      const k = cx.shapes.length;
      const out: ShapeOut = { title: '', hits: [], values: [], colors: [], style: 'xcross', location: 'abovebar', text: '', size: 'auto', offset: 0, forceOverlay: false };
      addOut(cx, cx.shapes, out, 'plotshape');
      const series = a[0]!, color = a[4], rt = cx.rt;
      const statics = cx.once(() => {
        out.title = S(a[1], `Shape ${k + 1}`)() || `Shape ${k + 1}`;
        out.style = S(a[2], 'xcross')();
        out.location = S(a[3], 'abovebar')();
        out.offset = Math.round(N(a[5], 0)()) || 0;
        out.text = S(a[6], '')().slice(0, 40);
        out.textcolor = a[7] ? colorOf(a[7]()) : undefined;
        out.size = S(a[9], 'auto')();
        out.forceOverlay = B(a[14])();
      });
      return () => {
        statics();
        const v = series();
        out.hits[rt.i] = typeof v === 'boolean' ? v : !isNaVal(v) && num(v) !== 0;
        out.values[rt.i] = num(v);
        out.colors[rt.i] = color ? colorOf(color()) ?? '' : undefined;
        return NaN;
      };
    },
  },
  hline: {
    p: ['price', 'title', 'color', 'linestyle', 'linewidth', 'editable', 'display'],
    min: 1, top: true,
    c: (a, cx) => {
      const id = cx.hlines.length;
      const out: HlineOut = { id, title: '', price: NaN, linestyle: 'dashed', linewidth: 1, display: true };
      addOut(cx, cx.hlines, out, 'hline');
      const statics = cx.once(() => {
        out.price = N(a[0])();
        out.title = S(a[1], '')();
        out.color = a[2] ? colorOf(a[2]()) : undefined;
        out.linestyle = lineStyleOf(S(a[3], 'dashed')());
        out.linewidth = Math.min(10, Math.max(1, Math.round(N(a[4], 1)()) || 1));
        out.display = S(a[6], 'all')() !== 'none';
      });
      const ref: Ref = { ref: 'hline', id };
      return () => { statics(); return ref; };
    },
  },
  fill: {
    p: ['plot1', 'plot2', 'color', 'title', 'editable', 'fillgaps', 'display', 'hline1', 'hline2'],
    min: 2, top: true,
    c: (a, cx) => {
      const out: FillOut = { a: { ref: 'plot', id: -1 }, b: { ref: 'plot', id: -1 }, colors: [], title: '' };
      addOut(cx, cx.fills, out, 'fill');
      const color = a[2], rt = cx.rt;
      const statics = cx.once(() => {
        const r1 = a[0]!(), r2 = a[1]!();
        if (!isRef(r1) || !isRef(r2)) throw new TypeError('fill() necesita dos plot() o dos hline() (guarda su resultado en variables)');
        if (r1.ref !== r2.ref) throw new TypeError('fill() no puede mezclar un plot() con un hline()');
        out.a = r1; out.b = r2;
        out.title = S(a[3], '')();
      });
      return () => {
        statics();
        out.colors[rt.i] = color ? colorOf(color()) : undefined;
        return NaN;
      };
    },
  },
  bgcolor: {
    p: ['color', 'offset', 'editable', 'show_last', 'title', 'display', 'overlay', 'force_overlay'],
    min: 1, top: true,
    c: (a, cx) => {
      const out: BgOut = { colors: [], offset: 0, forceOverlay: false };
      addOut(cx, cx.bgcolors, out, 'bgcolor');
      const color = a[0]!, rt = cx.rt;
      const statics = cx.once(() => { out.offset = Math.round(N(a[1], 0)()) || 0; out.forceOverlay = B(a[7])(); });
      return () => { statics(); out.colors[rt.i] = colorOf(color()); return NaN; };
    },
  },
  barcolor: {
    p: ['color', 'offset', 'editable', 'show_last', 'title', 'display'],
    min: 1, top: true,
    c: (a, cx) => {
      const out: BarColorOut = { colors: [], offset: 0 };
      addOut(cx, cx.barcolors, out, 'barcolor');
      const color = a[0]!, rt = cx.rt;
      const statics = cx.once(() => { out.offset = Math.round(N(a[1], 0)()) || 0; });
      return () => { statics(); out.colors[rt.i] = colorOf(color()); return NaN; };
    },
  },
  alertcondition: { p: ['condition', 'title', 'message'], min: 1, top: true, c: () => () => NaN },

  // ── utilidades ──
  na: { p: ['x'], min: 1, c: a => { const x = a[0]!; return () => isNaVal(x()); } },
  nz: {
    p: ['source', 'replacement'], min: 1,
    c: a => { const x = a[0]!, r = a[1]; return () => { const v = x(); return isNaVal(v) ? (r ? r() : 0) : v; }; },
  },
  fixnan: {
    p: ['source'], min: 1,
    c: a => { const x = a[0]!; let last: Val = NaN; return () => { const v = x(); if (!isNaVal(v)) last = v; return last; }; },
  },
  int: { p: ['x'], min: 1, c: a => { const x = N(a[0]); return () => Math.trunc(x()); } },
  float: { p: ['x'], min: 1, c: a => { const x = N(a[0]); return () => x(); } },
  'str.tostring': {
    p: ['value', 'format'], min: 1,
    c: a => {
      const x = a[0]!;
      return () => { const v = x(); if (typeof v === 'number') return v !== v ? 'NaN' : String(+v.toFixed(4)); return String(v); };
    },
  },
  'timeframe.change': {
    p: ['timeframe'], min: 1,
    c: (a, cx) => { const tf = S(a[0], 'D'), bars = cx.bars, rt = cx.rt; return () => newPeriod(bars, rt.i, tf()); },
  },

  // ── color ──
  'color.new': { p: ['color', 'transp'], min: 2, c: a => { const c = a[0]!, t = N(a[1]); return () => withTransp(c(), t()) ?? NaN; } },
  'color.rgb': {
    p: ['red', 'green', 'blue', 'transp'], min: 3,
    c: a => { const r = N(a[0]), g = N(a[1]), b = N(a[2]), t = N(a[3], 0); return () => rgb(r(), g(), b(), t()) ?? NaN; },
  },
  'color.from_gradient': {
    p: ['value', 'bottom_value', 'top_value', 'bottom_color', 'top_color'], min: 5,
    c: a => { const v = N(a[0]), lo = N(a[1]), hi = N(a[2]), c1 = a[3]!, c2 = a[4]!; return () => gradient(v(), lo(), hi(), c1(), c2()) ?? NaN; },
  },

  // ── math ──
  'math.abs': mathFn(Math.abs),
  'math.sqrt': mathFn(Math.sqrt),
  'math.log': mathFn(Math.log),
  'math.log10': mathFn(Math.log10),
  'math.exp': mathFn(Math.exp),
  'math.floor': mathFn(Math.floor),
  'math.ceil': mathFn(Math.ceil),
  'math.sign': mathFn(Math.sign),
  'math.pow': { p: ['base', 'exponent'], min: 2, c: a => { const x = N(a[0]), y = N(a[1]); return () => Math.pow(x(), y()); } },
  'math.round': {
    p: ['number', 'precision'], min: 1,
    c: a => {
      const x = N(a[0]), p = a[1] ? N(a[1]) : undefined;
      return () => { const v = x(); if (!p) return Math.round(v); const f = 10 ** Math.max(0, Math.min(12, Math.round(p()))); return Math.round(v * f) / f; };
    },
  },
  'math.max': { p: variadic, min: 1, c: a => { const xs = a.filter(Boolean).map(e => N(e)); return () => { let r = -Infinity; for (const f of xs) { const v = f(); if (v !== v) return NaN; if (v > r) r = v; } return r; }; } },
  'math.min': { p: variadic, min: 1, c: a => { const xs = a.filter(Boolean).map(e => N(e)); return () => { let r = Infinity; for (const f of xs) { const v = f(); if (v !== v) return NaN; if (v < r) r = v; } return r; }; } },
  'math.avg': { p: variadic, min: 1, c: a => { const xs = a.filter(Boolean).map(e => N(e)); return () => { let s = 0; for (const f of xs) s += f(); return s / xs.length; }; } },
  'math.sum': srcLen('math.sum', () => new T.Sum()),

  // ── ta: promedios y estadísticos ──
  'ta.sma': srcLen('ta.sma', () => new T.Sma()),
  'ta.ema': srcLen('ta.ema', () => new T.Ema()),
  'ta.rma': srcLen('ta.rma', () => new T.Rma()),
  'ta.wma': srcLen('ta.wma', () => new T.Wma()),
  'ta.rsi': srcLen('ta.rsi', () => new T.Rsi()),
  'ta.cci': srcLen('ta.cci', () => new T.Cci()),
  'ta.mom': srcLen('ta.mom', () => new T.Change()),
  'ta.roc': srcLen('ta.roc', () => new T.Roc()),
  'ta.change': srcLen('ta.change', () => new T.Change(), 1),
  'ta.vwma': {
    p: ['source', 'length'], min: 2,
    c: (a, cx) => { const st = new T.Vwma(), src = N(a[0]), len = lenOf(a[1], 'ta.vwma', cx), bars = cx.bars, rt = cx.rt; return () => st.next(src(), bars[rt.i].volume, len()); },
  },
  'ta.stdev': {
    p: ['source', 'length', 'biased'], min: 2,
    c: (a, cx) => { const st = new T.Stdev(B(a[2], true)()), src = N(a[0]), len = lenOf(a[1], 'ta.stdev', cx); return () => st.next(src(), len()); },
  },
  'ta.linreg': {
    p: ['source', 'length', 'offset'], min: 2,
    c: (a, cx) => { const st = new T.Linreg(), src = N(a[0]), len = lenOf(a[1], 'ta.linreg', cx), off = N(a[2], 0); return () => st.next(src(), len(), off()); },
  },
  'ta.highest': extremeFn('ta.highest', true),
  'ta.lowest': extremeFn('ta.lowest', false),
  'ta.cum': { p: ['source'], min: 1, c: a => { const st = new T.Cum(), src = N(a[0]); return () => st.next(src()); } },

  // ── ta: osciladores y bandas (tuplas) ──
  'ta.macd': {
    p: ['source', 'fastlen', 'slowlen', 'siglen'], min: 4, tuple: 3,
    c: (a, cx) => {
      const st = new T.Macd(), src = N(a[0]);
      const f = lenOf(a[1], 'ta.macd', cx), s = lenOf(a[2], 'ta.macd', cx), g = lenOf(a[3], 'ta.macd', cx);
      return () => st.next(src(), f(), s(), g());
    },
  },
  'ta.bb': {
    p: ['series', 'length', 'mult'], min: 3, tuple: 3,
    c: (a, cx) => { const st = new T.Bb(), src = N(a[0]), len = lenOf(a[1], 'ta.bb', cx), m = N(a[2]); return () => st.next(src(), len(), m()); },
  },
  'ta.kc': {
    p: ['series', 'length', 'mult', 'useTrueRange'], min: 3, tuple: 3,
    c: (a, cx) => {
      const st = new T.Kc(), src = N(a[0]), len = lenOf(a[1], 'ta.kc', cx), m = N(a[2]), useTr = B(a[3], true), bars = cx.bars, rt = cx.rt;
      return () => { const i = rt.i; return st.next(src(), len(), m(), useTr() ? T.trueRange(bars, i) : bars[i].high - bars[i].low); };
    },
  },
  'ta.stoch': {
    p: ['source', 'high', 'low', 'length'], min: 4,
    c: (a, cx) => { const st = new T.Stoch(), s = N(a[0]), h = N(a[1]), l = N(a[2]), len = lenOf(a[3], 'ta.stoch', cx); return () => st.next(s(), h(), l(), len()); },
  },
  'ta.dmi': {
    p: ['diLength', 'adxSmoothing'], min: 2, tuple: 3,
    c: (a, cx) => { const st = new T.Dmi(), d = lenOf(a[0], 'ta.dmi', cx), s = lenOf(a[1], 'ta.dmi', cx), bars = barsOf(cx), rt = cx.rt; return () => st.next(bars, rt.i, d(), s()); },
  },

  // ── ta: velas ──
  'ta.tr': {
    p: ['handle_na'], min: 0,
    c: (a, cx) => { const h = B(a[0], false), bars = cx.bars, rt = cx.rt; return () => T.trueRange(bars, rt.i, h()); },
  },
  'ta.atr': {
    p: ['length'], min: 1,
    c: (a, cx) => { const st = new T.Atr(), len = lenOf(a[0], 'ta.atr', cx), bars = cx.bars, rt = cx.rt; return () => st.next(bars, rt.i, len()); },
  },
  'ta.supertrend': {
    p: ['factor', 'atrPeriod'], min: 2, tuple: 2,
    c: (a, cx) => {
      const st = new T.Supertrend(), f = N(a[0]), len = lenOf(a[1], 'ta.supertrend', cx), bars = cx.bars, rt = cx.rt;
      return () => st.next(bars, rt.i, f(), len());
    },
  },
  'ta.sar': {
    p: ['start', 'inc', 'max'], min: 3,
    c: (a, cx) => { const st = new T.Sar(), s = N(a[0]), inc = N(a[1]), m = N(a[2]), bars = cx.bars, rt = cx.rt; return () => st.next(bars, rt.i, s(), inc(), m()); },
  },
  'ta.vwap': {
    p: ['source', 'anchor', 'stdev_mult'], min: 1,
    tuple: a => (a[2] ? 3 : 0),
    c: (a, cx) => {
      const st = new T.Vwap(), src = N(a[0]), anchor = a[1] ? B(a[1]) : undefined, mult = a[2] ? N(a[2]) : undefined, bars = cx.bars, rt = cx.rt;
      return () => {
        const i = rt.i;
        const [v, sd] = st.next(src(), bars[i].volume, anchor ? anchor() : newPeriod(bars, i, 'D'));
        if (!mult) return v;
        const m = mult();
        return [v, v + sd * m, v - sd * m];
      };
    },
  },

  // ── ta: eventos ──
  'ta.crossover': crossFn(1),
  'ta.crossunder': crossFn(-1),
  'ta.cross': crossFn(0),
  'ta.valuewhen': {
    p: ['condition', 'source', 'occurrence'], min: 3,
    c: a => { const st = new T.ValueWhen(), c = B(a[0]), s = N(a[1]), o = N(a[2]); return () => st.next(c(), s(), Math.max(0, Math.round(o()))); },
  },
  'ta.barssince': { p: ['condition'], min: 1, c: a => { const st = new T.BarsSince(), c = B(a[0]); return () => st.next(c()); } },
};
export const FUNCS: Record<string, Fn> = Object.assign(Object.create(null), FUNCS_DEF);

function extremeFn(name: string, max: boolean): Fn {
  return {
    p: ['source', 'length'], min: 0,
    c: (a, cx, info) => {
      const st = new T.Extreme(max), bars = cx.bars, rt = cx.rt;
      const { args, named } = info.node;
      // Forma corta ta.highest(length): la fuente es high (o low).
      const short = !named.source && ((args.length === 1 && !named.length) || args.length === 0);
      const lenEv = short ? (args.length === 1 ? a[0] : a[1]) : a[1];
      if (!lenEv) cx.err(`${name}(): falta el argumento "length"`);
      const src = short ? () => (max ? bars[rt.i].high : bars[rt.i].low) : N(a[0]);
      const len = lenOf(lenEv, name, cx);
      return () => st.next(src(), len());
    },
  };
}

function crossFn(mode: 1 | -1 | 0): Fn {
  return { p: ['source1', 'source2'], min: 2, c: a => { const st = new T.Cross(), x = N(a[0]), y = N(a[1]); return () => st.next(x(), y(), mode); } };
}

// ── API ─────────────────────────────────────────────────────────────────────
const parseCache = new Map<string, Program>();
const MAX_CACHE = 200;

/** Parsea con caché por hash del código. */
export function parsePine(code: string): Program {
  const key = createHash('sha256').update(code).digest('hex');
  const hit = parseCache.get(key);
  if (hit) return hit;
  const prog = parseProgram(code);
  if (parseCache.size >= MAX_CACHE) parseCache.delete(parseCache.keys().next().value!);
  parseCache.set(key, prog);
  return prog;
}

function toBars(data: CandlestickData[]): T.Bar[] {
  return data.map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume ?? NaN, time: c.time }));
}

function compileAll(code: string, bars: T.Bar[], overrides: InputOverrides): { cx: Compiler; execs: Ex[] } {
  const prog = parsePine(code);
  const cx = new Compiler(bars, overrides);
  const execs = cx.block(prog.body);
  if (!cx.hasIndicator) throw new PineSyntaxError('Falta la llamada indicator("Nombre", overlay=…)');
  if (!cx.plots.length && !cx.shapes.length && !cx.bgcolors.length && !cx.barcolors.length) throw new PineSyntaxError('El script no tiene salidas: añade al menos un plot()');
  const unknown = Object.keys(overrides).filter(k => !cx.usedOverrides.has(k));
  if (unknown.length) {
    const avail = cx.inputs.map(i => i.name ?? i.title).filter(Boolean).join(', ') || 'ninguno';
    throw new PineSyntaxError(`Inputs desconocidos: ${unknown.join(', ')} (disponibles: ${avail})`);
  }
  return { cx, execs };
}

/** Compila sin ejecutar: valida el script y devuelve metadatos estáticos. */
export function checkPine(code: string, overrides: InputOverrides = {}): Compiler {
  return compileAll(code, [], overrides).cx;
}

/** Ejecuta el script sobre las velas y devuelve todas las salidas. */
export function runPine(code: string, data: CandlestickData[], overrides: InputOverrides = {}): PineResult {
  const bars = toBars(data);
  const { cx, execs } = compileAll(code, bars, overrides);
  cx.run(execs);
  const n = bars.length;
  // Arrays densos (sin huecos) para el renderer.
  const dense = <V>(arr: V[], fill: V) => { for (let i = 0; i < n; i++) if (arr[i] === undefined) arr[i] = fill; return arr; };
  for (const p of cx.plots) dense(p.values, NaN);
  for (const s of cx.shapes) dense(s.hits, false);

  return {
    title: cx.title, shortTitle: cx.shortTitle, overlay: cx.overlay,
    plots: cx.plots, shapes: cx.shapes, hlines: cx.hlines, fills: cx.fills,
    bgcolors: cx.bgcolors, barcolors: cx.barcolors, inputs: cx.inputs, warnings: cx.warnings,
    signals: buildSignals(cx, n), dependencies: [...cx.deps].sort(),
  };
}

const UP_SHAPES = new Set(['triangleup', 'arrowup', 'labelup']);
const DOWN_SHAPES = new Set(['triangledown', 'arrowdown', 'labeldown']);
const MAX_SIGNALS = 2000;

// Señales: de plotshape con forma alcista/bajista; si no hay, heurística heredada RSI 30/70 y cruce MACD.
function buildSignals(cx: Compiler, n: number): Signal[] {
  const out: Signal[] = [];
  const name = cx.shortTitle ?? cx.title;
  for (const s of cx.shapes) {
    const type = UP_SHAPES.has(s.style) ? 'BUY' : DOWN_SHAPES.has(s.style) ? 'SELL' : undefined;
    if (!type) continue;
    for (let i = 0; i < n && out.length < MAX_SIGNALS; i++) if (s.hits[i]) out.push({ i, type, indicator: name, reason: s.title, strength: 0.6 });
  }
  if (!cx.shapes.length) {
    const r = cx.legacyRsi?.hist;
    if (r) for (let i = 1; i < n; i++) {
      const v = num(r[i] ?? NaN), p = num(r[i - 1] ?? NaN);
      if (v !== v || p !== p) continue;
      if (p <= 30 && v > 30) out.push({ i, type: 'BUY', indicator: 'RSI', reason: 'RSI crossed above 30 (oversold)', strength: 0.7 });
      else if (p >= 70 && v < 70) out.push({ i, type: 'SELL', indicator: 'RSI', reason: 'RSI crossed below 70 (overbought)', strength: 0.7 });
    }
    if (cx.legacyMacd) {
      const [m, s] = cx.legacyMacd.map(x => x.hist);
      for (let i = 1; i < n; i++) {
        const v = num(m[i] ?? NaN), sv = num(s[i] ?? NaN), pm = num(m[i - 1] ?? NaN), ps = num(s[i - 1] ?? NaN);
        if (v !== v || sv !== sv) continue;
        if (pm <= ps && v > sv) out.push({ i, type: 'BUY', indicator: 'MACD', reason: 'MACD crossed above signal', strength: 0.65 });
        else if (pm >= ps && v < sv) out.push({ i, type: 'SELL', indicator: 'MACD', reason: 'MACD crossed below signal', strength: 0.65 });
      }
    }
  }
  out.sort((a, b) => a.i - b.i);
  return out.slice(0, MAX_SIGNALS);
}
