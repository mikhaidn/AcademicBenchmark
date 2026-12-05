import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback, Lab } from "../types.ts";
import type { Point, Viewport } from "../graphing/index.ts";

/**
 * Motion graphs: translate between a walk described in words and its
 * position-time or velocity-time graph. Building a graph shows nothing to
 * compare against until Check.
 */

/** One leg of a walk: how long it lasts and the velocity (m/s, + is away from the sensor). */
export interface Leg {
  dt: number;
  v: number;
}

export interface Walk {
  start: number;
  legs: Leg[];
}

/** The corners of the position-time graph, starting at t = 0. */
export function corners(w: Walk): Point[] {
  const out: Point[] = [[0, w.start]];
  let t = 0;
  let x = w.start;
  for (const l of w.legs) {
    t += l.dt;
    x += l.v * l.dt;
    out.push([t, x]);
  }
  return out;
}

/** Position at time t, NaN outside the walk. */
export function positionAt(w: Walk): (t: number) => number {
  const c = corners(w);
  return (t) => {
    if (t < 0 || t > c[c.length - 1]![0] + 1e-9) return NaN;
    for (let i = 1; i < c.length; i++) {
      const [t0, x0] = c[i - 1]!;
      const [t1, x1] = c[i]!;
      if (t <= t1 + 1e-9) return x0 + ((x1 - x0) * (t - t0)) / (t1 - t0);
    }
    return NaN;
  };
}

/** Velocity at time t (step function), NaN outside the walk. */
export function velocityAt(w: Walk): (t: number) => number {
  return (t) => {
    let end = 0;
    for (const l of w.legs) {
      if (t >= end && t < end + l.dt) return l.v;
      end += l.dt;
    }
    return t === end ? w.legs[w.legs.length - 1]!.v : NaN;
  };
}

const ORDINAL = ["first", "second", "third", "fourth"];

function legText(l: Leg): string {
  if (l.v === 0) return `stands still for ${l.dt} s`;
  return `walks ${l.v > 0 ? "away from" : "back toward"} the sensor at ${Math.abs(l.v)} m/s for ${l.dt} s`;
}

/** The walk in words, e.g. "Starts 2 m from the sensor, walks away ... then stands still ...". */
export function story(w: Walk): string {
  const legs = w.legs.map(legText);
  const last = legs.pop()!;
  return `Starts ${w.start} m from the sensor, ${legs.join(", ")}${legs.length ? ", then " : ""}${last}.`;
}

export type MotionGraphInstance = {
  seed: number;
  goal: string;
  walk: Walk;
  view: Viewport;
} & ({ mode: "build" } | { mode: "speed"; leg: number } | { mode: "story"; choices: string[]; answer: number } | { mode: "displacement" });

export type MotionGraphResponse = { points: Point[] } | { value: string } | { choice?: number };

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

/** A random walk of `n` legs that stays between 0 and 10 m and ends by t = 10 s. */
function randomWalk(r: () => number, n: number, opts: { stop?: boolean; maxSpeed?: number } = {}): Walk {
  for (;;) {
    const start = pick(r, [0, 0, 1, 2, 3]);
    const stopAt = opts.stop ? Math.floor(r() * n) : -1;
    const legs: Leg[] = Array.from({ length: n }, (_, i) => ({
      dt: pick(r, [1, 2, 2, 3, 4]),
      v: i === stopAt ? 0 : pick(r, [-3, -2, -1, 1, 2, 3].filter((v) => Math.abs(v) <= (opts.maxSpeed ?? 3))),
    }));
    const c = corners({ start, legs });
    const T = c[c.length - 1]![0];
    if (T > 10 || T < 5) continue;
    if (c.some(([, x]) => x < 0 || x > 10)) continue;
    // Consecutive legs must differ, or the graph has a corner nobody can see.
    if (legs.some((l, i) => i > 0 && l.v === legs[i - 1]!.v)) continue;
    return { start, legs };
  }
}

const VIEW: Viewport = { xMin: -1, xMax: 11, yMin: -1, yMax: 11 };

function checkMG(inst: MotionGraphInstance, res: MotionGraphResponse): Feedback {
  if (inst.mode === "build") {
    if (!("points" in res)) return { correct: false, unreadable: true, message: "Drag the corners to draw the graph." };
    const want = corners(inst.walk).slice(1);
    const got = [...res.points].sort((a, b) => a[0] - b[0]);
    const wrong = want.findIndex(([t, x], i) => got[i]?.[0] !== t || got[i]?.[1] !== x);
    if (wrong < 0) return { correct: true, message: `Every corner matches the story: ${want.map(([t, x]) => `(${t} s, ${x} m)`).join(", ")}.` };
    const [t, x] = want[wrong]!;
    return { correct: false, message: `The ${ORDINAL[wrong]} leg should end at ${t} s and ${x} m, but your corner is at ${got[wrong]![0]} s and ${got[wrong]![1]} m.` };
  }
  if (inst.mode === "story") {
    if (!("choice" in res) || res.choice === undefined) return { correct: false, unreadable: true, message: "Pick a story." };
    return res.choice === inst.answer
      ? { correct: true, message: "That story matches every segment of the graph." }
      : { correct: false, message: `The graph tells this story: ${inst.choices[inst.answer]}` };
  }
  if (!("value" in res)) return { correct: false, unreadable: true, message: "Type a number." };
  if (!res.value.trim()) return { correct: false, unreadable: true, message: "Type your answer first." };
  const got = Number(res.value.replace(/[^\d.\-]/g, ""));
  if (!Number.isFinite(got)) return { correct: false, unreadable: true, message: "That doesn't look like a number." };
  if (inst.mode === "speed") {
    const l = inst.walk.legs[inst.leg]!;
    const want = Math.abs(l.v);
    return Math.abs(Math.abs(got) - want) < 0.01
      ? { correct: true, message: `Speed is the steepness: ${Math.abs(l.v * l.dt)} m in ${l.dt} s is ${want} m/s.` }
      : { correct: false, message: `It moves ${Math.abs(l.v * l.dt)} m in ${l.dt} s, so the speed is ${want} m/s.` };
  }
  const end = corners(inst.walk).at(-1)![1];
  const want = end - inst.walk.start;
  const parts = inst.walk.legs.map((l) => `${l.v} × ${l.dt}`).join(" + ");
  return Math.abs(got - want) < 0.01
    ? { correct: true, message: `The signed areas add up: ${parts} = ${want} m.` }
    : { correct: false, message: `Add the signed areas of the rectangles: ${parts} = ${want} m.` };
}

type MGChallenge = Challenge<MotionGraphInstance, MotionGraphResponse>;

function challenge(c: Omit<MGChallenge, "check" | "generate"> & { make: (r: () => number, seed: number) => MotionGraphInstance }): MGChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkMG };
}

/** Wrong stories that each break one thing: direction, speed, or a stop. */
function distractors(r: () => number, w: Walk): string[] {
  const right = story(w);
  const flipped = story({ ...w, legs: w.legs.map((l) => ({ ...l, v: -l.v })) });
  const faster = story({ ...w, legs: w.legs.map((l) => ({ ...l, v: l.v * 2 })) });
  const timesSwapped = story({ ...w, legs: w.legs.map((l, i) => ({ v: l.v, dt: w.legs[(i + 1) % w.legs.length]!.dt })) });
  const stopMoves = story({ ...w, legs: w.legs.map((l) => (l.v === 0 ? { ...l, v: 1 } : l)) });
  const oneFlipped = story({ ...w, legs: w.legs.map((l, i) => (i === w.legs.length - 1 ? { ...l, v: -l.v } : l)) });
  const out = [...new Set([flipped, oneFlipped, timesSwapped, faster, stopMoves])].filter((s) => s !== right);
  // Shuffle deterministically, keep three.
  return out.sort(() => r() - 0.5).slice(0, 3);
}

export const motionGraphChallenges: MGChallenge[] = [
  challenge({
    id: "build-walk",
    version: 1,
    title: "Build the walk",
    skills: ["phys.kinematics", { id: "alg.linear-equations", weight: 0.5 }],
    rating: 1350,
    make: (r, seed) => {
      const walk = randomWalk(r, 3, { stop: r() < 0.6 });
      return { mode: "build", seed, goal: `A student walks in front of a motion sensor. ${story(walk)} Drag the corners to draw the position-time graph.`, walk, view: VIEW };
    },
    hints: (i) => [
      "Position goes up when walking away, down when walking back, and stays flat when standing still.",
      `The first leg ends at ${i.walk.legs[0]!.dt} s. Distance moved = speed × time.`,
    ],
  }),
  challenge({
    id: "read-speed",
    version: 1,
    title: "Read the speed",
    skills: ["phys.kinematics", { id: "alg.linear-equations", weight: 0.5 }],
    rating: 1250,
    make: (r, seed) => {
      const walk = randomWalk(r, 3);
      const leg = Math.floor(r() * 3);
      return { mode: "speed", seed, goal: `Here is a walker's position-time graph. What is their speed during the ${ORDINAL[leg]} part, in m/s?`, walk, leg, view: VIEW };
    },
    hints: (i) => {
      const c = corners(i.walk);
      const [t0, x0] = c[i.mode === "speed" ? i.leg : 0]!;
      return ["Speed is how steep the line is: change in position divided by change in time.", `That part starts at (${t0} s, ${x0} m).`];
    },
  }),
  challenge({
    id: "which-story",
    version: 1,
    title: "Which story fits?",
    skills: ["phys.kinematics"],
    rating: 1300,
    make: (r, seed) => {
      for (;;) {
        const walk = randomWalk(r, 3, { stop: true, maxSpeed: 2 });
        const wrong = distractors(r, walk);
        if (wrong.length < 3) continue;
        const answer = Math.floor(r() * 4);
        const choices = [...wrong];
        choices.splice(answer, 0, story(walk));
        return { mode: "story", seed, goal: "Which walk does this position-time graph show?", walk, choices, answer, view: VIEW };
      }
    },
    hints: () => ["Read it one segment at a time: up means away, down means back, flat means standing still.", "Steeper means faster: check how many metres each segment covers per second."],
  }),
  challenge({
    id: "velocity-to-position",
    version: 1,
    title: "From velocity to position",
    skills: ["phys.kinematics"],
    rating: 1450,
    make: (r, seed) => {
      const walk = randomWalk(r, 3);
      return {
        mode: "displacement",
        seed,
        goal: "Here is a walker's velocity-time graph. How far from their starting point do they end up, in metres? (Negative if they end up behind it.)",
        walk,
        view: { xMin: -1, xMax: 11, yMin: -4, yMax: 4 },
      };
    },
    hints: (i) => ["Displacement is the area between the velocity graph and the time axis. Area below the axis counts as negative.", `The first rectangle is ${i.walk.legs[0]!.v} m/s × ${i.walk.legs[0]!.dt} s.`],
  }),
];

export function initialMGResponse(inst: MotionGraphInstance): MotionGraphResponse {
  if (inst.mode === "build") return { points: [[3, 0], [6, 0], [9, 0]] };
  if (inst.mode === "story") return {};
  return { value: "" };
}

export const motionGraphsLab: Lab<MotionGraphInstance, MotionGraphResponse> = {
  id: "motion-graphs",
  name: "Motion graphs lab",
  subject: "science",
  reasoning: "graphical",
  bench: "motion-graphs",
  summary: "Turn a walk into a graph and a graph into a walk: position, speed and velocity.",
  challenges: motionGraphChallenges,
};
