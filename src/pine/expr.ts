// Lexer + parser de un subconjunto de Pine Script v5 a AST de datos.
// `interp.ts` evalúa ese AST barra por barra. Aquí no se genera ni se evalúa JavaScript.

export type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'color'; v: string }
  | { k: 'id'; name: string }
  | { k: 'un'; op: '-' | 'not'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'tern'; c: Node; a: Node; b: Node }
  | { k: 'call'; name: string; args: Node[]; named: Record<string, Node> }
  | { k: 'idx'; a: Node; i: Node };

export type Stmt =
  | { kind: 'decl'; name: string; isVar: boolean; expr: Node; line: number }
  | { kind: 'assign'; name: string; expr: Node; line: number }          // x := expr
  | { kind: 'tuple'; names: string[]; expr: Node; line: number }        // [a, b] = expr
  | { kind: 'if'; cond: Node; then: Stmt[]; else: Stmt[]; line: number }
  | { kind: 'expr'; expr: Node; line: number };

export interface Program {
  version: number;
  body: Stmt[];
}

export class PineSyntaxError extends Error {}

export const LIMITS = {
  maxDepth: 64,          // anidamiento de expresiones
  maxStatements: 500,    // sentencias totales (incluidas las de bloques)
  maxTokensPerStmt: 2000,
  maxBlockDepth: 16,     // if anidados
};

type TokT = 'num' | 'str' | 'id' | 'op' | 'color';
type Tok = { t: TokT; v: string };

// Ordenados de mayor a menor longitud para que `:=` gane a `:` y `==` a `=`.
const OPS = ['=>', '==', '!=', '<=', '>=', ':=', '+=', '-=', '*=', '/=', '+', '-', '*', '/', '%', '<', '>', '?', ':', ',', '(', ')', '[', ']', '='];

function tokenize(src: string, line: number): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (src.startsWith('//', i)) break;
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i))!;
      out.push({ t: 'num', v: m[0] }); i += m[0].length;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== ch) {
        if (src[j] === '\\') { j++; const e = src[j] ?? ''; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; }
        else s += src[j];
        j++;
      }
      if (j >= src.length) throw new PineSyntaxError(`Línea ${line}: cadena sin cerrar`);
      out.push({ t: 'str', v: s }); i = j + 1;
    } else if (ch === '#') {
      const m = /^#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![0-9a-zA-Z_])/.exec(src.slice(i));
      if (!m) throw new PineSyntaxError(`Línea ${line}: color literal inválido (usa #RRGGBB o #RRGGBBAA)`);
      out.push({ t: 'color', v: m[0].toLowerCase() }); i += m[0].length;
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0] }); i += m[0].length;
    } else {
      const op = OPS.find(o => src.startsWith(o, i));
      if (!op) throw new PineSyntaxError(`Línea ${line}: carácter no soportado "${ch}"`);
      out.push({ t: 'op', v: op }); i += op.length;
    }
    if (out.length > LIMITS.maxTokensPerStmt) throw new PineSyntaxError(`Línea ${line}: sentencia demasiado larga`);
  }
  return out;
}

const CMP = new Set(['==', '!=', '<', '>', '<=', '>=']);

class Parser {
  p = 0;
  constructor(private toks: Tok[], private line: number) {}
  err(msg: string): never { throw new PineSyntaxError(`Línea ${this.line}: ${msg}`); }
  peek(o = 0): Tok | undefined { return this.toks[this.p + o]; }
  isOp(v: string, o = 0): boolean { const t = this.peek(o); return t?.t === 'op' && t.v === v; }
  isKw(v: string, o = 0): boolean { const t = this.peek(o); return t?.t === 'id' && t.v === v; }
  eatOp(v: string): void { if (!this.isOp(v)) this.err(`se esperaba "${v}"${this.peek() ? ` y se encontró "${this.peek()!.v}"` : ' al final de la línea'}`); this.p++; }
  done(): boolean { return this.p >= this.toks.length; }

  expr(d = 0): Node {
    if (d > LIMITS.maxDepth) this.err('expresión demasiado anidada');
    const c = this.or(d + 1);
    if (this.isOp('?')) {
      this.p++;
      const a = this.expr(d + 1);
      this.eatOp(':');
      const b = this.expr(d + 1);
      return { k: 'tern', c, a, b };
    }
    return c;
  }
  private or(d: number): Node {
    let a = this.and(d);
    while (this.isKw('or')) { this.p++; a = { k: 'bin', op: 'or', a, b: this.and(d) }; }
    return a;
  }
  private and(d: number): Node {
    let a = this.not(d);
    while (this.isKw('and')) { this.p++; a = { k: 'bin', op: 'and', a, b: this.not(d) }; }
    return a;
  }
  private not(d: number): Node {
    if (this.isKw('not')) {
      if (d > LIMITS.maxDepth) this.err('expresión demasiado anidada');
      this.p++; return { k: 'un', op: 'not', a: this.not(d + 1) };
    }
    return this.cmp(d);
  }
  private cmp(d: number): Node {
    let a = this.add(d);
    for (let t = this.peek(); t?.t === 'op' && CMP.has(t.v); t = this.peek()) {
      this.p++; a = { k: 'bin', op: t.v, a, b: this.add(d) };
    }
    return a;
  }
  private add(d: number): Node {
    let a = this.mul(d);
    for (let t = this.peek(); t?.t === 'op' && (t.v === '+' || t.v === '-'); t = this.peek()) {
      this.p++; a = { k: 'bin', op: t.v, a, b: this.mul(d) };
    }
    return a;
  }
  private mul(d: number): Node {
    let a = this.unary(d);
    for (let t = this.peek(); t?.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%'); t = this.peek()) {
      this.p++; a = { k: 'bin', op: t.v, a, b: this.unary(d) };
    }
    return a;
  }
  private unary(d: number): Node {
    if (d > LIMITS.maxDepth) this.err('expresión demasiado anidada');
    if (this.isOp('-')) { this.p++; return { k: 'un', op: '-', a: this.unary(d + 1) }; }
    if (this.isOp('+')) { this.p++; return this.unary(d + 1); }
    if (this.isKw('not')) { this.p++; return { k: 'un', op: 'not', a: this.unary(d + 1) }; }
    return this.postfix(d);
  }
  private postfix(d: number): Node {
    let a = this.primary(d);
    while (this.isOp('[')) {
      this.p++;
      const i = this.expr(d + 1);
      this.eatOp(']');
      a = { k: 'idx', a, i };
    }
    return a;
  }
  private primary(d: number): Node {
    const t = this.peek();
    if (!t) this.err('expresión incompleta');
    this.p++;
    switch (t.t) {
      case 'num': return { k: 'num', v: parseFloat(t.v) };
      case 'str': return { k: 'str', v: t.v };
      case 'color': return { k: 'color', v: t.v };
      case 'op':
        if (t.v === '(') { const e = this.expr(d + 1); this.eatOp(')'); return e; }
        if (t.v === '[') this.err('los literales de tupla solo se admiten a la izquierda de una asignación');
        return this.err(`token inesperado "${t.v}"`);
      case 'id': {
        if (t.v === 'true' || t.v === 'false') return { k: 'bool', v: t.v === 'true' };
        if (['if', 'for', 'while', 'switch', 'var', 'varip', 'else'].includes(t.v)) this.err(`"${t.v}" no se admite dentro de una expresión`);
        if (!this.isOp('(')) return { k: 'id', name: t.v };
        this.p++;
        const args: Node[] = [];
        const named: Record<string, Node> = Object.create(null);
        while (!this.isOp(')')) {
          const a = this.peek();
          if (a?.t === 'id' && this.isOp('=', 1) && !a.v.includes('.')) {
            this.p += 2;
            if (a.v in named) this.err(`argumento "${a.v}" repetido`);
            named[a.v] = this.expr(d + 1);
          } else {
            if (Object.keys(named).length) this.err('argumento posicional después de uno con nombre');
            args.push(this.expr(d + 1));
          }
          if (this.isOp(',')) this.p++; else break;
        }
        this.eatOp(')');
        return { k: 'call', name: t.v, args, named };
      }
    }
  }
}

interface LLine { text: string; line: number; indent: number }

const CONT_START = /^(\?|:(?!=)|and\b|or\b|[*/+%]|==|!=|<=|>=|<|>)/;
const CONT_END = /(\?|[^:]:|,|\+|-|\*|\/|%|==|!=|<=|>=|<|>|[^=!<>:]=|:=|\band|\bor|\bnot)$/;

// Une líneas físicas en sentencias lógicas: paréntesis/corchetes abiertos,
// operador al final de la línea anterior u operador al inicio de una línea con sangría.
function logicalLines(code: string): LLine[] {
  const out: LLine[] = [];
  let cur = '', startLine = 0, depth = 0, indent = 0;
  code.split('\n').forEach((raw, idx) => {
    const noComment = stripComment(raw).replace(/\t/g, '    ');
    const trimmed = noComment.trim();
    if (!trimmed) return;
    const lead = noComment.length - noComment.trimStart().length;
    const continuation = cur !== '' && (depth > 0
      || (lead > indent && CONT_START.test(trimmed))
      || CONT_END.test(cur));
    if (cur !== '' && !continuation) { out.push({ text: cur, line: startLine, indent }); cur = ''; depth = 0; }
    if (cur === '') { startLine = idx + 1; indent = lead; }
    cur += (cur ? ' ' : '') + trimmed;
    for (const ch of withoutStrings(noComment)) {
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
    }
    if (depth < 0) depth = 0;
  });
  if (cur !== '') out.push({ text: cur, line: startLine, indent });
  return out;
}

function stripComment(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '/' && s[i + 1] === '/') return s.slice(0, i);
  }
  return s;
}

function withoutStrings(s: string): string {
  return s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
}

const TYPE_KW = new Set(['int', 'float', 'bool', 'string', 'color', 'series', 'simple', 'const']);
const UNSUPPORTED = new Set(['for', 'while', 'switch', 'method', 'type', 'import', 'export', 'library', 'strategy', 'study']);

function parseExprAt(p: Parser): Node {
  const e = p.expr();
  if (!p.done()) p.err(`sintaxis no soportada cerca de "${p.peek()!.v}"`);
  return e;
}

// Sentencia simple (no bloque) de una línea lógica ya tokenizada.
function parseSimple(toks: Tok[], line: number): Stmt {
  const p = new Parser(toks, line);
  const t0 = toks[0];
  if (toks.some(t => t.t === 'op' && t.v === '=>')) p.err('las funciones definidas por el usuario (=>) no están soportadas');
  if (t0.t === 'id' && UNSUPPORTED.has(t0.v)) p.err(`construcción no soportada: "${t0.v}"`);

  // [a, b] = expr
  if (t0.t === 'op' && t0.v === '[') {
    const names: string[] = [];
    p.p = 1;
    for (;;) {
      const t = p.peek();
      if (!t || t.t !== 'id' || t.v.includes('.')) return p.err('se esperaba un nombre de variable en la tupla');
      names.push(t.v); p.p++;
      if (p.isOp(',')) { p.p++; continue; }
      p.eatOp(']');
      break;
    }
    p.eatOp('=');
    return { kind: 'tuple', names, expr: parseExprAt(p), line };
  }

  // [var|varip] [tipo] nombre (= | :=) expr
  let j = 0, isVar = false;
  if (toks[j]?.t === 'id' && (toks[j].v === 'var' || toks[j].v === 'varip')) { isVar = true; j++; }
  while (toks[j]?.t === 'id' && TYPE_KW.has(toks[j].v) && toks[j + 1]?.t === 'id') j++;
  const nameTok = toks[j], opTok = toks[j + 1];
  if (nameTok?.t === 'id' && opTok?.t === 'op' && ['=', ':=', '+=', '-=', '*=', '/='].includes(opTok.v)) {
    if (nameTok.v.includes('.')) p.err(`nombre de variable inválido "${nameTok.v}"`);
    p.p = j + 2;
    let expr = parseExprAt(p);
    if (opTok.v === '=') return { kind: 'decl', name: nameTok.v, isVar, expr, line };
    if (isVar) p.err('"var" solo admite "=" en la declaración');
    if (opTok.v !== ':=') expr = { k: 'bin', op: opTok.v[0], a: { k: 'id', name: nameTok.v }, b: expr };
    return { kind: 'assign', name: nameTok.v, expr, line };
  }
  if (isVar) p.err('se esperaba una declaración después de "var"');
  return { kind: 'expr', expr: parseExprAt(p), line };
}

export function parseProgram(code: string): Program {
  const versionMatch = /\/\/@version=(\d+)/.exec(code);
  if (!versionMatch) throw new PineSyntaxError('Falta la directiva //@version=5');
  const version = parseInt(versionMatch[1], 10);
  if (version < 5 || version > 6) throw new PineSyntaxError(`Versión ${version} no soportada: usa //@version=5 (o 6)`);

  const lines = logicalLines(code);
  let count = 0;
  let pos = 0;

  function block(indent: number, depth: number): Stmt[] {
    if (depth > LIMITS.maxBlockDepth) throw new PineSyntaxError(`Línea ${lines[pos]?.line ?? '?'}: demasiados bloques anidados`);
    const out: Stmt[] = [];
    while (pos < lines.length) {
      const L = lines[pos];
      if (L.indent < indent) break;
      if (L.indent > indent) throw new PineSyntaxError(`Línea ${L.line}: sangría inesperada`);
      if (++count > LIMITS.maxStatements) throw new PineSyntaxError(`Demasiadas sentencias (máx. ${LIMITS.maxStatements})`);
      const toks = tokenize(L.text, L.line);
      pos++;
      if (toks[0]?.t === 'id' && toks[0].v === 'else') throw new PineSyntaxError(`Línea ${L.line}: "else" sin "if"`);
      if (toks[0]?.t === 'id' && toks[0].v === 'if') {
        out.push(ifStmt(toks.slice(1), L, depth));
      } else {
        out.push(parseSimple(toks, L.line));
      }
    }
    return out;
  }

  function body(header: LLine, depth: number): Stmt[] {
    const next = lines[pos];
    if (!next || next.indent <= header.indent) throw new PineSyntaxError(`Línea ${header.line}: bloque vacío (las líneas del bloque van con sangría)`);
    return block(next.indent, depth + 1);
  }

  function ifStmt(condToks: Tok[], L: LLine, depth: number): Stmt {
    if (!condToks.length) throw new PineSyntaxError(`Línea ${L.line}: falta la condición del if`);
    const cond = parseExprAt(new Parser(condToks, L.line));
    const then = body(L, depth);
    let els: Stmt[] = [];
    const n = lines[pos];
    if (n && n.indent === L.indent && /^else\b/.test(n.text)) {
      const toks = tokenize(n.text, n.line);
      pos++;
      if (toks[1]?.t === 'id' && toks[1].v === 'if') els = [ifStmt(toks.slice(2), n, depth)];
      else if (toks.length === 1) els = body(n, depth);
      else throw new PineSyntaxError(`Línea ${n.line}: sintaxis de else no soportada`);
    }
    return { kind: 'if', cond, then, else: els, line: L.line };
  }

  const firstIndent = lines[0]?.indent ?? 0;
  const bodyStmts = block(firstIndent, 0);
  if (pos < lines.length) throw new PineSyntaxError(`Línea ${lines[pos].line}: sangría inesperada`);
  return { version, body: bodyStmts };
}
