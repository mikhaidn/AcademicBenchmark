/**
 * A tiny, safe arithmetic evaluator for template params, derived values,
 * constraints and `{...}` placeholders. No property access, no calls except a
 * fixed whitelist, so content authors (and LLMs) cannot run arbitrary code.
 *
 * Grammar: comparison/logic over + - * / % ^, unary -, parentheses, numbers,
 * identifiers, and calls to: abs, min, max, gcd, sqrt, floor, ceil, round.
 */

type Token =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: string };

const OPS = ["==", "!=", "<=", ">=", "&&", "||", "<", ">", "+", "-", "*", "/", "%", "^", "(", ")", ",", "!"];

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+/.exec(src.slice(i))!;
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const m = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0] });
      i += m[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new Error(`Unexpected '${c}' in expression: ${src}`);
    out.push({ t: "op", v: op });
    i += op.length;
  }
  return out;
}

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

const FUNCS: Record<string, (...xs: number[]) => number> = {
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  sqrt: Math.sqrt,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  gcd,
};

export type Scope = Record<string, number>;

export function evaluate(src: string, scope: Scope): number {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => { const t = peek(); return t?.t === "op" && t.v === v; };
  const expect = (v: string) => {
    if (!isOp(v)) throw new Error(`Expected '${v}' in expression: ${src}`);
    p++;
  };

  // Precedence climbing, lowest first.
  const levels: string[][] = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"]];

  const binary = (lvl: number): number => {
    if (lvl === levels.length) return unary();
    let left = binary(lvl + 1);
    for (;;) {
      const t = peek();
      if (t?.t !== "op" || !levels[lvl]!.includes(t.v)) return left;
      p++;
      const right = binary(lvl + 1);
      left = apply(t.v, left, right);
    }
  };

  const unary = (): number => {
    if (isOp("-")) { p++; return -unary(); }
    if (isOp("!")) { p++; return unary() ? 0 : 1; }
    return power();
  };

  // ^ is right-associative and binds tighter than unary minus on its left.
  const power = (): number => {
    const base = primary();
    if (isOp("^")) { p++; return base ** unary(); }
    return base;
  };

  const primary = (): number => {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression: ${src}`);
    p++;
    if (t.t === "num") return t.v;
    if (t.t === "id") {
      if (isOp("(")) {
        const fn = Object.hasOwn(FUNCS, t.v) ? FUNCS[t.v] : undefined;
        if (!fn) throw new Error(`Unknown function '${t.v}' in expression: ${src}`);
        p++;
        const args: number[] = [];
        if (!isOp(")")) {
          args.push(binary(0));
          while (isOp(",")) { p++; args.push(binary(0)); }
        }
        expect(")");
        return fn(...args);
      }
      if (!Object.hasOwn(scope, t.v)) throw new Error(`Unknown name '${t.v}' in expression: ${src}`);
      return scope[t.v]!;
    }
    if (t.v === "(") {
      const v = binary(0);
      expect(")");
      return v;
    }
    throw new Error(`Unexpected '${t.v}' in expression: ${src}`);
  };

  const v = binary(0);
  if (p !== toks.length) throw new Error(`Trailing input in expression: ${src}`);
  return v;
}

function apply(op: string, a: number, b: number): number {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return a / b;
    case "%": return a % b;
    case "<": return +(a < b);
    case ">": return +(a > b);
    case "<=": return +(a <= b);
    case ">=": return +(a >= b);
    case "==": return +(a === b);
    case "!=": return +(a !== b);
    case "&&": return +(!!a && !!b);
    case "||": return +(!!a || !!b);
  }
  throw new Error(`Unknown operator ${op}`);
}

/** Names an expression reads, for static validation of templates. */
export function namesIn(src: string): string[] {
  const toks = tokenize(src);
  return toks
    .filter((t, i) => t.t === "id" && !(toks[i + 1]?.t === "op" && toks[i + 1]!.v === "("))
    .map((t) => t.v as string);
}
