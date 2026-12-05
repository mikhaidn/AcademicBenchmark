import type { PredictChallenge, PredictInstance } from "../sim/predict.ts";
import { pick, predictChallenge, shuffle } from "../sim/predict.ts";

/**
 * CAD sketch constraints. A sketch is points joined by lines, plus
 * constraints (fixed point, horizontal, vertical, length, parallel,
 * perpendicular, equal length). Degrees of freedom are counted the way a CAD
 * solver does: 2 per point minus the rank of the constraint Jacobian,
 * evaluated numerically on the drawn (consistent) geometry.
 */

export type Pt = [number, number];
export type Constraint =
  | { type: "fix"; p: number }
  | { type: "horizontal" | "vertical"; line: number }
  | { type: "length"; line: number; value: number }
  | { type: "parallel" | "perpendicular" | "equal"; a: number; b: number }
  | { type: "angle"; a: number; b: number; deg: number };

export interface Sketch {
  points: Pt[];
  lines: [number, number][];
  constraints: Constraint[];
}

/** Residuals of one constraint. Each entry is one scalar equation. */
function residuals(s: Sketch, pts: Pt[], c: Constraint): number[] {
  const d = (l: number) => {
    const [a, b] = s.lines[l]!;
    return [pts[b]![0] - pts[a]![0], pts[b]![1] - pts[a]![1]] as const;
  };
  switch (c.type) {
    case "fix":
      return [pts[c.p]![0] - s.points[c.p]![0], pts[c.p]![1] - s.points[c.p]![1]];
    case "horizontal":
      return [d(c.line)[1]];
    case "vertical":
      return [d(c.line)[0]];
    case "length": {
      const [x, y] = d(c.line);
      return [x * x + y * y - c.value * c.value];
    }
    case "parallel": {
      const [ax, ay] = d(c.a);
      const [bx, by] = d(c.b);
      return [ax * by - ay * bx];
    }
    case "perpendicular": {
      const [ax, ay] = d(c.a);
      const [bx, by] = d(c.b);
      return [ax * bx + ay * by];
    }
    case "equal": {
      const [ax, ay] = d(c.a);
      const [bx, by] = d(c.b);
      return [ax * ax + ay * ay - bx * bx - by * by];
    }
    case "angle": {
      const [ax, ay] = d(c.a);
      const [bx, by] = d(c.b);
      const t = (c.deg * Math.PI) / 180;
      // cross·cos − dot·sin = 0 fixes the angle between the two directions.
      return [(ax * by - ay * bx) * Math.cos(t) - (ax * bx + ay * by) * Math.sin(t)];
    }
  }
}

/** Numerical Jacobian of all constraints with respect to every point coordinate. */
export function jacobian(s: Sketch, cs = s.constraints): number[][] {
  const n = s.points.length * 2;
  const rows: number[][] = [];
  const h = 1e-6;
  for (const c of cs) {
    const base = residuals(s, s.points, c);
    const cols = Array.from({ length: n }, (_, k) => {
      const pts = s.points.map((p) => [...p] as Pt);
      const q = pts[Math.floor(k / 2)]!;
      q[k % 2] = q[k % 2]! + h;
      return residuals(s, pts, c).map((v, i) => (v - base[i]!) / h);
    });
    for (let i = 0; i < base.length; i++) rows.push(cols.map((col) => col[i]!));
  }
  return rows;
}

/** Rank by Gaussian elimination with a relative tolerance. */
export function rank(M: number[][]): number {
  const A = M.map((r) => [...r]);
  const m = A.length;
  const n = A[0]?.length ?? 0;
  const scale = Math.max(1e-12, ...A.flat().map(Math.abs));
  let r = 0;
  for (let c = 0; c < n && r < m; c++) {
    let p = r;
    for (let i = r + 1; i < m; i++) if (Math.abs(A[i]![c]!) > Math.abs(A[p]![c]!)) p = i;
    if (Math.abs(A[p]![c]!) < 1e-7 * scale) continue;
    [A[r], A[p]] = [A[p]!, A[r]!];
    for (let i = r + 1; i < m; i++) {
      const f = A[i]![c]! / A[r]![c]!;
      for (let k = c; k < n; k++) A[i]![k] = A[i]![k]! - f * A[r]![k]!;
    }
    r++;
  }
  return r;
}

export const dof = (s: Sketch, cs = s.constraints) => 2 * s.points.length - rank(jacobian(s, cs));

/** Null-space basis of the Jacobian: the motions the sketch can still make. */
export function freeMotions(s: Sketch): number[][] {
  const J = jacobian(s);
  const n = s.points.length * 2;
  const A = J.map((r) => [...r]);
  const pivots: number[] = [];
  let r = 0;
  const scale = Math.max(1e-12, ...A.flat().map(Math.abs));
  for (let c = 0; c < n && r < A.length; c++) {
    let p = r;
    for (let i = r + 1; i < A.length; i++) if (Math.abs(A[i]![c]!) > Math.abs(A[p]![c]!)) p = i;
    if (Math.abs(A[p]![c]!) < 1e-7 * scale) continue;
    [A[r], A[p]] = [A[p]!, A[r]!];
    const pv = A[r]![c]!;
    for (let k = 0; k < n; k++) A[r]![k] = A[r]![k]! / pv;
    for (let i = 0; i < A.length; i++) {
      if (i === r) continue;
      const f = A[i]![c]!;
      for (let k = 0; k < n; k++) A[i]![k] = A[i]![k]! - f * A[r]![k]!;
    }
    pivots.push(c);
    r++;
  }
  const free = Array.from({ length: n }, (_, k) => k).filter((k) => !pivots.includes(k));
  return free.map((f) => {
    const v = new Array<number>(n).fill(0);
    v[f] = 1;
    pivots.forEach((pc, i) => (v[pc] = -A[i]![f]!));
    const norm = Math.hypot(...v);
    return v.map((x) => x / norm);
  });
}

export function describe(c: Constraint, s: Sketch): string {
  const L = (l: number) => `line ${String.fromCharCode(97 + l)}`;
  switch (c.type) {
    case "fix":
      return `point ${c.p + 1} fixed in place`;
    case "horizontal":
      return `${L(c.line)} horizontal`;
    case "vertical":
      return `${L(c.line)} vertical`;
    case "length":
      return `${L(c.line)} is ${c.value} mm long`;
    case "parallel":
      return `${L(c.a)} parallel to ${L(c.b)}`;
    case "perpendicular":
      return `${L(c.a)} perpendicular to ${L(c.b)}`;
    case "equal":
      return `${L(c.a)} equal in length to ${L(c.b)}`;
    case "angle":
      void s;
      return `${L(c.a)} at ${c.deg}° to ${L(c.b)}`;
  }
}

export interface SketchScene {
  kind: "sketch";
  sketch: Sketch;
  /** The extra constraint the second question asks about. */
  proposal: Constraint;
  /** Remaining free motions (null-space vectors), for the reveal. */
  motions: number[][];
}

const len = (s: Sketch, l: number) => {
  const [a, b] = s.lines[l]!;
  return Math.hypot(s.points[b]![0] - s.points[a]![0], s.points[b]![1] - s.points[a]![1]);
};

/** Closed polygons with concrete, non-special dimensions (mm). */
function shape(r: () => number): Sketch {
  const kind = pick(r, ["rect", "lshape", "triangle", "trap"] as const);
  const w = pick(r, [40, 50, 60]);
  const h = pick(r, [25, 30, 35]);
  let points: Pt[];
  if (kind === "rect") points = [[0, 0], [w, 0], [w, h], [0, h]];
  else if (kind === "lshape") points = [[0, 0], [w, 0], [w, h * 0.5], [w * 0.45, h * 0.5], [w * 0.45, h], [0, h]];
  else if (kind === "triangle") points = [[0, 0], [w, 0], [w * 0.3, h]];
  else points = [[0, 0], [w, 0], [w * 0.75, h], [w * 0.2, h]];
  const lines = points.map((_, i) => [i, (i + 1) % points.length] as [number, number]);
  return { points, lines, constraints: [] };
}

/** Constraints that already hold on the drawn geometry. */
export function candidates(s: Sketch): Constraint[] {
  const out: Constraint[] = [{ type: "fix", p: 0 }];
  const dir = (l: number) => {
    const [a, b] = s.lines[l]!;
    return [s.points[b]![0] - s.points[a]![0], s.points[b]![1] - s.points[a]![1]] as const;
  };
  s.lines.forEach((_, l) => {
    const [x, y] = dir(l);
    if (Math.abs(y) < 1e-9) out.push({ type: "horizontal", line: l });
    if (Math.abs(x) < 1e-9) out.push({ type: "vertical", line: l });
    out.push({ type: "length", line: l, value: Math.round(len(s, l) * 100) / 100 });
  });
  for (let a = 0; a < s.lines.length; a++)
    for (let b = a + 1; b < s.lines.length; b++) {
      const [ax, ay] = dir(a);
      const [bx, by] = dir(b);
      if (Math.abs(ax * by - ay * bx) < 1e-9) out.push({ type: "parallel", a, b });
      if (Math.abs(ax * bx + ay * by) < 1e-9) out.push({ type: "perpendicular", a, b });
      if (Math.abs(len(s, a) - len(s, b)) < 1e-9) out.push({ type: "equal", a, b });
    }
  return out;
}

const fmtLen = (c: Constraint) => (c.type === "length" ? Number.isInteger(c.value) : true);

export type SketchInstance = PredictInstance<SketchScene>;

export const sketchChallenges: PredictChallenge<SketchScene>[] = [
  predictChallenge<SketchScene>({
    id: "sketch-constraints",
    version: 1,
    title: "Fully define the sketch",
    skills: ["cad.sketching", { id: "cad.ortho-views", weight: 0.25 }],
    rating: 1500,
    make: (r, seed) => {
      for (;;) {
        const base = shape(r);
        // Only whole-number dimensions read cleanly on a drawing.
        const all = candidates(base).filter(fmtLen);
        const pool = shuffle(r, all);
        const constraints: Constraint[] = [];
        const target = pick(r, [2, 3, 4, 5]);
        for (const c of pool) {
          const trial = [...constraints, c];
          // Keep the drawing honest: never show a constraint that's already implied.
          if (dof(base, trial) === dof(base, constraints)) continue;
          constraints.push(c);
          if (dof(base, constraints) <= target) break;
        }
        const sketch: Sketch = { ...base, constraints };
        const left = dof(sketch);
        if (left < 1 || left > 6) continue;
        const rest = all.filter((c) => !constraints.some((k) => JSON.stringify(k) === JSON.stringify(c)));
        if (!rest.length) continue;
        const proposal = pick(r, rest);
        const helps = dof(sketch, [...constraints, proposal]) < left;
        return {
          seed,
          goal: "This CAD sketch shows its constraints. Lines meet at shared corners. How many more independent dimensions or constraints does it need to be fully defined, so nothing can move?",
          scene: { kind: "sketch", sketch, proposal, motions: freeMotions(sketch) },
          questions: [
            { id: "dof", kind: "number", label: "Still free", prompt: "Degrees of freedom left", unit: "", answer: left, tolerance: 0.4 },
            {
              id: "add",
              kind: "choice",
              label: "Proposed constraint",
              prompt: `Next you add: ${describe(proposal, sketch)}. It…`,
              options: [
                { id: "helps", label: "Removes a degree of freedom" },
                { id: "redundant", label: "Is redundant (over-defines the sketch)" },
              ],
              answer: helps ? "helps" : "redundant",
            },
          ],
          takeaway: "Each point brings 2 freedoms (x and y). Each independent constraint removes one; a fixed point removes 2. A constraint that's already implied by others adds nothing, and CAD flags it as over-defined.",
        };
      }
    },
    hints: (i) => [
      `Count the freedoms: ${i.scene.sketch.points.length} corners × 2 = ${2 * i.scene.sketch.points.length}. Then subtract one per constraint (two for a fixed point).`,
      "Watch for implied constraints: if two lines are both vertical, saying they're parallel adds nothing new.",
      "Even with every shape constraint, the whole sketch can still slide and spin unless something is fixed.",
    ],
  }),
];
