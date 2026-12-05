import { rng } from "@academic-benchmark/content/browser";
import { plotFunction } from "@academic-benchmark/engine";
import type { Challenge, Feedback, Lab } from "../types.ts";
import { defaults, FAMILIES, num, type FamilyId, type Params } from "./families.ts";

export * from "./families.ts";

export type Point = [number, number];

export interface Viewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** Grid and label spacing in world units (default 1). */
  step?: number;
  /** Vertical grid spacing when it differs from `step`. */
  stepY?: number;
}

/**
 * What the student sees and shapes. `mode` says how it's judged:
 * - match: make your curve lie on the dashed target curve
 * - points: pass through every marked point (no target curve shown)
 * - tangent: make the line touch `base` at x = `at` with the same slope
 * - rule: read the graph and type its equation
 */
export interface GraphInstance {
  mode: "match" | "points" | "tangent" | "rule";
  seed: number;
  goal: string;
  family: FamilyId;
  target: Params;
  /** Where the student's sliders start (not used for `rule`). */
  start: Params;
  points: Point[];
  view: Viewport;
  /** A fixed curve drawn for reference (tangent mode). */
  base?: { family: FamilyId; params: Params };
  at?: number;
}

export type GraphResponse = { params: Params } | { text: string };

const VIEW: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const TRIG_VIEW: Viewport = { xMin: -7, xMax: 7, yMin: -6, yMax: 6 };

/** Pick from a list with the seeded generator. */
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const range = (lo: number, hi: number, step = 1) => Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
const nonzero = (xs: number[]) => xs.filter((x) => x !== 0);

/** Draw until `ok` holds; seeds are deterministic so this always ends the same way. */
function until<T>(r: () => number, make: (r: () => number) => T, ok: (v: T) => boolean): T {
  for (let i = 0; i < 200; i++) {
    const v = make(r);
    if (ok(v)) return v;
  }
  throw new Error("generator could not satisfy its constraints");
}

const inView = (v: Viewport, [x, y]: Point, pad = 1) => x >= v.xMin + pad && x <= v.xMax - pad && y >= v.yMin + pad && y <= v.yMax - pad;

/** Integer x positions across the view, for sampling curves. */
function samples(v: Viewport, n = 81): number[] {
  return Array.from({ length: n }, (_, i) => v.xMin + ((v.xMax - v.xMin) * i) / (n - 1));
}

const tol = (y: number) => Math.max(0.05, 0.01 * Math.abs(y));

/**
 * Compare two functions where the target is on screen. `gap` is the worst
 * miss in tolerance units (≤ 1 passes); `matched` is the share of samples
 * within tolerance; `at` is a nice x (whole number if possible) to point to.
 */
function compare(v: Viewport, want: (x: number) => number, got: (x: number) => number) {
  let gap = 0;
  let worst = { d: 0, x: 0 };
  let worstWhole = { d: 0, x: 0 };
  let compared = 0;
  let matched = 0;
  for (const x of samples(v)) {
    const t = want(x);
    if (!Number.isFinite(t) || t < v.yMin || t > v.yMax) continue;
    const g = got(x);
    const d = Number.isFinite(g) ? Math.abs(g - t) / tol(t) : Infinity;
    compared++;
    if (d <= 1) matched++;
    gap = Math.max(gap, d);
    if (d > worst.d) worst = { d, x };
    if (Number.isInteger(Math.round(x * 1000) / 1000) && d > worstWhole.d) worstWhole = { d, x: Math.round(x) };
  }
  // Point to a whole-number x when one misses too: easier to read off the grid.
  const at = worstWhole.d > 1 ? worstWhole.x : Math.round(worst.x * 100) / 100;
  return { gap, at, compared, matched: compared ? matched / compared : 0 };
}

function studentFn(inst: GraphInstance, res: GraphResponse): ((x: number) => number) | undefined {
  if ("text" in res) return plotFunction(res.text);
  const fam = inst.mode === "tangent" ? FAMILIES.linear : FAMILIES[inst.family];
  return (x) => fam.f(res.params, x);
}

export function targetFn(inst: GraphInstance): (x: number) => number {
  const fam = inst.mode === "tangent" ? FAMILIES.linear : FAMILIES[inst.family];
  return (x) => fam.f(inst.target, x);
}

/** The target equation in LaTeX, shown after an attempt. */
export function targetLatex(inst: GraphInstance): string {
  return (inst.mode === "tangent" ? FAMILIES.linear : FAMILIES[inst.family]).latex(inst.target);
}

function checkGraph(inst: GraphInstance, res: GraphResponse): Feedback {
  const g = studentFn(inst, res);
  if (!g) return { correct: false, unreadable: true, message: "That couldn't be read as a function of x. Try something like 2(x - 1)^2 + 3." };
  const t = targetFn(inst);

  if (inst.mode === "points") {
    const misses = inst.points.filter(([x, y]) => !(Math.abs(g(x) - y) <= tol(y)));
    if (!misses.length) return { correct: true, message: `Your curve passes through all ${inst.points.length} points.` };
    const [x, y] = misses[0]!;
    return { correct: false, message: `Misses ${misses.length} of ${inst.points.length} points. At x = ${num(x)} you're at ${num(g(x))}, the point is at ${num(y)}.` };
  }

  if (inst.mode === "tangent") {
    const x0 = inst.at!;
    const base = FAMILIES[inst.base!.family];
    const fx = base.f(inst.base!.params, x0);
    const touches = Math.abs(g(x0) - fx) <= tol(fx);
    const slope = g(x0 + 1) - g(x0);
    const want = inst.target.m!;
    const sameSlope = Math.abs(slope - want) <= 0.01;
    if (touches && sameSlope) return { correct: true, message: `Tangent at x = ${num(x0)}: it touches the curve with slope ${num(want)}.` };
    if (touches) return { correct: false, message: `Your line touches the curve at x = ${num(x0)}, but it crosses it. The slope there is ${num(want)}, yours is ${num(slope)}.` };
    if (sameSlope) return { correct: false, message: `Right slope, but the line doesn't touch the curve at x = ${num(x0)}.` };
    return { correct: false, message: `The line should touch the curve at (${num(x0)}, ${num(fx)}) and match its slope there.` };
  }

  const { gap, at, compared, matched } = compare(inst.view, t, g);
  if (compared < 3) return { correct: false, message: "The target isn't visible in this window." };
  if (gap <= 1) return { correct: true, message: "Your curve lies right on the target." };
  const where = Number.isFinite(g(at)) ? `At x = ${num(at)} yours is at ${num(g(at))} and the target is at ${num(t(at))}.` : `Yours isn't defined at x = ${num(at)}.`;
  return { correct: false, message: matched >= 0.5 ? `Close: most of it lines up. ${where}` : where };
}

type GraphChallenge = Challenge<GraphInstance, GraphResponse>;

/** Shared shape: a family, how the target is drawn, and how it's judged. */
function challenge(
  c: Omit<GraphChallenge, "check" | "generate" | "hints"> & {
    make: (r: () => number, seed: number) => GraphInstance;
    hints: GraphChallenge["hints"];
  },
): GraphChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkGraph };
}

const linearTarget = (r: () => number) => ({ m: pick(r, nonzero(range(-3, 3, 0.5))), b: pick(r, range(-6, 6)) });

export const graphingChallenges: GraphChallenge[] = [
  challenge({
    id: "line-match",
    version: 1,
    title: "Match the line",
    skills: ["alg.linear-equations", { id: "alg.functions", weight: 0.5 }],
    rating: 1150,
    make: (r, seed) => ({
      mode: "match",
      seed,
      goal: "Set the slope and intercept so your line lies on the dashed one.",
      family: "linear",
      target: linearTarget(r),
      start: defaults("linear"),
      points: [],
      view: VIEW,
    }),
    hints: (i) => [
      "b is where the line crosses the y-axis (x = 0).",
      `Slope is rise over run: from x = 0 to x = 1 the dashed line changes by ${num(i.target.m!)}.`,
    ],
  }),
  challenge({
    id: "line-through-points",
    version: 1,
    title: "Line through two points",
    skills: ["alg.linear-equations", { id: "alg.functions", weight: 0.5 }],
    rating: 1300,
    make: (r, seed) => {
      const { target, points } = until(
        r,
        (r) => {
          const target = linearTarget(r);
          const xs = [pick(r, range(-7, -1)), pick(r, range(1, 7))];
          return { target, points: xs.map((x) => [x, target.m * x + target.b] as Point) };
        },
        (v) => v.points.every((p) => inView(VIEW, p)),
      );
      return { mode: "points", seed, goal: "Make a line that passes through both points.", family: "linear", target, start: defaults("linear"), points, view: VIEW };
    },
    hints: (i) => {
      const [[x1, y1], [x2, y2]] = i.points as [Point, Point];
      return [`Slope = (y₂ − y₁) / (x₂ − x₁) = (${num(y2)} − ${num(y1)}) / (${num(x2)} − ${num(x1)}).`, "Once the slope is set, move b until the line hits one point; it'll hit both."];
    },
  }),
  challenge({
    id: "abs-match",
    version: 1,
    title: "Shift and stretch |x|",
    skills: ["alg.functions"],
    rating: 1250,
    make: (r, seed) => ({
      mode: "match",
      seed,
      goal: "Drag the corner and set the stretch so your V lies on the dashed one.",
      family: "absolute",
      target: { a: pick(r, nonzero(range(-3, 3, 0.5))), h: pick(r, range(-6, 6)), k: pick(r, range(-6, 6)) },
      start: defaults("absolute"),
      points: [],
      view: VIEW,
    }),
    hints: (i) => [`The corner of the V is the point (h, k): here (${num(i.target.h!)}, ${num(i.target.k!)}).`, "a is how far the graph rises (or falls) for each step right of the corner."],
  }),
  challenge({
    id: "parabola-match",
    version: 1,
    title: "Match the parabola",
    skills: ["alg.quadratics", { id: "alg.functions", weight: 0.5 }],
    rating: 1300,
    make: (r, seed) => ({
      mode: "match",
      seed,
      goal: "Drag the vertex and set a so your parabola lies on the dashed one.",
      family: "quadratic",
      target: { a: pick(r, [-2, -1, -0.5, 0.5, 1, 2]), h: pick(r, range(-5, 5)), k: pick(r, range(-6, 6)) },
      start: defaults("quadratic"),
      points: [],
      view: VIEW,
    }),
    hints: (i) => [`The vertex is (h, k): here (${num(i.target.h!)}, ${num(i.target.k!)}).`, "One step right of the vertex, the parabola has moved up (or down) by a."],
  }),
  challenge({
    id: "parabola-points",
    version: 1,
    title: "Parabola through three points",
    skills: ["alg.quadratics"],
    rating: 1450,
    make: (r, seed) => {
      const v = until(
        r,
        (r) => {
          const target = { a: pick(r, [-2, -1, -0.5, 0.5, 1, 2]), h: pick(r, range(-4, 4)), k: pick(r, range(-6, 6)) };
          const dx = pick(r, [1, 2, 3]);
          const xs = [target.h - dx, target.h, target.h + dx + pick(r, [0, 1])];
          return { target, points: xs.map((x) => [x, FAMILIES.quadratic.f(target, x)] as Point) };
        },
        (v) => v.points.every((p) => inView(VIEW, p)),
      );
      return { mode: "points", seed, goal: "Make a parabola that passes through all three points.", family: "quadratic", ...v, start: defaults("quadratic"), view: VIEW };
    },
    hints: (i) => [`One of the points is the vertex: (${num(i.target.h!)}, ${num(i.target.k!)}).`, "With the vertex set, use another point: a = (y − k) / (x − h)²."],
  }),
  challenge({
    id: "exponential-points",
    version: 1,
    title: "Growth and decay",
    skills: ["alg.exponents-logs", { id: "alg.functions", weight: 0.5 }],
    rating: 1450,
    make: (r, seed) => {
      const target = until(
        r,
        (r) => ({ a: pick(r, [1, 1.5, 2, 3, 4]), b: pick(r, [0.5, 1.5, 2, 2.5, 3]) }),
        (t) => [0, 1, 2].every((x) => FAMILIES.exponential.f(t, x) <= 9) && FAMILIES.exponential.f(t, -1) <= 9,
      );
      const points = [-1, 0, 1, 2].map((x) => [x, FAMILIES.exponential.f(target, x)] as Point);
      return { mode: "points", seed, goal: "Pass through all the points. Each step right multiplies y by the same factor.", family: "exponential", target, start: defaults("exponential"), points, view: VIEW };
    },
    hints: (i) => [`At x = 0, b^x = 1, so a is the y-intercept: ${num(i.target.a!)}.`, "b is the ratio between neighbouring points: y at x = 1 divided by y at x = 0."],
  }),
  challenge({
    id: "rule-from-graph",
    version: 2,
    title: "Name that graph",
    skills: ["alg.functions", { id: "alg.quadratics", weight: 0.5 }],
    rating: 1400,
    make: (r, seed) => {
      const family = pick(r, ["linear", "quadratic", "absolute"] as const);
      const target =
        family === "linear"
          ? linearTarget(r)
          : { a: pick(r, family === "quadratic" ? [-2, -1, -0.5, 0.5, 1, 2] : [-2, -1, 1, 2, 3]), h: pick(r, range(-5, 5)), k: pick(r, range(-6, 6)) };
      return { mode: "rule", seed, goal: "Type an equation for the dashed graph. Yours is drawn when you check.", family, target, start: {}, points: [], view: VIEW };
    },
    hints: (i) => [
      `It's a ${FAMILIES[i.family].label.toLowerCase()}: ${FAMILIES[i.family].form}.`,
      i.family === "linear" ? `It crosses the y-axis at ${num(i.target.b!)}.` : `Its turning point is (${num(i.target.h!)}, ${num(i.target.k!)}).`,
    ],
  }),
  challenge({
    id: "sine-match",
    version: 2,
    title: "Tune the wave",
    skills: ["trig.graphs", { id: "alg.functions", weight: 0.5 }],
    rating: 1500,
    make: (r, seed) => ({
      mode: "match",
      seed,
      goal: "Set amplitude, frequency, shift and midline so your wave lies on the dashed one.",
      family: "sine",
      target: { A: pick(r, [1, 1.5, 2, 3]), B: pick(r, [0.5, 1, 2]), C: pick(r, range(-2, 2, 0.5)), D: pick(r, range(-2, 2)) },
      start: defaults("sine"),
      points: [],
      view: TRIG_VIEW,
    }),
    hints: (i) => [
      `The midline is y = ${num(i.target.D!)} and the wave reaches ${num(i.target.A!)} above and below it.`,
      `One full cycle takes 2π / B ≈ ${num((2 * Math.PI) / i.target.B!)} units.`,
    ],
  }),
  challenge({
    id: "tangent-line",
    version: 1,
    title: "Find the tangent",
    skills: ["calc1.power-rule", { id: "alg.linear-equations", weight: 0.5 }],
    rating: 1550,
    make: (r, seed) => {
      const v = until(
        r,
        (r) => {
          const base = { a: pick(r, [-1, -0.5, 0.5, 1]), h: pick(r, range(-3, 3)), k: pick(r, range(-5, 5)) };
          const at = pick(r, range(-4, 4));
          const m = 2 * base.a * (at - base.h);
          const fx = FAMILIES.quadratic.f(base, at);
          return { base, at, target: { m, b: fx - m * at }, fx };
        },
        (v) => v.target.m !== 0 && Math.abs(v.target.m) <= 5 && Math.abs(v.target.b) <= 10 && inView(VIEW, [v.at, v.fx], 2),
      );
      return {
        mode: "tangent",
        seed,
        goal: `Make the line tangent to the curve at x = ${num(v.at)}: touching it there, with the same slope.`,
        family: "quadratic",
        target: v.target,
        start: defaults("linear"),
        points: [[v.at, v.fx]],
        view: VIEW,
        base: { family: "quadratic", params: v.base },
        at: v.at,
      };
    },
    hints: (i) => {
      const p = i.base!.params;
      return [
        `The curve is y = a(x − h)² + k with a = ${num(p.a!)}, h = ${num(p.h!)}, k = ${num(p.k!)}. Its derivative is 2a(x − h).`,
        `So the slope at x = ${num(i.at!)} is ${num(i.target.m!)}. Then slide b until the line touches the curve.`,
      ];
    },
  }),
];

export const graphingLab: Lab<GraphInstance, GraphResponse> = {
  id: "graphing",
  name: "Graphing lab",
  subject: "math",
  reasoning: "graphical",
  summary: "Shape functions with sliders and handles to hit targets: lines, parabolas, waves and tangents.",
  challenges: graphingChallenges,
};
