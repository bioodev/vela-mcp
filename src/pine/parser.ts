export interface PinePlot {
  name: string;
  source: string;
  color?: string;
  linewidth?: number;
  style?: string;
}

export interface PineInput {
  name: string;
  type: 'int' | 'float' | 'bool' | 'string';
  defaultValue: unknown;
  title?: string;
}

export interface PineAST {
  version: number;
  indicatorName: string;
  overlay: boolean;
  plots: PinePlot[];
  inputs: PineInput[];
  hlines: Array<{ value: number; title?: string; color?: string }>;
  rawBody: string;
}

const VERSION_RE = /\/\/@version=(\d+)/;
const INDICATOR_RE = /indicator\(\s*["']([^"']+)["'](?:[^)]*overlay\s*=\s*(true|false))?[^)]*\)/;
const INPUT_INT_RE = /(\w+)\s*=\s*input\.int\(\s*(\d+)(?:\s*,\s*["']([^"']+)["'])?\s*\)/g;
const INPUT_FLOAT_RE = /(\w+)\s*=\s*input\.float\(\s*([\d.]+)(?:\s*,\s*["']([^"']+)["'])?\s*\)/g;

// Devuelve el texto entre los paréntesis de cada llamada `fn(...)`, respetando anidamiento y strings
function extractCalls(code: string, fn: string): string[] {
  const calls: string[] = [];
  const re = new RegExp(`\\b${fn}\\(`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const start = m.index + m[0].length;
    let depth = 1;
    let quote: string | null = null;
    let i = start;
    for (; i < code.length && depth > 0; i++) {
      const ch = code[i];
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') depth++;
      else if (ch === ')') depth--;
    }
    if (depth === 0) calls.push(code.slice(start, i - 1));
  }
  return calls;
}

// Separa argumentos de nivel superior en posicionales y con nombre (`key=value`)
function splitArgs(args: string): { positional: string[]; named: Record<string, string> } {
  const parts: string[] = [];
  let depth = 0, quote: string | null = null, cur = '';
  for (const ch of args) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());

  const positional: string[] = [];
  const named: Record<string, string> = {};
  for (const part of parts) {
    const kv = /^(\w+)\s*=(?!=)\s*([\s\S]+)$/.exec(part);
    if (kv) named[kv[1]] = kv[2].trim();
    else positional.push(part);
  }
  return { positional, named };
}

const unquote = (s: string | undefined) => s?.replace(/^["']|["']$/g, '');

export function parsePineScript(code: string): PineAST {
  const errors: string[] = [];

  const versionMatch = VERSION_RE.exec(code);
  if (!versionMatch) errors.push('Missing //@version=5 directive');
  const version = versionMatch ? parseInt(versionMatch[1], 10) : 0;

  const indicatorMatch = INDICATOR_RE.exec(code);
  if (!indicatorMatch) errors.push('Missing indicator() call');
  const indicatorName = indicatorMatch?.[1] ?? 'Unknown';
  const overlay = indicatorMatch?.[2] === 'true';

  const plots: PinePlot[] = [];
  for (const call of extractCalls(code, 'plot')) {
    const { positional, named } = splitArgs(call);
    const source = named.series ?? positional[0];
    if (!source) continue;
    const title = unquote(named.title ?? positional[1]);
    plots.push({
      name: title ?? source,
      source,
      color: named.color ?? positional[2],
      linewidth: named.linewidth ? parseInt(named.linewidth, 10) : undefined,
      style: named.style,
    });
  }

  let m: RegExpExecArray | null;
  const inputs: PineInput[] = [];
  INPUT_INT_RE.lastIndex = 0;
  while ((m = INPUT_INT_RE.exec(code)) !== null) {
    inputs.push({ name: m[1], type: 'int', defaultValue: parseInt(m[2], 10), title: m[3] });
  }
  INPUT_FLOAT_RE.lastIndex = 0;
  while ((m = INPUT_FLOAT_RE.exec(code)) !== null) {
    inputs.push({ name: m[1], type: 'float', defaultValue: parseFloat(m[2]), title: m[3] });
  }

  const hlines: PineAST['hlines'] = [];
  for (const call of extractCalls(code, 'hline')) {
    const { positional, named } = splitArgs(call);
    const value = parseFloat(named.price ?? positional[0]);
    if (isNaN(value)) continue;
    hlines.push({ value, title: unquote(named.title ?? positional[1]), color: named.color ?? positional[2] });
  }

  if (errors.length > 0) throw new Error(errors.join('; '));

  const bodyStart = code.indexOf('\n', code.indexOf('indicator('));
  const rawBody = bodyStart >= 0 ? code.slice(bodyStart).trim() : code;

  return { version, indicatorName, overlay, plots, inputs, hlines, rawBody };
}
