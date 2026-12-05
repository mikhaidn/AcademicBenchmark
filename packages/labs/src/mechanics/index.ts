import type { Lab } from "../types.ts";
import { solve, zeros } from "../sim/linalg.ts";
import {
  n2,
  pick,
  predictChallenge,
  ratioOptions,
  shuffle,
  type ChoiceQuestion,
  type PredictChallenge,
  type PredictInstance,
  type PredictResponse,
  type Question,
} from "../sim/predict.ts";

/**
 * The mechanics lab: gear trains (kinematic constraint propagation), trusses
 * and cantilever beams (direct stiffness method, the same idea a frame or FEA
 * package uses). The solver's output is what the reveal draws.
 */

// ---------------------------------------------------------------------------
// Gears

export interface Gear {
  id: string;
  teeth: number;
  x: number;
  y: number;
  /** Gears with the same shaft number are locked together and turn as one. */
  shaft: number;
  /** Signed rpm, positive = clockwise. Filled in by the solver. */
  rpm: number;
}

export const TOOTH = 2.4; // pitch radius per tooth, px (all gears share a module so they mesh)
export const radius = (teeth: number) => teeth * TOOTH;

/** Propagate speed along the train: meshing flips direction and scales by teeth, shafts copy speed. */
export function spinGears(gears: Gear[], inputRpm: number): Gear[] {
  const out = gears.map((g) => ({ ...g, rpm: NaN }));
  out[0]!.rpm = inputRpm;
  const meshes = (a: Gear, b: Gear) => a.shaft !== b.shaft && Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - radius(a.teeth) - radius(b.teeth)) < 0.5;
  for (let changed = true; changed; ) {
    changed = false;
    for (const a of out) {
      if (Number.isNaN(a.rpm)) continue;
      for (const b of out) {
        if (!Number.isNaN(b.rpm) || a === b) continue;
        if (a.shaft === b.shaft) b.rpm = a.rpm;
        else if (meshes(a, b)) b.rpm = (-a.rpm * a.teeth) / b.teeth;
        else continue;
        changed = true;
      }
    }
  }
  return out;
}

export interface GearScene {
  kind: "gears";
  gears: Gear[];
  input: string;
  output: string;
  inputRpm: number;
}

function buildTrain(r: () => number, compound: boolean): Gear[] {
  const TEETH = [12, 15, 18, 20, 24, 30, 36, 40];
  const gears: Gear[] = [];
  let x = 0;
  let shaft = 0;
  const add = (teeth: number, sameShaft = false) => {
    const prev = gears[gears.length - 1];
    if (prev && !sameShaft) x += radius(prev.teeth) + radius(teeth);
    if (!sameShaft) shaft++;
    gears.push({ id: "", teeth, x, y: 0, shaft, rpm: 0 });
  };
  add(pick(r, TEETH));
  if (!compound) {
    const n = pick(r, [2, 3, 3, 4]);
    for (let i = 1; i < n; i++) add(pick(r, TEETH));
  } else {
    // A small driver, a big/small compound pair, then the output (maybe via an idler).
    add(pick(r, [36, 40]));
    add(pick(r, [12, 15]), true);
    if (r() < 0.5) add(pick(r, [18, 20, 24]));
    add(pick(r, [30, 36, 40]));
    if (r() < 0.5) gears.reverse(); // speed-up train instead of slow-down
  }
  // Re-place after a possible reverse so meshing distances stay exact.
  let cx = 0;
  gears.forEach((g, i) => {
    const prev = gears[i - 1];
    if (prev && prev.shaft !== g.shaft) cx += radius(prev.teeth) + radius(g.teeth);
    g.x = cx;
  });
  return gears.map((g, i) => ({ ...g, id: String.fromCharCode(65 + i) }));
}

// ---------------------------------------------------------------------------
// Trusses (2D pin-jointed, direct stiffness)

export interface Truss {
  nodes: [number, number][];
  members: [number, number][];
  /** Node index -> fixed directions. "pin" fixes x and y, "roller" fixes y. */
  supports: { node: number; type: "pin" | "roller" }[];
  load: { node: number; fx: number; fy: number };
}

export interface TrussResult {
  /** Axial force per member, positive = tension. */
  force: number[];
  /** Displacement per node. */
  disp: [number, number][];
}

export function solveTruss(t: Truss, EA = 1e4): TrussResult {
  const n = t.nodes.length;
  const K = zeros(2 * n, 2 * n);
  const geo = t.members.map(([a, b]) => {
    const [xa, ya] = t.nodes[a]!;
    const [xb, yb] = t.nodes[b]!;
    const L = Math.hypot(xb - xa, yb - ya);
    return { a, b, L, c: (xb - xa) / L, s: (yb - ya) / L };
  });
  for (const { a, b, L, c, s } of geo) {
    const k = EA / L;
    const m = [
      [c * c, c * s],
      [c * s, s * s],
    ];
    const dofs = [2 * a, 2 * a + 1, 2 * b, 2 * b + 1];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const sign = (i < 2) === (j < 2) ? 1 : -1;
        K[dofs[i]!]![dofs[j]!] = K[dofs[i]!]![dofs[j]!]! + sign * k * m[i % 2]![j % 2]!;
      }
  }
  const F = new Array<number>(2 * n).fill(0);
  F[2 * t.load.node] = t.load.fx;
  F[2 * t.load.node + 1] = t.load.fy;
  const fixed = new Set<number>();
  for (const s of t.supports) {
    if (s.type === "pin") fixed.add(2 * s.node);
    fixed.add(2 * s.node + 1);
  }
  const free = Array.from({ length: 2 * n }, (_, i) => i).filter((i) => !fixed.has(i));
  const u = solve(
    free.map((i) => free.map((j) => K[i]![j]!)),
    free.map((i) => F[i]!),
  );
  const U = new Array<number>(2 * n).fill(0);
  free.forEach((d, i) => (U[d] = u[i]!));
  const force = geo.map(({ a, b, L, c, s }) => (EA / L) * ((U[2 * b]! - U[2 * a]!) * c + (U[2 * b + 1]! - U[2 * a + 1]!) * s));
  return { force, disp: t.nodes.map((_, i) => [U[2 * i]!, U[2 * i + 1]!]) };
}

/** Classify a member force; tiny forces (round-off) are zero. */
export function sense(f: number, max: number): "T" | "C" | "0" {
  if (Math.abs(f) < 1e-6 * max) return "0";
  return f > 0 ? "T" : "C";
}

/** Trusses in y-up coordinates. Loads are added by the generator. */
const TRUSSES: Omit<Truss, "load">[] = [
  // Simple triangle
  {
    nodes: [[0, 0], [2, 0], [1, 1.2]],
    members: [[0, 1], [0, 2], [1, 2]],
    supports: [{ node: 0, type: "pin" }, { node: 1, type: "roller" }],
  },
  // Warren truss, three bays
  {
    nodes: [[0, 0], [1, 0], [2, 0], [3, 0], [0.5, 1], [1.5, 1], [2.5, 1]],
    members: [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [0, 4], [4, 1], [1, 5], [5, 2], [2, 6], [6, 3]],
    supports: [{ node: 0, type: "pin" }, { node: 3, type: "roller" }],
  },
  // Pratt truss, four bays (verticals included: some carry nothing)
  {
    nodes: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [1, 1], [2, 1], [3, 1]],
    members: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [1, 5], [2, 6], [3, 7], [7, 4], [5, 2], [7, 2]],
    supports: [{ node: 0, type: "pin" }, { node: 4, type: "roller" }],
  },
  // Wall bracket (cantilever truss)
  {
    nodes: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]],
    members: [[0, 2], [1, 3], [2, 4], [3, 4], [1, 2], [2, 3]],
    supports: [{ node: 0, type: "pin" }, { node: 1, type: "pin" }],
  },
];

export interface TrussScene {
  kind: "truss";
  truss: Truss;
  result: TrussResult;
  /** Members the student is asked about, with their letter. */
  asked: { member: number; label: string }[];
}

// ---------------------------------------------------------------------------
// Beams (Euler–Bernoulli elements, cantilever with a tip load)

export interface Beam {
  /** Length, m. */
  length: number;
  /** Cross-section width and depth (the vertical size), cm. */
  width: number;
  depth: number;
  /** Tip load, N. */
  load: number;
}

export const E_WOOD = 10e9; // Pa, a typical softwood

/** Deflection along a cantilever (fixed at x = 0) from a stiffness-method solve. */
export function solveBeam(b: Beam, elements = 16): { x: number[]; w: number[] } {
  const I = ((b.width / 100) * (b.depth / 100) ** 3) / 12;
  const EI = E_WOOD * I;
  const n = elements;
  const h = b.length / n;
  const dof = 2 * (n + 1);
  const K = zeros(dof, dof);
  const k = [
    [12, 6 * h, -12, 6 * h],
    [6 * h, 4 * h * h, -6 * h, 2 * h * h],
    [-12, -6 * h, 12, -6 * h],
    [6 * h, 2 * h * h, -6 * h, 4 * h * h],
  ].map((row) => row.map((v) => (v * EI) / h ** 3));
  for (let e = 0; e < n; e++)
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[2 * e + i]![2 * e + j] = K[2 * e + i]![2 * e + j]! + k[i]![j]!;
  const F = new Array<number>(dof).fill(0);
  F[dof - 2] = -b.load;
  // Clamp node 0 (deflection and slope).
  const u = solve(
    K.slice(2).map((row) => row.slice(2)),
    F.slice(2),
  );
  const w = [0, ...Array.from({ length: n }, (_, i) => u[2 * i]!)];
  return { x: Array.from({ length: n + 1 }, (_, i) => i * h), w };
}

export interface BeamScene {
  kind: "beams";
  a: Beam;
  b: Beam;
  curveA: { x: number[]; w: number[] };
  curveB: { x: number[]; w: number[] };
}

export type MechScene = GearScene | TrussScene | BeamScene;
export type MechInstance = PredictInstance<MechScene>;
type C = PredictChallenge<MechScene>;

const DIRECTION = [
  { id: "cw", label: "Clockwise" },
  { id: "ccw", label: "Counterclockwise" },
];
const TORQUE = [
  { id: "more", label: "More than the input" },
  { id: "same", label: "Same as the input" },
  { id: "less", label: "Less than the input" },
];

function gearChallenge(compound: boolean): (r: () => number, seed: number) => MechInstance {
  return (r, seed) => {
    const inputRpm = pick(r, [30, 40, 60, 90, 120]) * (r() < 0.5 ? 1 : -1);
    const gears = spinGears(buildTrain(r, compound), inputRpm);
    const input = gears[0]!;
    const output = gears[gears.length - 1]!;
    const ratio = Math.abs(output.rpm / input.rpm);
    const questions: Question[] = [
      { id: "dir", kind: "choice", label: "Direction", prompt: `Which way does gear ${output.id} turn?`, options: DIRECTION, answer: output.rpm > 0 ? "cw" : "ccw" },
      {
        id: "rpm",
        kind: "number",
        label: "Speed",
        prompt: `How fast does gear ${output.id} turn?`,
        unit: "rpm",
        answer: Math.abs(output.rpm),
        tolerance: Math.max(0.05 * Math.abs(output.rpm), 0.5),
      },
      {
        id: "torque",
        kind: "choice",
        label: "Torque",
        prompt: `Ignoring friction, gear ${output.id}'s shaft delivers a twisting force (torque) that is…`,
        options: TORQUE,
        answer: Math.abs(ratio - 1) < 1e-9 ? "same" : ratio < 1 ? "more" : "less",
      },
    ];
    const dir = inputRpm > 0 ? "clockwise" : "counterclockwise";
    return {
      seed,
      goal: `Gear A is driven at ${Math.abs(inputRpm)} rpm ${dir}. Tooth counts are printed on each gear${compound ? "; gears drawn on the same axle are fixed together" : ""}. Predict what gear ${output.id} does.`,
      scene: { kind: "gears", gears, input: input.id, output: output.id, inputRpm },
      questions,
      takeaway: compound
        ? "Only the pairs that mesh set the speed: multiply each driver/driven tooth ratio. Power in = power out, so whatever is slower turns with more torque."
        : "Each mesh flips direction, but middle (idler) gears cancel out of the speed: only the first and last tooth counts matter. Slower out means more torque out.",
    };
  };
}

const TC = [
  { id: "T", label: "Tension (pulled)" },
  { id: "C", label: "Compression (pushed)" },
  { id: "0", label: "Carries nothing" },
];

export const mechanicsChallenges: C[] = [
  predictChallenge<MechScene>({
    id: "idler-gears",
    version: 1,
    title: "Gear chain",
    skills: ["mech.gears", { id: "quant.ratios-rates", weight: 0.25 }],
    rating: 1200,
    make: gearChallenge(false),
    hints: (i) => [
      "Meshing gears turn opposite ways. Count the meshes.",
      "Where two gears mesh, the teeth pass at the same rate: rpm × teeth is equal on both.",
      i.scene.kind === "gears" && i.scene.gears.length > 2 && "Write out the chain of rpm × teeth. Do the middle gears' tooth counts survive?",
    ],
  }),
  predictChallenge<MechScene>({
    id: "compound-gears",
    version: 1,
    title: "Compound gear train",
    skills: ["mech.gears", { id: "quant.ratios-rates", weight: 0.25 }],
    rating: 1450,
    make: gearChallenge(true),
    hints: () => [
      "Two gears on one axle turn at the same rpm, even though they have different tooth counts.",
      "Handle it one mesh at a time: speed out = speed in × (driver teeth ÷ driven teeth).",
    ],
  }),
  predictChallenge<MechScene>({
    id: "truss-forces",
    version: 1,
    title: "Pulled or pushed?",
    skills: ["mech.statics-trusses", { id: "phys.forces", weight: 0.25 }],
    rating: 1450,
    make: (r, seed) => {
      for (;;) {
        const shape = pick(r, TRUSSES);
        // Load a node that isn't a support, straight down.
        const candidates = shape.nodes.map((_, i) => i).filter((i) => !shape.supports.some((s) => s.node === i));
        const node = pick(r, candidates);
        const truss: Truss = { ...shape, load: { node, fx: 0, fy: -pick(r, [5, 10, 20]) } };
        const result = solveTruss(truss);
        const max = Math.max(...result.force.map(Math.abs));
        const senses = result.force.map((f) => sense(f, max));
        // Ask about up to four members, always including a zero-force one if there is one.
        const zero = senses.map((s, i) => (s === "0" ? i : -1)).filter((i) => i >= 0);
        const t = senses.map((s, i) => (s === "T" ? i : -1)).filter((i) => i >= 0);
        const c = senses.map((s, i) => (s === "C" ? i : -1)).filter((i) => i >= 0);
        if (!t.length || !c.length) continue;
        const chosen = new Set<number>([pick(r, t), pick(r, c)]);
        if (zero.length) chosen.add(pick(r, zero));
        for (const m of shuffle(r, senses.map((_, i) => i))) if (chosen.size < Math.min(4, senses.length)) chosen.add(m);
        const mid = (m: number) => {
          const [p, q] = truss.members[m]!;
          return [(truss.nodes[p]![0] + truss.nodes[q]![0]) / 2, -(truss.nodes[p]![1] + truss.nodes[q]![1]) / 2];
        };
        // Letters read left to right on the drawing.
        const asked = [...chosen].sort((a, b) => mid(a)[0]! - mid(b)[0]! || mid(a)[1]! - mid(b)[1]!).map((member, i) => ({ member, label: "abcd"[i]! }));
        const questions: ChoiceQuestion[] = asked.map(({ member, label }) => ({
          id: `m${member}`,
          kind: "choice",
          label: `Member ${label}`,
          prompt: `Member ${label}`,
          options: TC,
          answer: senses[member]!,
        }));
        return {
          seed,
          goal: `A ${Math.abs(truss.load.fy)} kN weight hangs from the marked joint. For each lettered member, is it stretched (tension), squeezed (compression), or doing nothing?`,
          scene: { kind: "truss", truss, result, asked },
          questions,
          takeaway: "Picture the structure sagging: members that get longer are in tension, shorter ones in compression. At a joint with only two members that aren't in line, and no load, both carry nothing.",
        };
      }
    },
    hints: (i) => [
      "Imagine the load is huge and the structure sags. Which members would get longer, which shorter?",
      "A beam bending downward stretches along its bottom and squeezes along its top. A truss does the same with its chords.",
      i.scene.kind === "truss" && "Look for a joint with three members where two are in a straight line and nothing is attached: the third one carries nothing.",
    ],
  }),
  predictChallenge<MechScene>({
    id: "beam-stiffness",
    version: 1,
    title: "How much does it sag?",
    skills: ["mech.beams", { id: "mech.statics-trusses", weight: 0.25 }],
    rating: 1550,
    make: (r, seed) => {
      const a: Beam = { length: pick(r, [1, 1.5, 2]), width: pick(r, [4, 5, 6]), depth: pick(r, [4, 5, 6]), load: pick(r, [100, 200, 300]) };
      const changes: [string, (b: Beam) => Beam][] = [
        ["twice as long", (b) => ({ ...b, length: b.length * 2 })],
        ["half as long", (b) => ({ ...b, length: b.length / 2 })],
        ["twice as deep (tall)", (b) => ({ ...b, depth: b.depth * 2 })],
        ["twice as wide", (b) => ({ ...b, width: b.width * 2 })],
        ["carrying twice the load", (b) => ({ ...b, load: b.load * 2 })],
        ["half as deep", (b) => ({ ...b, depth: b.depth / 2 })],
      ];
      const k = pick(r, [1, 1, 2]);
      const used = shuffle(r, changes).slice(0, k);
      let b = a;
      for (const [, f] of used) b = f(b);
      // Sometimes the classic: the same plank laid flat vs on edge.
      const onEdge = r() < 0.3;
      let story = used.map(([s]) => s).join(" and ");
      if (onEdge) {
        a.width = 8;
        a.depth = 4;
        b = { ...a, width: 4, depth: 8 };
        story = "the same plank turned on its edge (8 cm tall instead of 4)";
      }
      const curveA = solveBeam(a);
      const curveB = solveBeam(b);
      const tipA = curveA.w[curveA.w.length - 1]!;
      const tipB = curveB.w[curveB.w.length - 1]!;
      const ratio = tipB / tipA;
      const ratios = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
      const nearest = ratios.reduce((best, x) => (Math.abs(Math.log(x / ratio)) < Math.abs(Math.log(best / ratio)) ? x : best));
      return {
        seed,
        goal: `Beam A is a wooden cantilever, ${a.length} m long, ${a.width} cm wide and ${a.depth} cm deep, with ${a.load} N on the tip. Beam B is ${story}. How much does B's tip sag compared with A's?`,
        scene: { kind: "beams", a, b, curveA, curveB },
        questions: [
          {
            id: "ratio",
            kind: "choice",
            label: "B compared with A",
            prompt: "B's tip sags…",
            options: ratioOptions(ratios.filter((x) => x >= 1 / 16 && x <= 16)),
            answer: String(nearest),
          },
        ],
        takeaway: `B sagged ${n2(Math.abs(tipB) * 1000)} mm vs A's ${n2(Math.abs(tipA) * 1000)} mm. Sag grows with length cubed and shrinks with depth cubed, but only linearly with width: that's why joists stand on edge.`,
      };
    },
    hints: () => [
      "A longer cantilever has more leverage and more beam to bend: length matters a lot (cubed).",
      "Stiffness against bending comes from material far from the middle. Depth counts cubed; width only counts once.",
      "Load and sag are proportional: twice the load, twice the sag.",
    ],
  }),
];

export const mechanicsLab: Lab<MechInstance, PredictResponse> = {
  id: "mechanics",
  name: "Mechanics lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "predict",
  summary: "Gear trains, trusses and beams: predict speed, torque, tension and sag, then let a stiffness solver show what the structure really does.",
  challenges: mechanicsChallenges,
};
