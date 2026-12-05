/** Function families a student can shape with sliders or by dragging a handle. */

export type Params = Record<string, number>;

export interface ParamSpec {
  name: string;
  /** LaTeX symbol shown next to the slider. */
  symbol: string;
  min: number;
  max: number;
  step: number;
}

export interface Family {
  id: FamilyId;
  label: string;
  /** General form, e.g. `y = mx + b`. */
  form: string;
  params: ParamSpec[];
  f(p: Params, x: number): number;
  /** The specific equation for these params, tidied (no `1x`, no `+ -3`). */
  latex(p: Params): string;
  /** A point on the graph the student can drag; it sets these two params. */
  handle?: { x: string; y: string };
}

export type FamilyId = "linear" | "quadratic" | "absolute" | "exponential" | "sine";

/** Number for display: up to 2 decimals, no trailing zeros. */
export const num = (v: number) => String(Math.round(v * 100) / 100);

/** Coefficient in front of a symbol: 1 → "", -1 → "-", 2.5 → "2.5". */
const coef = (v: number) => (v === 1 ? "" : v === -1 ? "-" : num(v));
/** Signed constant term: 3 → " + 3", -3 → " - 3", 0 → "". */
const plus = (v: number) => (v === 0 ? "" : v > 0 ? ` + ${num(v)}` : ` - ${num(-v)}`);
/** `x - h` with the sign tidied, or just `x` when h is 0. */
const shifted = (h: number) => (h === 0 ? "x" : `x ${h > 0 ? "-" : "+"} ${num(Math.abs(h))}`);

export const FAMILIES: Record<FamilyId, Family> = {
  linear: {
    id: "linear",
    label: "Line",
    form: "y = mx + b",
    params: [
      { name: "m", symbol: "m", min: -5, max: 5, step: 0.5 },
      { name: "b", symbol: "b", min: -10, max: 10, step: 0.5 },
    ],
    f: (p, x) => p.m! * x + p.b!,
    latex: (p) => (p.m === 0 ? `y = ${num(p.b!)}` : `y = ${coef(p.m!)}x${plus(p.b!)}`),
    // Dragging the y-intercept moves b; slope stays on its slider.
  },
  quadratic: {
    id: "quadratic",
    label: "Parabola (vertex form)",
    form: "y = a(x - h)^2 + k",
    params: [
      { name: "a", symbol: "a", min: -3, max: 3, step: 0.25 },
      { name: "h", symbol: "h", min: -8, max: 8, step: 0.5 },
      { name: "k", symbol: "k", min: -10, max: 10, step: 0.5 },
    ],
    f: (p, x) => p.a! * (x - p.h!) ** 2 + p.k!,
    latex: (p) => {
      if (p.a === 0) return `y = ${num(p.k!)}`;
      const sq = p.h === 0 ? "x^2" : `(${shifted(p.h!)})^2`;
      return `y = ${coef(p.a!)}${sq}${plus(p.k!)}`;
    },
    handle: { x: "h", y: "k" },
  },
  absolute: {
    id: "absolute",
    label: "Absolute value",
    form: "y = a|x - h| + k",
    params: [
      { name: "a", symbol: "a", min: -4, max: 4, step: 0.5 },
      { name: "h", symbol: "h", min: -8, max: 8, step: 0.5 },
      { name: "k", symbol: "k", min: -10, max: 10, step: 0.5 },
    ],
    f: (p, x) => p.a! * Math.abs(x - p.h!) + p.k!,
    latex: (p) => (p.a === 0 ? `y = ${num(p.k!)}` : `y = ${coef(p.a!)}\\lvert ${shifted(p.h!)} \\rvert${plus(p.k!)}`),
    handle: { x: "h", y: "k" },
  },
  exponential: {
    id: "exponential",
    label: "Exponential",
    form: "y = a \\cdot b^{x}",
    params: [
      { name: "a", symbol: "a", min: 0.5, max: 6, step: 0.5 },
      { name: "b", symbol: "b", min: 0.25, max: 3, step: 0.25 },
    ],
    f: (p, x) => p.a! * p.b! ** x,
    latex: (p) => `y = ${p.a === 1 ? "" : `${num(p.a!)} \\cdot `}${num(p.b!)}^{x}`,
  },
  sine: {
    id: "sine",
    label: "Sinusoid",
    form: "y = A\\sin(B(x - C)) + D",
    params: [
      { name: "A", symbol: "A", min: -4, max: 4, step: 0.5 },
      { name: "B", symbol: "B", min: 0.5, max: 3, step: 0.5 },
      { name: "C", symbol: "C", min: -4, max: 4, step: 0.25 },
      { name: "D", symbol: "D", min: -4, max: 4, step: 0.5 },
    ],
    f: (p, x) => p.A! * Math.sin(p.B! * (x - p.C!)) + p.D!,
    latex: (p) => {
      if (p.A === 0) return `y = ${num(p.D!)}`;
      const inner = p.C === 0 ? (p.B === 1 ? "x" : `${num(p.B!)}x`) : p.B === 1 ? shifted(p.C!) : `${num(p.B!)}(${shifted(p.C!)})`;
      return `y = ${coef(p.A!)}\\sin(${inner})${plus(p.D!)}`;
    },
    handle: { x: "C", y: "D" },
  },
};

/** Snap a value onto a slider's grid and range. */
export function snap(spec: ParamSpec, v: number): number {
  const s = Math.round((v - spec.min) / spec.step) * spec.step + spec.min;
  return Math.min(spec.max, Math.max(spec.min, Math.round(s * 1000) / 1000));
}

/** Neutral starting params: a plain y = x, y = x², etc. */
export function defaults(id: FamilyId): Params {
  const base: Record<FamilyId, Params> = {
    linear: { m: 1, b: 0 },
    quadratic: { a: 1, h: 0, k: 0 },
    absolute: { a: 1, h: 0, k: 0 },
    exponential: { a: 1, b: 2 },
    sine: { A: 1, B: 1, C: 0, D: 0 },
  };
  return { ...base[id] };
}
