import type { Lab } from "../types.ts";
import { acChallenges } from "./ac.ts";
export * from "./ac.ts";
import { solve, zeros } from "../sim/linalg.ts";
import {
  n2,
  pick,
  predictChallenge,
  ratioOptions,
  shuffle,
  tie,
  type ChoiceQuestion,
  type PredictChallenge,
  type PredictInstance,
  type PredictResponse,
  type Question,
} from "../sim/predict.ts";

/**
 * The circuits lab. Circuits are series/parallel trees that are laid out on a
 * grid and solved with modified nodal analysis (capacitors by backward Euler),
 * so a bulb's glow is what the solver says, not a formula the student plugs into.
 */

export type PartKind = "bulb" | "switch" | "capacitor";
export interface Part {
  kind: PartKind;
  id: string;
}
export type Tree = Part | { s: Tree[] } | { p: Tree[] };

export type Pt = [number, number];
export interface Placed {
  kind: PartKind | "wire" | "battery";
  id: string;
  a: Pt;
  b: Pt;
}

export const BULB_OHMS = 10;
export const VOLTS = 6;
/** A capacitor's size in farads; the bulbs are 10 Ω so time constants are about a second. */
export const FARADS = 0.1;

const isPart = (t: Tree): t is Part => "kind" in t;

function size(t: Tree): { w: number; h: number } {
  if (isPart(t)) return { w: 1, h: 1 };
  const kids = ("s" in t ? t.s : t.p).map(size);
  if ("s" in t) return { w: kids.reduce((s, k) => s + k.w, 0), h: Math.max(...kids.map((k) => k.h)) };
  return { w: Math.max(...kids.map((k) => k.w)) + 1, h: kids.reduce((s, k) => s + k.h, 0) };
}

function place(t: Tree, x: number, y: number, out: Placed[]) {
  if (isPart(t)) {
    out.push({ kind: t.kind, id: t.id, a: [x, y], b: [x + 1, y] });
    return;
  }
  if ("s" in t) {
    for (const k of t.s) {
      place(k, x, y, out);
      x += size(k).w;
    }
    return;
  }
  const W = size(t).w;
  let yi = y;
  t.p.forEach((k, i) => {
    const cw = size(k).w;
    out.push({ kind: "wire", id: "", a: [x, yi], b: [x + 0.5, yi] });
    place(k, x + 0.5, yi, out);
    out.push({ kind: "wire", id: "", a: [x + 0.5 + cw, yi], b: [x + W, yi] });
    const next = yi + size(k).h;
    if (i < t.p.length - 1) {
      out.push({ kind: "wire", id: "", a: [x, yi], b: [x, next] });
      out.push({ kind: "wire", id: "", a: [x + W, yi], b: [x + W, next] });
    }
    yi = next;
  });
}

/** Lay a tree out as one loop with the battery on the left (+ at the top). */
export function layout(root: Tree): { parts: Placed[]; width: number; height: number } {
  const { w, h } = size(root);
  const H = Math.max(h, 1);
  const parts: Placed[] = [{ kind: "battery", id: "battery", a: [0, H], b: [0, 0] }, { kind: "wire", id: "", a: [0, 0], b: [0.5, 0] }];
  place(root, 0.5, 0, parts);
  const xe = 0.5 + w;
  parts.push(
    { kind: "wire", id: "", a: [xe, 0], b: [xe + 0.5, 0] },
    { kind: "wire", id: "", a: [xe + 0.5, 0], b: [xe + 0.5, H] },
    { kind: "wire", id: "", a: [xe + 0.5, H], b: [0, H] },
  );
  return { parts, width: xe + 0.5, height: H };
}

const key = ([x, y]: Pt) => `${x},${y}`;

export interface SolveOptions {
  /** Ids of switches that are closed. Others are open. */
  closed?: Set<string>;
  /** Capacitor voltages from the last step; omit for DC steady state (capacitors open). */
  capV?: Map<string, number>;
  dt?: number;
  farads?: number;
}

export interface Solution {
  /** Power in each bulb, watts. */
  power: Record<string, number>;
  /** Voltage across each capacitor (a minus b). */
  capV: Map<string, number>;
  batteryCurrent: number;
}

/** Modified nodal analysis over the placed parts. Wires and closed switches merge nodes. */
export function solveCircuit(parts: Placed[], opt: SolveOptions = {}): Solution {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    if (!parent.has(k)) parent.set(k, k);
    const p = parent.get(k)!;
    if (p === k) return k;
    const r = find(p);
    parent.set(k, r);
    return r;
  };
  const union = (a: Pt, b: Pt) => parent.set(find(key(a)), find(key(b)));
  for (const p of parts) {
    find(key(p.a));
    find(key(p.b));
    if (p.kind === "wire" || (p.kind === "switch" && opt.closed?.has(p.id))) union(p.a, p.b);
  }
  const battery = parts.find((p) => p.kind === "battery")!;
  const ground = find(key(battery.a));
  const index = new Map<string, number>();
  for (const k of parent.keys()) {
    const r = find(k);
    if (r !== ground && !index.has(r)) index.set(r, index.size);
  }
  const n = index.size;
  const N = n + 1; // plus the battery current
  const A = zeros(N, N);
  const b = new Array<number>(N).fill(0);
  const node = (pt: Pt) => {
    const r = find(key(pt));
    return r === ground ? -1 : index.get(r)!;
  };
  const stamp = (i: number, j: number, g: number) => {
    if (i >= 0) A[i]![i] = A[i]![i]! + g;
    if (j >= 0) A[j]![j] = A[j]![j]! + g;
    if (i >= 0 && j >= 0) {
      A[i]![j] = A[i]![j]! - g;
      A[j]![i] = A[j]![i]! - g;
    }
  };
  for (let i = 0; i < n; i++) A[i]![i] = 1e-9; // gmin keeps floating nodes solvable
  const C = opt.farads ?? FARADS;
  for (const p of parts) {
    const i = node(p.a);
    const j = node(p.b);
    if (p.kind === "bulb") stamp(i, j, 1 / BULB_OHMS);
    if (p.kind === "capacitor" && opt.capV && opt.dt) {
      const g = C / opt.dt;
      stamp(i, j, g);
      const prev = opt.capV.get(p.id) ?? 0;
      if (i >= 0) b[i] = b[i]! + g * prev;
      if (j >= 0) b[j] = b[j]! - g * prev;
    }
  }
  const pos = node(battery.b);
  if (pos >= 0) {
    A[pos]![n] = 1;
    A[n]![pos] = 1;
  }
  b[n] = VOLTS;
  const x = solve(A, b);
  const V = (pt: Pt) => (node(pt) < 0 ? 0 : x[node(pt)]!);
  const power: Record<string, number> = {};
  const capV = new Map<string, number>();
  for (const p of parts) {
    const dv = V(p.a) - V(p.b);
    if (p.kind === "bulb") power[p.id] = (dv * dv) / BULB_OHMS;
    if (p.kind === "capacitor") capV.set(p.id, dv);
  }
  return { power, capV, batteryCurrent: Math.abs(x[n]!) };
}

/** One bulb straight across the battery: the brightness everything is compared to. */
export const FULL = (VOLTS * VOLTS) / BULB_OHMS;

export interface Trace {
  t: number[];
  power: Record<string, number[]>;
}

/** Close every switch at t = 0 with capacitors empty and step forward in time. */
export function transient(parts: Placed[], tEnd: number, steps: number, farads = FARADS): Trace {
  const dt = tEnd / steps;
  const closed = new Set(parts.filter((p) => p.kind === "switch").map((p) => p.id));
  let capV = new Map<string, number>(parts.filter((p) => p.kind === "capacitor").map((p) => [p.id, 0]));
  const trace: Trace = { t: [], power: {} };
  for (let k = 0; k <= steps; k++) {
    // k = 0 is the instant after closing: one tiny step, so the capacitor still looks like a wire.
    const sol = solveCircuit(parts, { closed, capV, dt: k === 0 ? dt * 1e-6 : dt, farads });
    trace.t.push(k * dt);
    for (const [id, p] of Object.entries(sol.power)) (trace.power[id] ??= []).push(p);
    if (k > 0) capV = sol.capV;
  }
  return trace;
}

// ---------------------------------------------------------------------------
// Scenes and challenges

export type CircuitScene = {
  kind: "circuit";
  parts: Placed[];
  width: number;
  height: number;
  bulbs: string[];
} & (
  | { mode: "rank"; power: Record<string, number> }
  | { mode: "switch"; before: Record<string, number>; after: Record<string, number> }
  | { mode: "rc"; trace: Trace; doubled: Trace; tau: number }
);

export type CircuitInstance = PredictInstance<CircuitScene>;

const LETTERS = ["A", "B", "C", "D", "E"];
const B = (): Part => ({ kind: "bulb", id: "" });
const K = (): Part => ({ kind: "switch", id: "k" });
const CAP = (): Part => ({ kind: "capacitor", id: "cap" });

/** Shuffle branch order (it never matters) and name the bulbs A, B, C… left to right, top to bottom. */
function prepare(r: () => number, t: Tree): Tree {
  const mix = (n: Tree): Tree => (isPart(n) ? { ...n } : "s" in n ? { s: shuffle(r, n.s.map(mix)) } : { p: shuffle(r, n.p.map(mix)) });
  const out = mix(t);
  const { parts } = layout(out);
  const bulbs = parts.filter((p) => p.kind === "bulb").sort((a, b) => a.a[0] - b.a[0] || a.a[1] - b.a[1]);
  const names = new Map(bulbs.map((p, i) => [`${p.a}`, LETTERS[i]!]));
  // Name by position after layout so the letters read naturally on the diagram.
  const rename = (n: Tree, x: number, y: number): Tree => {
    if (isPart(n)) return n.kind === "bulb" ? { ...n, id: names.get(`${x},${y}`)! } : n;
    if ("s" in n) {
      let cx = x;
      return {
        s: n.s.map((k) => {
          const res = rename(k, cx, y);
          cx += size(k).w;
          return res;
        }),
      };
    }
    let cy = y;
    return {
      p: n.p.map((k) => {
        const res = rename(k, x + 0.5, cy);
        cy += size(k).h;
        return res;
      }),
    };
  };
  return rename(out, 0.5, 0);
}

function sceneBase(t: Tree) {
  const { parts, width, height } = layout(t);
  const bulbs = parts.filter((p) => p.kind === "bulb").map((p) => p.id).sort();
  return { kind: "circuit" as const, parts, width, height, bulbs };
}

const RANK_TREES: Tree[] = [
  { s: [B(), { p: [B(), B()] }] },
  { p: [B(), { s: [B(), B()] }] },
  { s: [B(), { p: [B(), { s: [B(), B()] }] }] },
  { s: [B(), B(), { p: [B(), B()] }] },
  { s: [{ p: [B(), B(), B()] }, B()] },
  { p: [{ s: [B(), B()] }, { s: [B(), { p: [B(), B()] }] }] },
  { s: [{ p: [B(), B()] }, { p: [B(), B()] }] },
  { s: [B(), { p: [{ s: [B(), B()] }, B()] }] },
];

const SWITCH_TREES: Tree[] = [
  { s: [B(), { p: [B(), K()] }] },
  { s: [B(), { p: [B(), { s: [K(), B()] }] }] },
  { p: [B(), { s: [B(), K()] }] },
  { p: [{ s: [B(), { p: [B(), K()] }] }, B()] },
  { s: [{ p: [B(), B()] }, { p: [B(), K()] }] },
  { s: [B(), { p: [{ s: [B(), K()] }, B()] }] },
  { s: [B(), { p: [{ s: [B(), B()] }, K()] }] },
];

const CHANGE = [
  { id: "brighter", label: "Gets brighter" },
  { id: "dimmer", label: "Gets dimmer" },
  { id: "same", label: "No change" },
  { id: "out", label: "Goes out" },
  { id: "on", label: "Lights up" },
];

const OFF = 1e-6 * FULL;

export function change(before: number, after: number): string {
  if (before <= OFF && after <= OFF) return "same";
  if (before <= OFF) return "on";
  if (after <= OFF) return "out";
  if (tie(before, after)) return "same";
  return after > before ? "brighter" : "dimmer";
}

const SHAPES = [
  { id: "fade-out", label: "Bright, then fades out" },
  { id: "fade-steady", label: "Bright, then dims to a steady glow" },
  { id: "grow", label: "Starts dark, then brightens" },
  { id: "steady", label: "Steady the whole time" },
  { id: "never", label: "Never lights" },
];

export function shapeOf(p: number[]): string {
  const first = p[0]!;
  const last = p[p.length - 1]!;
  const max = Math.max(...p);
  if (max <= OFF) return "never";
  if (tie(first, last)) return "steady";
  if (first > last) return last <= 0.02 * first ? "fade-out" : "fade-steady";
  return "grow";
}

/** Time for a trace to cover 63% of its change: the time constant, measured. */
export function settleTime(tr: Trace, id: string): number {
  const p = tr.power[id]!;
  // Power goes as current squared; work in sqrt(power) so the 63% point is the current's time constant.
  const s = p.map(Math.sqrt);
  const goal = s[0]! + 0.632 * (s[s.length - 1]! - s[0]!);
  for (let i = 1; i < s.length; i++) if ((s[i - 1]! - goal) * (s[i]! - goal) <= 0) return tr.t[i]!;
  return NaN;
}

const RC_TREES: Tree[] = [
  { s: [K(), B(), CAP()] },
  { s: [K(), B(), { p: [B(), CAP()] }] },
  { p: [{ s: [K(), B()] }, { s: [K(), B(), CAP()] }] },
  { s: [K(), { p: [B(), { s: [B(), CAP()] }] }] },
];

type C = PredictChallenge<CircuitScene>;

export const circuitChallenges: C[] = [
  predictChallenge<CircuitScene>({
    id: "rank-bulbs",
    version: 1,
    title: "Rank the bulbs",
    skills: ["circ.series-parallel", { id: "phys.electricity", weight: 0.25 }],
    rating: 1250,
    make: (r, seed) => {
      const tree = prepare(r, pick(r, RANK_TREES));
      const base = sceneBase(tree);
      const { power } = solveCircuit(base.parts);
      const q: Question = {
        id: "rank",
        kind: "rank",
        label: "Ranking",
        prompt: "Rank the bulbs from brightest (1) to dimmest. Bulbs that glow the same get the same number.",
        items: base.bulbs.map((id) => ({ id, label: id })),
        values: base.bulbs.map((id) => power[id]!),
        more: "brighter",
      };
      return {
        seed,
        goal: "All the bulbs are identical and the battery is ideal. Before you connect it, rank how bright each bulb will glow.",
        scene: { ...base, mode: "rank", power },
        questions: [q],
        takeaway: "Current splits at a junction and rejoins after; bulbs in one unbranched path share the same current, so they always match.",
      };
    },
    hints: () => [
      "Follow the current. Everything leaving the battery passes through any bulb that's on the main path before a split.",
      "A branch with two bulbs in series has twice the resistance of a branch with one, so it gets half the current. Brightness goes as current squared.",
    ],
  }),
  predictChallenge<CircuitScene>({
    id: "flip-switch",
    version: 1,
    title: "Close the switch",
    skills: ["circ.switching", { id: "circ.series-parallel", weight: 0.5 }],
    rating: 1400,
    make: (r, seed) => {
      const tree = prepare(r, pick(r, SWITCH_TREES));
      const base = sceneBase(tree);
      const before = solveCircuit(base.parts).power;
      const after = solveCircuit(base.parts, { closed: new Set(["k"]) }).power;
      const questions: ChoiceQuestion[] = base.bulbs.map((id) => ({
        id,
        kind: "choice",
        label: `Bulb ${id}`,
        prompt: `Bulb ${id}`,
        options: CHANGE,
        answer: change(before[id]!, after[id]!),
      }));
      return {
        seed,
        goal: "The bulbs are identical and the battery is ideal. The switch is open now; you can see how each bulb glows. What happens to each bulb when the switch closes?",
        scene: { ...base, mode: "switch", before, after },
        questions,
        takeaway: "A closed switch is a wire: current takes it and skips anything it bypasses. Adding a parallel path lowers the total resistance, so more current flows through the main line.",
      };
    },
    hints: (i) => [
      "A closed switch has no resistance. Anything wired directly across it gets no voltage and goes out.",
      "Closing the switch changes the total resistance the battery sees. Less resistance means more current through the bulbs on the main path.",
      i.scene.parts.some((p) => p.kind === "bulb" && p.a[1] === 0) && "With an ideal battery, a branch wired straight across the battery is unaffected by what happens in other branches.",
    ],
  }),
  predictChallenge<CircuitScene>({
    id: "capacitor-glow",
    version: 1,
    title: "Watch the capacitor",
    skills: ["circ.rc-transients", { id: "circ.switching", weight: 0.5 }],
    rating: 1550,
    make: (r, seed) => {
      const tree = prepare(r, pick(r, RC_TREES));
      const base = sceneBase(tree);
      const tEnd = 6;
      const trace = transient(base.parts, tEnd, 300);
      const doubled = transient(base.parts, tEnd, 300, 2 * FARADS);
      const changing = base.bulbs.find((id) => shapeOf(trace.power[id]!) !== "steady")!;
      const tau = settleTime(trace, changing);
      const ratio = settleTime(doubled, changing) / tau;
      const ratios = [0.5, 1, 2, 4];
      const nearest = ratios.reduce((best, x) => (Math.abs(Math.log(x / ratio)) < Math.abs(Math.log(best / ratio)) ? x : best));
      const questions: ChoiceQuestion[] = [
        ...base.bulbs.map(
          (id): ChoiceQuestion => ({
            id,
            kind: "choice",
            label: `Bulb ${id}`,
            prompt: `Bulb ${id} after the switch closes`,
            options: SHAPES,
            answer: shapeOf(trace.power[id]!),
          }),
        ),
        {
          id: "double",
          kind: "choice",
          label: "Bigger capacitor",
          prompt: `Swap in a capacitor twice as big. Bulb ${changing}'s change takes how long, compared with now?`,
          options: ratioOptions(ratios),
          answer: String(nearest),
        },
      ];
      return {
        seed,
        goal: "The capacitor starts empty and the switch closes at t = 0. Predict how each bulb behaves over the next few seconds.",
        scene: { ...base, mode: "rc", trace, doubled, tau },
        questions,
        takeaway: `An empty capacitor acts like a wire at first and like a break once it's full. Here the change took about ${n2(tau)} s; a bigger capacitor holds more charge, so filling it takes proportionally longer.`,
      };
    },
    hints: () => [
      "At the instant the switch closes, an empty capacitor has no voltage across it, so it behaves like a plain wire.",
      "Once it's full, no current flows through the capacitor at all: treat it as a gap in the wire.",
      "The time to fill is set by resistance × capacitance. Double either one and the time doubles.",
    ],
  }),
];


export const circuitsLab: Lab<PredictInstance<any>, PredictResponse> = {
  id: "circuits",
  name: "Circuits lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "predict",
  summary: "Predict how bulbs glow, then watch a circuit solver light them up: series vs parallel, switches that short and split, capacitors that fill, and AC: phase, filters and resonance.",
  challenges: [...circuitChallenges, ...acChallenges],
};
