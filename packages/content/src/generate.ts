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
  instruction: string;
  promptLatex: string;
  answerLatex: string;
  hints: string[];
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

export function generate(t: Template, seed: number): Instance {
  const values = sampleValues(t, seed);
  return {
    templateId: t.id,
    templateVersion: t.version,
    seed,
    values,
    instruction: t.instruction,
    promptLatex: tidy(fill(t.prompt, values)),
    answerLatex: tidy(fill(t.answer.latex, values)),
    hints: t.hints.map((h) => tidy(fill(h, values))),
  };
}

/** Cosmetic clean-up of generated LaTeX: `+ -3` → `- 3`, `1x` → `x`, `x^{1}` → `x`. */
export function tidy(latex: string): string {
  return latex
    .replace(/\+\s*-/g, "- ")
    .replace(/-\s*-/g, "+ ")
    .replace(/(^|[^0-9.])1([a-z\\])/g, "$1$2")
    .replace(/\^\{1\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
