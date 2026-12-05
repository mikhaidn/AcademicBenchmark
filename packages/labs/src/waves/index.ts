import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback, Lab } from "../types.ts";
import type { Point, Viewport } from "../graphing/index.ts";

/**
 * Trig waves: connect the unit circle to the graphs of sine and cosine, in
 * degrees. The wave itself is hidden until Check: the student places points
 * from what they know, not by tracing a curve that's already drawn.
 */

export type Fn = "sin" | "cos";

const rad = (d: number) => (d * Math.PI) / 180;
export const value = (fn: Fn, deg: number, A = 1, B = 1) => A * (fn === "sin" ? Math.sin(rad(B * deg)) : Math.cos(rad(B * deg)));

/** y snaps to this on the graph; answers within Y_TOL count. */
export const Y_STEP = 0.05;
export const Y_TOL = 0.06;
export const X_STEP = 15;

export type WaveInstance = {
  seed: number;
  goal: string;
  fn: Fn;
  view: Viewport;
} & ({ mode: "unwrap"; angle: number } | { mode: "sketch"; A: number; B: number; keys: Point[] });

export type WaveResponse = { points: Point[] };

/** The five key points of one cycle: start, quarter, half, three quarters, end. */
export function keyPoints(fn: Fn, A: number, B: number): Point[] {
  const period = 360 / B;
  return [0, 1, 2, 3, 4].map((k) => {
    const x = (k * period) / 4;
    return [x, Math.round(value(fn, x, A, B) * 1e9) / 1e9 + 0] as Point;
  });
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);

function checkWave(inst: WaveInstance, res: WaveResponse): Feedback {
  if (inst.mode === "unwrap") {
    const [x, y] = res.points[0]!;
    const want = value(inst.fn, inst.angle);
    const xOk = x === inst.angle || (inst.angle % 360 === 0 && (x === 0 || x === 360));
    const yOk = Math.abs(y - want) <= Y_TOL;
    const label = `${inst.fn} ${inst.angle}° ≈ ${fmt(want)}`;
    if (xOk && yOk) return { correct: true, message: `Right on the wave: ${label}.` };
    if (!xOk && yOk) return { correct: false, message: `Right height, wrong place: the angle goes on the horizontal axis, at ${inst.angle}°. (${label})` };
    if (xOk) return { correct: false, message: `Right angle, but the height should be ${label}. ${inst.fn === "sin" ? "Sine is the point's height on the circle." : "Cosine is the point's horizontal position on the circle."}` };
    return { correct: false, message: `The point belongs at (${inst.angle}°, ${fmt(want)}), since ${label}.` };
  }
  const got = [...res.points].sort((a, b) => a[0] - b[0]);
  const bad = inst.keys.findIndex(([x, y], i) => got[i]![0] !== x || Math.abs(got[i]![1] - y) > Y_TOL);
  if (bad < 0) return { correct: true, message: `All five key points match: amplitude ${inst.A}, period ${360 / inst.B}°.` };
  const [x, y] = inst.keys[bad]!;
  return { correct: false, message: `Amplitude ${inst.A} and period ${360 / inst.B}° put a key point at (${x}°, ${fmt(y)}); yours is at (${got[bad]![0]}°, ${fmt(got[bad]![1])}).` };
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

type WaveChallenge = Challenge<WaveInstance, WaveResponse>;

function challenge(c: Omit<WaveChallenge, "check" | "generate"> & { make: (r: () => number, seed: number) => WaveInstance }): WaveChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkWave };
}

const UNWRAP_VIEW: Viewport = { xMin: -30, xMax: 390, yMin: -1.5, yMax: 1.5, step: 30, stepY: 0.5 };

export const waveChallenges: WaveChallenge[] = [
  challenge({
    id: "unwrap-sin",
    version: 1,
    title: "Unwrap the circle: sine",
    skills: ["trig.graphs", { id: "trig.unit-circle", weight: 0.5 }],
    rating: 1400,
    make: (r, seed) => {
      const angle = pick(r, [30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330]);
      return { mode: "unwrap", fn: "sin", seed, angle, goal: `The point has turned ${angle}° around the unit circle. Place the matching point on the graph of y = sin θ.`, view: UNWRAP_VIEW };
    },
    hints: (i) => ["On the graph, the angle is the horizontal coordinate and sin θ (the point's height on the circle) is the vertical one.", i.mode === "unwrap" ? `${i.angle}° is in quadrant ${Math.floor((i.angle % 360) / 90) + 1}${i.angle % 90 === 0 ? " (on an axis)" : ""}. Is the point above or below the center?` : ""].filter(Boolean),
  }),
  challenge({
    id: "unwrap-cos",
    version: 1,
    title: "Unwrap the circle: cosine",
    skills: ["trig.graphs", { id: "trig.unit-circle", weight: 0.5 }],
    rating: 1450,
    make: (r, seed) => {
      const angle = pick(r, [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 240, 270, 300, 330]);
      return { mode: "unwrap", fn: "cos", seed, angle, goal: `The point has turned ${angle}° around the unit circle. Place the matching point on the graph of y = cos θ.`, view: UNWRAP_VIEW };
    },
    hints: () => ["Cosine is the point's horizontal position on the circle: right of center is positive, left is negative.", "cos 60° = 0.5, cos 45° ≈ 0.71, cos 30° ≈ 0.87."],
  }),
  challenge({
    id: "sketch-wave",
    version: 1,
    title: "Sketch one cycle",
    skills: ["trig.graphs"],
    rating: 1550,
    make: (r, seed) => {
      const fn = pick(r, ["sin", "cos"] as const);
      const A = pick(r, [1, 2, 3]);
      const B = pick(r, [1, 2]);
      const top = A + 0.5;
      const eq = `y = ${A === 1 ? "" : A}\\${fn}(${B === 1 ? "" : B}θ)`;
      return {
        mode: "sketch",
        fn,
        A,
        B,
        seed,
        keys: keyPoints(fn, A, B),
        goal: `Place the five key points of one full cycle of ${eq}, starting at θ = 0°: start, peaks or troughs, and zero crossings.`,
        view: { xMin: -30, xMax: 390, yMin: -top, yMax: top, step: 30, stepY: 0.5 },
      };
    },
    hints: (i) =>
      i.mode === "sketch"
        ? [`The amplitude is ${i.A}: the wave reaches ${i.A} and −${i.A}.`, `The period is 360° / ${i.B} = ${360 / i.B}°, so key points are every ${90 / i.B}°.`]
        : [],
  }),
];

export function initialWaveResponse(inst: WaveInstance): WaveResponse {
  if (inst.mode === "unwrap") return { points: [[180, 1.25]] };
  return { points: [0, 75, 150, 225, 300].map((x) => [x, inst.A + 0.25] as Point) };
}

export const wavesLab: Lab<WaveInstance, WaveResponse> = {
  id: "waves",
  name: "Trig waves lab",
  subject: "math",
  reasoning: "graphical",
  bench: "waves",
  summary: "Unwrap the unit circle into sine and cosine graphs, then sketch waves from their equations.",
  challenges: waveChallenges,
};
