import { evaluate, type Scope } from "./expr.ts";
import type { Template } from "./schema.ts";

/** mulberry32: small, fast, deterministic. Same seed, same puzzle, forever. */
export function rng(seed: number): () => number {
  // Scramble the seed first (murmur3 finalizer) so nearby seeds diverge immediately.
  let a = seed >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  a = (a ^ (a >>> 16)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Instance {
  templateId: string;
  templateVersion: number;
  seed: number;
  values: Scope;
  /** The word-bank row used, if the template has variants. */
  variant?: Record<string, string>;
  format: "latex" | "text";
  kind: Template["answer"]["kind"];
  instruction: string;
  passage?: string;
  /** Code listing, whitespace preserved. */
  code?: string;
  promptLatex: string;
  /** Canonical answer. For `choice`, the correct choice's text. */
  answerLatex: string;
  /** Shuffled choices, for `choice` answers. */
  choices?: string[];
  correctIndex?: number;
  /** For `multi`: indices of every correct choice, ascending. */
  correctIndices?: number[];
  /** Accepted relative error for numeric answers. */
  tolerance?: number;
  hints: string[];
  /** Worked solution steps, filled; `$...$` marks inline math. */
  solution?: string[];
  /** For `choice`: feedback for each shown choice (same order as `choices`). */
  choiceFeedback?: string[];
}

const MAX_TRIES = 1000;

export function sampleValues(t: Template, seed: number): Scope {
  const rand = rng(seed);
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const scope: Scope = {};
    for (const [name, p] of Object.entries(t.params)) {
      if ("int" in p) {
        const [lo, hi] = p.int;
        scope[name] = lo + Math.floor(rand() * (hi - lo + 1));
      } else {
        scope[name] = p.choice[Math.floor(rand() * p.choice.length)]!;
      }
    }
    for (const [name, expr] of Object.entries(t.derived)) {
      scope[name] = evaluate(expr, scope);
    }
    if (t.constraints.every((c) => evaluate(c, scope))) return scope;
  }
  throw new Error(`${t.id}@${t.version}: no values satisfy constraints after ${MAX_TRIES} tries`);
}

/** Format a number for LaTeX: integers plain, others to 4 significant places. */
function fmt(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`Non-finite value ${n}`);
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(4)));
}

/** Replace `{expr}` placeholders. `{{` and `}}` stay as literal LaTeX braces. */
export function fill(text: string, scope: Scope): string {
  return text.replace(/\{\{|\}\}|\{([^{}]+)\}/g, (m, expr?: string) => {
    if (m === "{{") return "{";
    if (m === "}}") return "}";
    return fmt(evaluate(expr!, scope));
  });
}

/** Replace `[[field]]` with the chosen word-bank row's values. */
export function fillVariant(text: string, row: Record<string, string> | undefined): string {
  return text.replace(/\[\[([a-z][a-z0-9_]*)\]\]/gi, (_, name: string) => {
    const v = row?.[name];
    if (v === undefined) throw new Error(`Unknown variant field '${name}'`);
    return v;
  });
}

/**
 * Variant choice and option shuffling use their own stream, derived from the
 * seed, so they never disturb param sampling: adding them changed no existing puzzle.
 */
const sideStream = (seed: number) => rng((seed ^ 0x9e3779b9) >>> 0);

export function generate(t: Template, seed: number): Instance {
  const values = sampleValues(t, seed);
  const side = sideStream(seed);
  const variant = t.variants ? t.variants[Math.floor(side() * t.variants.length)] : undefined;
  const format = t.format ?? "latex";
  const render = (text: string) => {
    // Placeholders first, then the word bank, so variant values may contain LaTeX braces.
    const filled = fillVariant(fill(text, values), variant);
    return format === "latex" ? tidy(filled) : filled.trim();
  };

  let choices: string[] | undefined;
  let correctIndex: number | undefined;
  let correctIndices: number[] | undefined;
  let choiceFeedback: string[] | undefined;
  let answerLatex: string;
  if (t.answer.kind === "choice" || t.answer.kind === "multi") {
    const rendered = t.answer.choices!.map(render);
    if (new Set(rendered).size !== rendered.length)
      throw new Error(`duplicate choices for seed ${seed}: ${rendered.join(" | ")}`);
    const order = rendered.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(side() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    choices = order.map((i) => rendered[i]!);
    if (t.answer.feedback) choiceFeedback = order.map((i) => fillVariant(fill(t.answer.feedback![i]!, values), variant).trim());
    if (t.answer.kind === "multi") {
      const n = t.answer.correct_count ?? 2;
      if (n >= rendered.length) throw new Error("multi needs more choices than correct answers");
      correctIndices = order.map((orig, pos) => (orig < n ? pos : -1)).filter((p) => p >= 0);
      answerLatex = rendered.slice(0, n).join(", ");
    } else {
      correctIndex = order.indexOf(0);
      answerLatex = rendered[0]!;
    }
  } else {
    answerLatex = render(t.answer.latex!);
  }

  return {
    templateId: t.id,
    templateVersion: t.version,
    seed,
    values,
    ...(variant ? { variant } : {}),
    format,
    kind: t.answer.kind,
    instruction: render(t.instruction),
    ...(t.passage ? { passage: fillVariant(t.passage, variant).trim() } : {}),
    ...(t.code ? { code: fillVariant(fill(t.code, values), variant).replace(/\s+$/, "") } : {}),
    promptLatex: render(t.prompt),
    answerLatex,
    ...(choices ? { choices } : {}),
    ...(correctIndex !== undefined ? { correctIndex } : {}),
    ...(correctIndices ? { correctIndices } : {}),
    ...(t.answer.tolerance ? { tolerance: t.answer.tolerance } : {}),
    hints: t.hints.map(render),
    ...(t.solution ? { solution: t.solution.map((step) => tidyMath(fillVariant(fill(step, values), variant).trim())) } : {}),
    ...(choiceFeedback ? { choiceFeedback } : {}),
  };
}

/** Tidy each `$...$` math segment of prose (a `$` before a digit is money, left alone). */
export function tidyMath(text: string): string {
  return text.replace(/\$(?![\d.])([^$]+)\$/g, (_, m: string) => `$ ${tidy(m)} $`);
}

/** Cosmetic clean-up of generated LaTeX: `+ -3` → `- 3`, `1x` → `x`, `x^{1}` → `x`. */
export function tidy(latex: string): string {
  return latex
    .replace(/\\frac\{(-?\d+)\}\{1\}/g, "$1")
    .replace(/\\frac\{-(\d+)\}\{(\d+)\}/g, "-\\frac{$1}{$2}")
    .replace(/\+\s*-/g, "- ")
    .replace(/-\s*-/g, "+ ")
    .replace(/(^|[^0-9.])1([a-z]|\\(?:sin|cos|tan|sec|csc|cot|ln|log|pi)(?![a-zA-Z]))/g, "$1$2")
    .replace(/([a-zA-Z)])\^\{1\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
