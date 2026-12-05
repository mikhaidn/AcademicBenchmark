import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback, Lab } from "../types.ts";
import type { Point, Viewport } from "../graphing/index.ts";

/**
 * The statistics lab: build and read data displays. Students build a
 * histogram or box plot from a raw list (nothing to copy from), judge
 * correlation in a scatter plot, and fit a trend line by eye. Grading is
 * exact for counts and five-number summaries, and tolerant for fitted lines.
 */

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

export function median(xs: number[]): number {
  const s = sorted(xs);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Min, Q1, median, Q3, max. Quartiles are medians of the lower and upper halves (median excluded when n is odd). */
export function fiveNumber(xs: number[]): [number, number, number, number, number] {
  const s = sorted(xs);
  const half = s.length >> 1;
  const lower = s.slice(0, half);
  const upper = s.slice(s.length % 2 ? half + 1 : half);
  return [s[0]!, median(lower), median(s), median(upper), s[s.length - 1]!];
}

/** Count of values in [lo + i*w, lo + (i+1)*w). */
export function binCounts(xs: number[], lo: number, w: number, n: number): number[] {
  const out = Array<number>(n).fill(0);
  for (const x of xs) {
    const i = Math.floor((x - lo) / w);
    if (i >= 0 && i < n) out[i]!++;
  }
  return out;
}

export function leastSquares(pts: Point[]): { m: number; b: number } {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const sxy = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0);
  const sxx = pts.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const m = sxy / sxx;
  return { m, b: my - m * mx };
}

export function correlation(pts: Point[]): number {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pts) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

export const CORRELATIONS = ["Strong positive", "Weak positive", "No clear relationship", "Weak negative", "Strong negative"] as const;
export type CorrelationLabel = (typeof CORRELATIONS)[number];

/** The label a given r earns. Weak means 0.3 ≤ |r| < 0.75, strong means |r| ≥ 0.75. */
export function labelFor(r: number): CorrelationLabel {
  if (r >= 0.75) return "Strong positive";
  if (r >= 0.3) return "Weak positive";
  if (r > -0.3) return "No clear relationship";
  if (r > -0.75) return "Weak negative";
  return "Strong negative";
}

export type StatsInstance = { seed: number; goal: string; view: Viewport } & (
  | { mode: "histogram"; data: number[]; lo: number; width: number; bins: number; context: string }
  | { mode: "boxplot"; data: number[]; context: string }
  | { mode: "correlation"; points: Point[]; answer: CorrelationLabel; axes: { x: string; y: string } }
  | { mode: "fit"; points: Point[]; axes: { x: string; y: string } }
);

export type StatsResponse = { heights: number[] } | { summary: number[] } | { choice?: CorrelationLabel } | { line: [Point, Point] };

const LABELS = ["minimum", "Q1", "median", "Q3", "maximum"];

/** How far a line's predictions stray from the least-squares line across the data, as a share of the y spread. */
export function fitGap(points: Point[], line: [Point, Point]): number {
  const [[x1, y1], [x2, y2]] = line;
  if (x1 === x2) return Infinity;
  const m = (y2 - y1) / (x2 - x1);
  const b = y1 - m * x1;
  const ls = leastSquares(points);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const spread = Math.max(...ys) - Math.min(...ys);
  const worst = Math.max(...[Math.min(...xs), Math.max(...xs)].map((x) => Math.abs(m * x + b - (ls.m * x + ls.b))));
  return worst / spread;
}

/** A fitted line passes if it stays within this share of the y spread of the least-squares line at both ends of the data. */
export const FIT_TOL = 0.12;

function checkStats(inst: StatsInstance, res: StatsResponse): Feedback {
  if (inst.mode === "histogram") {
    if (!("heights" in res)) return { correct: false, unreadable: true, message: "Drag the bars to set each count." };
    const want = binCounts(inst.data, inst.lo, inst.width, inst.bins);
    const bad = want.findIndex((c, i) => res.heights[i] !== c);
    if (bad < 0) return { correct: true, message: `Every bar matches: ${want.join(", ")}.` };
    const lo = inst.lo + bad * inst.width;
    return { correct: false, message: `${want[bad]} values fall in ${lo}–${lo + inst.width - 1}, but that bar is at ${res.heights[bad]}.` };
  }
  if (inst.mode === "boxplot") {
    if (!("summary" in res)) return { correct: false, unreadable: true, message: "Drag the five markers." };
    const want = fiveNumber(inst.data);
    const got = sorted(res.summary);
    const bad = want.findIndex((v, i) => got[i] !== v);
    if (bad < 0) return { correct: true, message: `Five-number summary: ${want.join(", ")}.` };
    return { correct: false, message: `The ${LABELS[bad]} is ${want[bad]}, yours is at ${got[bad]}. The full summary is ${want.join(", ")}.` };
  }
  if (inst.mode === "correlation") {
    if (!("choice" in res) || !res.choice) return { correct: false, unreadable: true, message: "Pick a description." };
    const r = Math.round(correlation(inst.points) * 100) / 100;
    return res.choice === inst.answer
      ? { correct: true, message: `${inst.answer}: r ≈ ${r}.` }
      : { correct: false, message: `It's ${inst.answer.toLowerCase()} (r ≈ ${r}).` };
  }
  if (!("line" in res)) return { correct: false, unreadable: true, message: "Drag the line's two ends." };
  const ls = leastSquares(inst.points);
  const gap = fitGap(inst.points, res.line);
  const best = `The best-fit line is about y = ${Math.round(ls.m * 100) / 100}x ${ls.b < 0 ? "−" : "+"} ${Math.abs(Math.round(ls.b * 10) / 10)}.`;
  return gap <= FIT_TOL ? { correct: true, message: `A good fit. ${best}` } : { correct: false, message: `Your line drifts from the trend${Number.isFinite(gap) ? " at one end" : ""}. ${best}` };
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
/** Roughly normal noise (sum of uniforms). */
const noise = (r: () => number) => r() + r() + r() - 1.5;

type StatsChallenge = Challenge<StatsInstance, StatsResponse>;

function challenge(c: Omit<StatsChallenge, "check" | "generate"> & { make: (r: () => number, seed: number) => StatsInstance }): StatsChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkStats };
}

const CONTEXTS = [
  { what: "Test scores", unit: "points", lo: 40, hi: 99 },
  { what: "Heights of seedlings", unit: "mm", lo: 10, hi: 69 },
  { what: "Minutes spent on homework", unit: "min", lo: 0, hi: 59 },
  { what: "Ages of museum visitors", unit: "years", lo: 20, hi: 79 },
];

const SCATTERS = [
  { x: "Hours studied", y: "Test score" },
  { x: "Temperature (°C)", y: "Drinks sold" },
  { x: "Age of car (years)", y: "Value ($1000s)" },
  { x: "Shoe size", y: "Reading score" },
  { x: "Practice sessions", y: "Free throws made" },
];

export const statsChallenges: StatsChallenge[] = [
  challenge({
    id: "build-histogram",
    version: 1,
    title: "Build the histogram",
    skills: ["stats.distributions"],
    rating: 1250,
    make: (r, seed) => {
      const ctx = pick(r, CONTEXTS);
      const width = 10;
      const bins = (ctx.hi - ctx.lo + 1) / width;
      const center = ctx.lo + (ctx.hi - ctx.lo) * (0.3 + 0.4 * r());
      const n = int(r, 14, 20);
      const data = Array.from({ length: n }, () => Math.max(ctx.lo, Math.min(ctx.hi, Math.round(center + noise(r) * 16))));
      const top = Math.max(...binCounts(data, ctx.lo, width, bins)) + 3;
      return {
        mode: "histogram",
        seed,
        goal: `${ctx.what} (${ctx.unit}): ${data.join(", ")}. Drag each bar to the number of values in its interval.`,
        data,
        lo: ctx.lo,
        width,
        bins,
        context: ctx.what,
        view: { xMin: ctx.lo - 5, xMax: ctx.hi + 6, yMin: -1, yMax: Math.max(8, top), step: 10, stepY: 1 },
      };
    },
    hints: (i) => (i.mode === "histogram" ? [`Each bar covers ${i.width} values: ${i.lo}–${i.lo + i.width - 1}, then ${i.lo + i.width}–${i.lo + 2 * i.width - 1}, and so on.`, "Tally the list one value at a time, crossing each off as you go."] : []),
  }),
  challenge({
    id: "build-boxplot",
    version: 1,
    title: "Build the box plot",
    skills: ["stats.distributions", { id: "stats.center-spread", weight: 0.5 }],
    rating: 1400,
    make: (r, seed) => {
      // 11 distinct-ish integers, so every quartile is a data value.
      const ctx = pick(r, CONTEXTS);
      const base = int(r, ctx.lo, ctx.lo + 15);
      const data: number[] = [];
      let v = base;
      for (let i = 0; i < 11; i++) {
        v += int(r, 1, 5);
        data.push(v);
      }
      const shuffled = [...data].sort(() => r() - 0.5);
      const lo = Math.floor(data[0]! / 5) * 5 - 5;
      const hi = Math.ceil(data[10]! / 5) * 5 + 5;
      return {
        mode: "boxplot",
        seed,
        goal: `${ctx.what} (${ctx.unit}): ${shuffled.join(", ")}. Drag the five markers to the minimum, Q1, median, Q3 and maximum.`,
        data: shuffled,
        context: ctx.what,
        view: { xMin: lo, xMax: hi, yMin: -2, yMax: 3, step: hi - lo > 40 ? 5 : 1, stepY: 1 },
      };
    },
    hints: (i) => (i.mode === "boxplot" ? ["Sort the list first. With 11 values the median is the 6th.", "Q1 is the median of the five values below the median; Q3 is the median of the five above."] : []),
  }),
  challenge({
    id: "read-correlation",
    version: 1,
    title: "Describe the relationship",
    skills: ["stats.scatter"],
    rating: 1300,
    make: (r, seed) => {
      for (;;) {
        const axes = pick(r, SCATTERS);
        const target = pick(r, CORRELATIONS);
        const sign = target.includes("negative") ? -1 : 1;
        const noiseSize = target.startsWith("Strong") ? 0.8 : target.startsWith("Weak") ? 2.6 : 0;
        const points: Point[] = Array.from({ length: 18 }, () => {
          const x = Math.round(r() * 100) / 10;
          const y = target === "No clear relationship" ? 2 + r() * 8 : 5 + sign * 0.7 * (x - 5) + noise(r) * noiseSize;
          return [x, Math.round(y * 10) / 10] as Point;
        });
        if (points.some(([, y]) => y < 0 || y > 10)) continue;
        // Keep it clear-cut: r must sit well inside its band.
        const rr = correlation(points);
        const label = labelFor(rr);
        const edges = [0.75, 0.3, -0.3, -0.75];
        if (label !== target || edges.some((e) => Math.abs(rr - e) < 0.08)) continue;
        return { mode: "correlation", seed, goal: "How would you describe the relationship in this scatter plot?", points, answer: target, axes, view: { xMin: -1, xMax: 11, yMin: -1, yMax: 11 } };
      }
    },
    hints: () => ["Direction: do the points rise (positive) or fall (negative) from left to right?", "Strength: do they hug a line (strong) or form a loose cloud around one (weak)?"],
  }),
  challenge({
    id: "fit-line",
    version: 1,
    title: "Fit a trend line",
    skills: ["stats.scatter", { id: "alg.linear-equations", weight: 0.5 }],
    rating: 1450,
    make: (r, seed) => {
      for (;;) {
        const axes = pick(r, SCATTERS.filter((s) => s.x !== "Shoe size"));
        const m = pick(r, [-0.8, -0.6, -0.4, 0.4, 0.6, 0.8]);
        const b = m > 0 ? 1 + r() * 2 : 8 + r() * 2;
        const points: Point[] = Array.from({ length: 14 }, () => {
          const x = 0.5 + Math.round(r() * 90) / 10;
          return [x, Math.round((m * x + b + noise(r) * 1.2) * 10) / 10] as Point;
        });
        if (points.some(([, y]) => y < 0 || y > 10)) continue;
        if (Math.abs(correlation(points)) < 0.8) continue;
        return { mode: "fit", seed, goal: "Drag the two ends of the line so it follows the trend of the data.", points, axes, view: { xMin: -1, xMax: 11, yMin: -1, yMax: 11 } };
      }
    },
    hints: () => ["A good trend line has about as many points above it as below, all along its length.", "Ignore single stray points; follow the overall direction."],
  }),
];

export function initialStatsResponse(inst: StatsInstance): StatsResponse {
  if (inst.mode === "histogram") return { heights: Array<number>(inst.bins).fill(0) };
  if (inst.mode === "boxplot") {
    const { xMin, xMax } = inst.view;
    const step = (xMax - xMin) / 6;
    return { summary: [1, 2, 3, 4, 5].map((k) => Math.round(xMin + k * step)) };
  }
  if (inst.mode === "correlation") return {};
  return {
    line: [
      [1, 5],
      [9, 5],
    ],
  };
}

export const statsLab: Lab<StatsInstance, StatsResponse> = {
  id: "stats",
  name: "Statistics lab",
  subject: "math",
  reasoning: "graphical",
  bench: "stats",
  summary: "Build histograms and box plots from raw data, read correlation, and fit trend lines.",
  challenges: statsChallenges,
};
