import type { IndicatorMetadata } from '../types.js';
import type { Node, Stmt } from './expr.js';
import { checkPine, parsePine, type InputOverrides } from './interp.js';
import { PINE_COLORS, normalizeColor, withTransp } from './colors.js';

const MOMENTUM_DEPS = ['ta.rsi', 'ta.macd', 'ta.stoch', 'ta.mom', 'ta.roc', 'ta.cci'];
const TREND_DEPS = ['ta.sma', 'ta.ema', 'ta.wma', 'ta.supertrend', 'ta.linreg', 'ta.sar', 'ta.dmi'];
const VOLATILITY_DEPS = ['ta.atr', 'ta.bb', 'ta.kc', 'ta.stdev', 'ta.tr'];
const VOLUME_DEPS = ['ta.obv', 'ta.vwap', 'ta.vwma'];

const PALETTE = ['#2196f3', '#ff9800', '#4caf50', '#e91e63', '#9c27b0', '#00bcd4'];

function detectCategory(deps: string[]): IndicatorMetadata['category'] {
  if (deps.some(d => MOMENTUM_DEPS.includes(d))) return 'momentum';
  if (deps.some(d => TREND_DEPS.includes(d))) return 'trend';
  if (deps.some(d => VOLATILITY_DEPS.includes(d))) return 'volatility';
  if (deps.some(d => VOLUME_DEPS.includes(d))) return 'volume';
  return 'custom';
}

/** Color representativo de una expresión sin ejecutarla (rama "false" de los ternarios primero). */
export function staticColor(n: Node | undefined): string | undefined {
  if (!n) return undefined;
  switch (n.k) {
    case 'color': return normalizeColor(n.v);
    case 'str': return normalizeColor(n.v);
    case 'id': return n.name.startsWith('color.') ? PINE_COLORS[n.name.slice(6)] : undefined;
    case 'tern': return staticColor(n.b) ?? staticColor(n.a);
    case 'call': {
      if (n.name === 'color.new') {
        const base = staticColor(n.args[0] ?? n.named.color);
        const t = n.args[1] ?? n.named.transp;
        return base && t?.k === 'num' ? withTransp(base, t.v) : base;
      }
      if (n.name === 'color.rgb') {
        const [r, g, b] = n.args.map(a => (a.k === 'num' ? a.v : NaN));
        return normalizeColor(`rgb(${r},${g},${b})`);
      }
      return undefined;
    }
    default: return undefined;
  }
}

function styleToType(n: Node | undefined): string {
  const s = n?.k === 'id' ? n.name : '';
  if (s === 'plot.style_histogram' || s === 'plot.style_columns') return 'histogram';
  if (s === 'plot.style_area' || s === 'plot.style_areabr') return 'area';
  return 'line';
}

function topLevelCalls(body: Stmt[], name: string): Extract<Node, { k: 'call' }>[] {
  const out: Extract<Node, { k: 'call' }>[] = [];
  for (const s of body) {
    const e = s.kind === 'expr' || s.kind === 'decl' ? s.expr : undefined;
    if (e?.k === 'call' && e.name === name) out.push(e);
  }
  return out;
}

export function analyzePine(code: string, overrides: InputOverrides = {}): IndicatorMetadata {
  const cx = checkPine(code, overrides); // lanza PineSyntaxError con número de línea si no es válido
  const prog = parsePine(code);
  const deps = [...cx.deps].sort();

  const plots = topLevelCalls(prog.body, 'plot').map((call, i) => {
    const t = call.args[1] ?? call.named.title;
    return {
      name: t?.k === 'str' ? t.v : `Plot ${i + 1}`,
      type: styleToType(call.args[4] ?? call.named.style),
      color: staticColor(call.args[2] ?? call.named.color) ?? PALETTE[i % PALETTE.length],
      position: cx.overlay ? ('overlay' as const) : i === 0 ? ('main' as const) : ('secondary' as const),
    };
  });

  const nOutputs = cx.plots.length + cx.shapes.length + cx.fills.length;
  const complexity: IndicatorMetadata['complexity'] =
    deps.length > 3 || nOutputs > 3 ? 'complex' : deps.length > 1 || cx.inputs.length > 2 ? 'medium' : 'simple';

  return {
    indicatorName: cx.title,
    category: detectCategory(deps),
    complexity,
    plots,
    inputs: cx.inputs.map(i => ({ name: i.name ?? i.title ?? '', type: i.type, defaultValue: i.defaultValue, ...(i.title ? { title: i.title } : {}) })),
    dependencies: deps,
    isValid: true,
    errors: [],
    warnings: cx.warnings,
  };
}
