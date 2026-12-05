import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback } from "../types.ts";

/**
 * Shared shape for the "predict, then run it" engineering labs (circuits,
 * mechanics, thermo, kinetics). Each instance carries a scene that a lab
 * specific renderer draws, plus a few questions the student must commit to.
 * The simulation runs in `generate` with a real solver (nodal analysis,
 * stiffness method, finite differences, stochastic kinetics), so the scene
 * already holds what will happen; the bench only reveals it after the commit.
 */

interface QuestionBase {
  id: string;
  /** The question as the student reads it. */
  prompt: string;
  /** Short name used in feedback, e.g. "Bulb B". */
  label: string;
}

export interface ChoiceQuestion extends QuestionBase {
  kind: "choice";
  options: { id: string; label: string }[];
  answer: string;
}

export interface NumberQuestion extends QuestionBase {
  kind: "number";
  unit: string;
  answer: number;
  /** Absolute tolerance. Generous on purpose: these are estimates, not calculations. */
  tolerance: number;
}

/** Rank items by a measured value; ties are allowed and must be ranked equal. */
export interface RankQuestion extends QuestionBase {
  kind: "rank";
  items: { id: string; label: string }[];
  /** The measured value per item, same order as items. Rank 1 is the largest. */
  values: number[];
  /** What a bigger value means, e.g. "brighter". */
  more: string;
}

/** Fill cells on a grid (a sketch). Cells are column-major, row 0 at the bottom. */
export interface GridQuestion extends QuestionBase {
  kind: "grid";
  cols: number;
  rows: number;
  /** "1"/"0" per cell, column by column, bottom to top. */
  answer: string;
}

export type Question = ChoiceQuestion | NumberQuestion | RankQuestion | GridQuestion;

export const gridKey = (cols: number, rows: number, filled: (c: number, r: number) => boolean) =>
  Array.from({ length: cols * rows }, (_, k) => (filled(Math.floor(k / rows), k % rows) ? "1" : "0")).join("");

export interface PredictInstance<S = unknown> {
  seed: number;
  goal: string;
  scene: S;
  questions: Question[];
  /** One or two sentences shown after the run: the intuition to keep. */
  takeaway: string;
}

/** Answers keyed by question id; rank questions use `${question}.${item}`. */
export interface PredictResponse {
  answers: Record<string, string>;
}

export const emptyResponse = (): PredictResponse => ({ answers: {} });

/** Read a number out of what the student typed ("12.5", "12.5 °C", "≈ 12.5"). */
export function readNumber(text: string): number | undefined {
  const m = text.replace(/,/g, "").match(/-?\d+(\.\d+)?|-?\.\d+/);
  return m ? Number(m[0]) : undefined;
}

export const n2 = (v: number) => String(Math.round(v * 100) / 100);
export const n1 = (v: number) => String(Math.round(v * 10) / 10);

/** Two measured values count as a tie when they're within 1% of the larger one. */
export const tie = (a: number, b: number) => Math.abs(a - b) <= 0.01 * Math.max(Math.abs(a), Math.abs(b), 1e-9);

/** The ranks (1 = largest, ties equal) that a rank question expects. */
export function expectedRanks(q: RankQuestion): number[] {
  return q.values.map((v) => 1 + new Set(q.values.filter((w) => w > v && !tie(w, v)).map((w) => Math.round(w * 1e6))).size);
}

export interface Graded {
  id: string;
  correct: boolean;
  /** What actually happened, for the feedback line and the reveal. */
  actual: string;
  /** Set when this question has no usable answer yet. */
  missing?: string;
}

export function gradeQuestion(q: Question, answers: Record<string, string>): Graded {
  if (q.kind === "choice") {
    const got = answers[q.id];
    const actual = q.options.find((o) => o.id === q.answer)!.label;
    if (!got) return { id: q.id, correct: false, actual, missing: `Answer “${q.label}” first.` };
    return { id: q.id, correct: got === q.answer, actual };
  }
  if (q.kind === "number") {
    const actual = `${n2(q.answer)} ${q.unit}`.trim();
    const text = answers[q.id] ?? "";
    if (!text.trim()) return { id: q.id, correct: false, actual, missing: `Type your estimate for “${q.label}”.` };
    const got = readNumber(text);
    if (got === undefined) return { id: q.id, correct: false, actual, missing: `“${q.label}” needs a number, like 12.5.` };
    return { id: q.id, correct: Math.abs(got - q.answer) <= q.tolerance, actual };
  }
  if (q.kind === "grid") {
    const got = answers[q.id] ?? "";
    const actual = "the highlighted cells";
    if (!got.includes("1")) return { id: q.id, correct: false, actual, missing: `Shade your sketch for “${q.label}” first.` };
    return { id: q.id, correct: got === q.answer, actual };
  }
  const want = expectedRanks(q);
  const actual = q.items
    .map((it, i) => ({ it, r: want[i]! }))
    .sort((a, b) => a.r - b.r)
    .reduce<string[][]>((acc, { it, r }, i, all) => {
      if (i > 0 && all[i - 1]!.r === r) acc[acc.length - 1]!.push(it.label);
      else acc.push([it.label]);
      return acc;
    }, [])
    .map((g) => g.join(" = "))
    .join(" > ");
  const got = q.items.map((it) => Number(answers[`${q.id}.${it.id}`]));
  if (got.some((r) => !Number.isFinite(r) || r < 1)) return { id: q.id, correct: false, actual, missing: `Give every item a rank in “${q.label}”.` };
  // Pairwise: the order (and ties) must match; the exact numbers don't.
  let ok = true;
  for (let i = 0; i < got.length; i++)
    for (let j = i + 1; j < got.length; j++) {
      const truth = tie(q.values[i]!, q.values[j]!) ? 0 : Math.sign(q.values[j]! - q.values[i]!);
      if (Math.sign(got[i]! - got[j]!) !== truth) ok = false;
    }
  return { id: q.id, correct: ok, actual };
}

export function gradeAll(inst: PredictInstance, res: PredictResponse): { graded: Graded[]; feedback: Feedback } {
  const graded = inst.questions.map((q) => gradeQuestion(q, res.answers));
  const missing = graded.find((g) => g.missing);
  if (missing) return { graded, feedback: { correct: false, unreadable: true, message: missing.missing! } };
  const wrong = graded.filter((g) => !g.correct);
  if (!wrong.length) return { graded, feedback: { correct: true, message: `All ${graded.length === 1 ? "of it" : graded.length} right. ${inst.takeaway}` } };
  const lines = wrong.map((g) => {
    const q = inst.questions.find((x) => x.id === g.id)!;
    return `${q.label}: ${g.actual}`;
  });
  return {
    graded,
    feedback: { correct: false, message: `${graded.length - wrong.length} of ${graded.length} right. What happened: ${lines.join("; ")}. ${inst.takeaway}` },
  };
}

export const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

export function shuffle<T>(r: () => number, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export type PredictChallenge<S> = Challenge<PredictInstance<S>, PredictResponse>;

/** Build a challenge from a seeded maker; checking is shared. */
export function predictChallenge<S>(
  c: Omit<PredictChallenge<S>, "check" | "generate" | "hints"> & {
    make: (r: () => number, seed: number) => PredictInstance<S>;
    hints: (i: PredictInstance<S>) => (string | false | undefined)[];
  },
): PredictChallenge<S> {
  const { make, hints, ...rest } = c;
  return {
    ...rest,
    generate: (seed) => make(rng(seed), seed),
    check: (inst, res) => gradeAll(inst, res).feedback,
    hints: (i) => hints(i).filter((h): h is string => !!h),
  };
}

/** Ratio choices like ×¼ … ×8, labelled the way people say them. */
export function ratioLabel(x: number): string {
  if (x < 1) {
    const inv = Math.round(1 / x);
    if (Math.abs(1 / x - inv) < 1e-9) return `×${({ 2: "½", 4: "¼", 8: "⅛" } as Record<number, string>)[inv] ?? `1/${inv}`}`;
    return `×${n2(x)}`;
  }
  return `×${n2(x)}`;
}

export const ratioOptions = (xs: number[]) => xs.map((x) => ({ id: String(x), label: ratioLabel(x) }));
