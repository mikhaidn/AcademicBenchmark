import { ComputeEngine, compile, type Expression as BoxedExpression } from "@cortex-js/compute-engine";
import type { Instance } from "@academic-benchmark/content/browser";

const ce = new ComputeEngine();

const FUNCS = ["arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "sin", "cos", "tan", "sec", "csc", "cot", "ln", "log", "exp", "sqrt"];

/**
 * Turn what a student types into LaTeX the parser understands:
 * `6x cos(3x^2+1)` → `6x\cos(3x^2+1)`, `sqrt(x)` → `\sqrt{x}`, `*` → `\cdot`.
 * Input that is already LaTeX passes through unchanged.
 */
export function normalizeInput(raw: string): string {
  let s = raw.trim().replace(/[−–]/g, "-").replace(/×|·/g, "*").replace(/÷/g, "/");
  s = s.replace(/²/g, "^2").replace(/³/g, "^3").replace(/π/g, "\\pi ").replace(/√/g, "sqrt");
  s = s.replace(/(?<![\\a-zA-Z])pi(?![a-zA-Z])/g, "\\pi ");
  // bare function names → LaTeX commands (skip ones already escaped)
  s = s.replace(new RegExp(`(?<![\\\\a-zA-Z])(${FUNCS.join("|")})`, "g"), "\\$1");
  // \sqrt(...) → \sqrt{...} for a simple parenthesized argument
  s = s.replace(/\\sqrt\s*\(([^()]*)\)/g, "\\sqrt{$1}");
  s = s.replace(/\\sqrt\s*(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt{$1}");
  s = s.replace(/\*/g, "\\cdot ");
  // a/b with simple operands → \frac{a}{b}, so "3/2" parses as a rational
  s = s.replace(/(?<![\w}])(-?\d+)\s*\/\s*(\d+)(?![\w{])/g, "\\frac{$1}{$2}");
  return s;
}

function parse(latex: string): BoxedExpression | undefined {
  if (!latex.trim()) return undefined;
  const e = ce.parse(latex);
  return e.isValid ? e : undefined;
}

function numeric(e: BoxedExpression, subs: Record<string, number> = {}): number {
  const v = (Object.keys(subs).length ? e.subs(subs) : e).N();
  const re = v.re;
  const im = v.im;
  if (typeof re !== "number" || !Number.isFinite(re)) return NaN;
  if (typeof im === "number" && Math.abs(im) > 1e-9) return NaN;
  return re;
}

const close = (a: number, b: number, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

/** A typed decimal with 2+ places is accepted to within rounding of its last digits. */
function roundingTolerance(raw: string): number {
  const m = /\.(\d+)/.exec(raw);
  return m && m[1]!.length >= 2 ? 0.006 : 0;
}

/** Free variables, from the parsed expression's symbols (constants like Pi excluded). */
function variables(e: BoxedExpression): string[] {
  return (e.unknowns ?? []).filter((s: string) => /^[a-zA-Z]$/.test(s));
}

/** Deterministic sample points so a check never flips between runs. */
const POINTS = [0.37, -1.21, 1.73, 2.41, -0.58, 0.91];

export function expressionsEquivalent(expectedLatex: string, givenLatex: string): boolean {
  const a = parse(expectedLatex);
  const b = parse(givenLatex);
  if (!a || !b) return false;
  const vars = [...new Set([...variables(a), ...variables(b)])];
  let compared = 0;
  for (let i = 0; i < POINTS.length; i++) {
    const subs = Object.fromEntries(vars.map((v, j) => [v, POINTS[(i + j) % POINTS.length]!]));
    const x = numeric(a, subs);
    if (Number.isNaN(x)) continue; // outside the expected answer's domain
    const y = numeric(b, subs);
    if (!close(x, y)) return false;
    compared++;
  }
  return compared >= 3;
}

function numbersIn(latex: string): number[] | undefined {
  const parts = latex.split(/,|;|\\text\{\s*and\s*\}|\band\b/).map((p) => p.trim()).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    // tolerate "x = 3" or "x=3"
    const e = parse(p.replace(/^[a-zA-Z]\s*=\s*/, ""));
    if (!e) return undefined;
    const n = numeric(e);
    if (Number.isNaN(n)) return undefined;
    out.push(n);
  }
  return out;
}

export interface CheckResult {
  correct: boolean;
  /** Set when the input could not be read at all, so the UI can ask again without penalty. */
  unreadable?: boolean;
}

/** Grade a response. `response` is typed text (any kind) or the chosen index (choice). */
export function checkAnswer(instance: Instance, response: string | number | number[]): CheckResult {
  if (instance.kind === "multi") {
    const picked = Array.isArray(response) ? [...response].sort((a, b) => a - b) : [];
    const want = instance.correctIndices ?? [];
    if (picked.length !== want.length) return { correct: false, unreadable: true };
    return { correct: picked.every((v, i) => v === want[i]) };
  }
  if (Array.isArray(response)) return { correct: false, unreadable: true };
  const rel = Math.max(instance.tolerance ?? 1e-6, roundingTolerance(String(response)) * (instance.kind === "expression" ? 0 : 1), 1e-6);
  switch (instance.kind) {
    case "choice":
      return { correct: Number(response) === instance.correctIndex };
    case "number": {
      const given = numbersIn(normalizeInput(String(response)));
      const expected = numbersIn(instance.answerLatex);
      if (!given || given.length !== 1) return { correct: false, unreadable: true };
      return { correct: !!expected && close(expected[0]!, given[0]!, rel) };
    }
    case "set": {
      const given = numbersIn(normalizeInput(String(response)));
      const expected = numbersIn(instance.answerLatex);
      if (!given) return { correct: false, unreadable: true };
      if (!expected || given.length !== expected.length) return { correct: false };
      const sort = (xs: number[]) => [...xs].sort((p, q) => p - q);
      const [g, e] = [sort(given), sort(expected)];
      return { correct: g.every((v, i) => close(v, e[i]!, rel)) };
    }
    case "expression": {
      const input = normalizeInput(String(response).replace(/^\s*(y'|dy\/dx|f'\(x\))\s*=\s*/i, ""));
      if (!parse(input)) return { correct: false, unreadable: true };
      return { correct: expressionsEquivalent(instance.answerLatex, input) };
    }
  }
  return { correct: false };
}

/** LaTeX preview of what the student typed, for live rendering under the input. */
export function previewInput(raw: string): string | undefined {
  const s = normalizeInput(raw);
  return parse(s) ? s : undefined;
}

// A separate engine where x is declared real, so expressions like |x| compile
// to plain JavaScript instead of falling back to the (slow, noisy) interpreter.
const plotCe = new ComputeEngine();
plotCe.declare("x", "real");

/**
 * Compile what a student typed (`y = 2sin(x) + 1`, `|x-3|`, ...) into a fast
 * one-variable function for plotting and numeric checks. Returns undefined when
 * it can't be read or uses a variable other than x.
 */
export function plotFunction(raw: string): ((x: number) => number) | undefined {
  const src = normalizeInput(raw.replace(/^\s*(y|f\(x\))\s*=\s*/i, ""));
  if (!src) return undefined;
  const e = plotCe.parse(src);
  if (!e.isValid) return undefined;
  if (variables(e).some((v) => v !== "x")) return undefined;
  try {
    const c = compile(e) as { success?: boolean; run?: (vars: Record<string, number>) => unknown };
    const run = c.run;
    if (!run) return undefined;
    return (x: number) => {
      const v = run({ x });
      return typeof v === "number" ? v : NaN;
    };
  } catch {
    return undefined;
  }
}
