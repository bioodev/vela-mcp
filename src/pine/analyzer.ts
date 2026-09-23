import type { IndicatorMetadata } from '../types.js';
import type { PineAST } from './parser.js';
import { plotStyleToType, staticColor } from './colors.js';

const MOMENTUM_DEPS = ['ta.rsi', 'ta.macd', 'ta.stoch', 'ta.mom', 'ta.roc'];
const TREND_DEPS = ['ta.sma', 'ta.ema', 'ta.supertrend', 'ta.linreg'];
const VOLATILITY_DEPS = ['ta.atr', 'ta.bb', 'ta.kc', 'ta.stdev'];
const VOLUME_DEPS = ['ta.obv'];

function detectDependencies(code: string): string[] {
  const deps = new Set<string>();
  for (const m of code.matchAll(/ta\.\w+/g)) deps.add(m[0]);
  return [...deps];
}

function detectCategory(deps: string[]): IndicatorMetadata['category'] {
  if (deps.some(d => MOMENTUM_DEPS.includes(d))) return 'momentum';
  if (deps.some(d => TREND_DEPS.includes(d))) return 'trend';
  if (deps.some(d => VOLATILITY_DEPS.includes(d))) return 'volatility';
  if (deps.some(d => VOLUME_DEPS.includes(d))) return 'volume';
  return 'custom';
}

function detectComplexity(ast: PineAST, deps: string[]): IndicatorMetadata['complexity'] {
  if (deps.length > 3 || ast.plots.length > 2) return 'complex';
  if (deps.length > 1 || ast.inputs.length > 2) return 'medium';
  return 'simple';
}

export function analyzePineAST(ast: PineAST, originalCode: string): IndicatorMetadata {
  const deps = detectDependencies(originalCode);
  const category = detectCategory(deps);
  const complexity = detectComplexity(ast, deps);

  const plots = ast.plots.map((p, i) => ({
    name: p.name,
    type: plotStyleToType(p.style),
    color: staticColor(p.color) ?? ['#2196f3', '#ff9800', '#4caf50'][i] ?? '#2196f3',
    position: ast.overlay
      ? ('overlay' as const)
      : i === 0
        ? ('main' as const)
        : ('secondary' as const),
  }));

  return {
    indicatorName: ast.indicatorName,
    category,
    complexity,
    plots,
    inputs: ast.inputs.map(inp => ({
      name: inp.name,
      type: inp.type,
      defaultValue: inp.defaultValue,
    })),
    dependencies: deps,
    isValid: true,
    errors: [],
    warnings: [],
  };
}
