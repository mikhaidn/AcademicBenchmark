import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback, Lab } from "../types.ts";
import type { Point, Viewport } from "../graphing/index.ts";

/**
 * The motion lab: a projectile launcher and a spring, used for "predict, then
 * run it" challenges. Every rated challenge commits the student to an answer
 * before the simulation shows anything, so the rating can't be earned by
 * nudging a slider until the ball lands on the target.
 */

export const G = 9.8;

/** One run of the launcher. Mass is there on purpose: it changes nothing. */
export interface Launch {
  angle: number; // degrees above horizontal
  speed: number; // m/s
  height: number; // launch height, m
  mass: number; // kg
}

export type Variable = keyof Launch;

export const VARIABLES: { id: Variable; label: string; unit: string }[] = [
  { id: "angle", label: "Launch angle", unit: "°" },
  { id: "speed", label: "Launch speed", unit: "m/s" },
  { id: "height", label: "Launch height", unit: "m" },
  { id: "mass", label: "Ball mass", unit: "kg" },
];

/** The settings a student can pick from in a fair-test challenge. */
export const OPTIONS: Record<Variable, number[]> = {
  angle: [30, 45, 60],
  speed: [10, 15, 20],
  height: [0, 5, 10],
  mass: [0.5, 1, 2],
};

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Time until the ball comes back down to y = 0. */
export function flightTime(l: Launch): number {
  const vy = l.speed * Math.sin(rad(l.angle));
  return (vy + Math.sqrt(vy * vy + 2 * G * l.height)) / G;
}

/** Horizontal distance to where it lands. */
export const range = (l: Launch) => l.speed * Math.cos(rad(l.angle)) * flightTime(l);

/** Highest point above the ground. */
export function peak(l: Launch): number {
  const vy = Math.max(0, l.speed * Math.sin(rad(l.angle)));
  return l.height + (vy * vy) / (2 * G);
}

/** Height of the ball at horizontal distance x, NaN outside its flight. */
export function trajectory(l: Launch): (x: number) => number {
  const vx = l.speed * Math.cos(rad(l.angle));
  const R = range(l);
  return (x) => (x < 0 || x > R + 1e-9 ? NaN : l.height + x * Math.tan(rad(l.angle)) - (G * x * x) / (2 * vx * vx));
}

/** Least-squares slope of a line through the origin. */
export function slopeThroughOrigin(data: Point[]): number {
  const sxy = data.reduce((s, [x, y]) => s + x * y, 0);
  const sxx = data.reduce((s, [x]) => s + x * x, 0);
  return sxy / sxx;
}

/** Number for display: up to 2 decimals. */
export const n2 = (v: number) => String(Math.round(v * 100) / 100);

interface Base {
  seed: number;
  goal: string;
  view: Viewport;
}

export type MotionInstance = Base &
  (
    | { mode: "aim"; launch: Launch; solveFor: "angle" | "speed"; target: { x: number; halfWidth: number } }
    | { mode: "predict"; launch: Launch; ask: "range" | "time" | "peak" }
    | { mode: "fair-test"; variable: Variable; start: [Launch, Launch] }
    | { mode: "fit"; data: Point[]; askAt: number; xLabel: string; yLabel: string; unit: string }
  );

export type MotionResponse = { launch: Launch } | { value: string } | { runs: [Launch, Launch] };

/** Read a number out of what the student typed ("12.5", "12.5 m", "≈ 12.5"). */
export function readNumber(text: string): number | undefined {
  const m = text.replace(/,/g, "").match(/-?\d+(\.\d+)?|-?\.\d+/);
  return m ? Number(m[0]) : undefined;
}

/** The value a predict or fit challenge wants. */
export function expectedValue(inst: MotionInstance): number {
  if (inst.mode === "predict") return inst.ask === "range" ? range(inst.launch) : inst.ask === "time" ? flightTime(inst.launch) : peak(inst.launch);
  if (inst.mode === "fit") return slopeThroughOrigin(inst.data) * inst.askAt;
  throw new Error(`no single value for ${inst.mode}`);
}

/** How close a prediction must be. Fits are judged against the data's own trend, so a fair eyeballed line passes. */
export function tolerance(inst: MotionInstance): number {
  const want = expectedValue(inst);
  return inst.mode === "fit" ? Math.max(0.08 * Math.abs(want), 0.5) : Math.max(0.03 * Math.abs(want), 0.05);
}

const UNITS = { range: "m", time: "s", peak: "m" } as const;
const ASKED = { range: "lands", time: "is in the air", peak: "rises" } as const;

function checkMotion(inst: MotionInstance, res: MotionResponse): Feedback {
  if (inst.mode === "aim") {
    if (!("launch" in res)) return { correct: false, unreadable: true, message: "Set the launcher first." };
    const R = range(res.launch);
    const off = R - inst.target.x;
    if (Math.abs(off) <= inst.target.halfWidth) return { correct: true, message: `It landed at ${n2(R)} m, inside the target at ${n2(inst.target.x)} m.` };
    return { correct: false, message: `It landed at ${n2(R)} m, ${n2(Math.abs(off))} m ${off < 0 ? "short of" : "past"} the target at ${n2(inst.target.x)} m.` };
  }

  if (inst.mode === "fair-test") {
    if (!("runs" in res)) return { correct: false, unreadable: true, message: "Set up both runs first." };
    const [a, b] = res.runs;
    const differ = VARIABLES.filter((v) => a[v.id] !== b[v.id]);
    const tested = VARIABLES.find((v) => v.id === inst.variable)!;
    const results = `Run A landed at ${n2(range(a))} m and run B at ${n2(range(b))} m.`;
    if (differ.length === 1 && differ[0]!.id === inst.variable) {
      const note =
        inst.variable === "mass"
          ? " Same distance: with no air resistance, a ball's mass doesn't change its flight."
          : ` Only ${tested.label.toLowerCase()} changed, so it caused the difference.`;
      return { correct: true, message: `A fair test. ${results}${note}` };
    }
    if (!differ.length) return { correct: false, message: `Both runs are identical, so nothing is being tested. Change ${tested.label.toLowerCase()} in one run.` };
    const others = differ.filter((v) => v.id !== inst.variable).map((v) => v.label.toLowerCase());
    if (!differ.some((v) => v.id === inst.variable))
      return { correct: false, message: `${tested.label} is the same in both runs, so this can't test it. ${results}` };
    return { correct: false, message: `Not fair: ${others.join(" and ")} also ${others.length > 1 ? "change" : "changes"}, so you can't tell which one made the difference. ${results}` };
  }

  if (!("value" in res)) return { correct: false, unreadable: true, message: "Type a number." };
  if (!res.value.trim()) return { correct: false, unreadable: true, message: "Type your prediction first." };
  const got = readNumber(res.value);
  if (got === undefined) return { correct: false, unreadable: true, message: "That doesn't look like a number. Type something like 12.5." };
  const want = expectedValue(inst);
  const unit = inst.mode === "fit" ? inst.unit : UNITS[inst.ask];
  const ok = Math.abs(got - want) <= tolerance(inst);
  if (inst.mode === "fit") {
    return ok
      ? { correct: true, message: `The trend in the data predicts about ${n2(want)} ${unit}; you said ${n2(got)}.` }
      : { correct: false, message: `The trend in the data predicts about ${n2(want)} ${unit}, you said ${n2(got)}. Each step of 1 on the x axis adds about ${n2(slopeThroughOrigin(inst.data))} ${unit}.` };
  }
  return ok
    ? { correct: true, message: `It ${ASKED[inst.ask]} ${n2(want)} ${unit}; you predicted ${n2(got)}.` }
    : { correct: false, message: `It ${ASKED[inst.ask]} ${n2(want)} ${unit}, and you predicted ${n2(got)} ${unit}.` };
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const steps = (lo: number, hi: number, step = 1) => Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

/** A view that fits the flight with some room, gridded every `step` metres. */
function fieldView(xMax: number, yMax: number, xMin = 0): Viewport {
  const step = xMax > 60 ? 10 : xMax > 24 ? 5 : xMax > 12 ? 2 : 1;
  const top = Math.max(yMax * 1.25, xMax * 0.3);
  return { xMin: xMin - step, xMax: Math.ceil((xMax * 1.15) / step) * step, yMin: -step, yMax: Math.ceil(top / step) * step, step };
}

type MotionChallenge = Challenge<MotionInstance, MotionResponse>;

function challenge(c: Omit<MotionChallenge, "check" | "generate"> & { make: (r: () => number, seed: number) => MotionInstance }): MotionChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkMotion };
}

const launch = (l: Partial<Launch>): Launch => ({ angle: 45, speed: 15, height: 0, mass: 1, ...l });

export const motionChallenges: MotionChallenge[] = [
  challenge({
    id: "fair-test",
    version: 1,
    title: "Make it a fair test",
    skills: ["sci.variables", { id: "phys.kinematics", weight: 0.25 }],
    rating: 1200,
    make: (r, seed) => {
      const variable = pick(r, VARIABLES).id;
      const confound = pick(
        r,
        VARIABLES.filter((v) => v.id !== variable),
      ).id;
      const a = launch({ angle: pick(r, OPTIONS.angle), speed: pick(r, OPTIONS.speed), height: pick(r, OPTIONS.height), mass: pick(r, OPTIONS.mass) });
      const other = (v: Variable) => pick(r, OPTIONS[v].filter((x) => x !== a[v]));
      const b: Launch = { ...a, [variable]: other(variable), [confound]: other(confound) };
      const label = VARIABLES.find((v) => v.id === variable)!.label.toLowerCase();
      return {
        mode: "fair-test",
        seed,
        goal: `A classmate wants to find out whether ${label} changes how far the ball flies, and set up these two runs. Fix them so the test is fair, then run it.`,
        variable,
        start: [a, b],
        view: fieldView(40, 15),
      };
    },
    hints: (i) => [
      "In a fair test, only the thing you're testing changes. Everything else stays the same.",
      i.mode === "fair-test" ? `Run A and run B should differ only in ${VARIABLES.find((v) => v.id === i.variable)!.label.toLowerCase()}.` : "",
    ],
  }),
  challenge({
    id: "spring-fit",
    version: 1,
    title: "Predict from a spring's data",
    skills: ["sci.data", { id: "phys.forces", weight: 0.5 }],
    rating: 1300,
    make: (r, seed) => {
      const perN = pick(r, [0.8, 1.2, 1.5, 2, 2.5, 3]);
      const noise = 0.06 * perN;
      const forces = [1, 2, 3, 4, 5, 6];
      const data = forces.map((f) => [f, Math.round((perN * f + (r() * 2 - 1) * noise * 2) * 10) / 10] as Point);
      const askAt = pick(r, [8, 9, 10]);
      const yMax = perN * 11;
      const step = yMax > 24 ? 5 : yMax > 12 ? 2 : 1;
      return {
        mode: "fit",
        seed,
        goal: `You hung weights on a spring and measured how far it stretched. Use the trend to predict the stretch for a ${askAt} N weight.`,
        data,
        askAt,
        xLabel: "Force (N)",
        yLabel: "Stretch (cm)",
        unit: "cm",
        view: { xMin: -1, xMax: 11, yMin: -step, yMax: Math.ceil(yMax / step) * step, step },
      };
    },
    hints: (i) => [
      "Measurements wobble a little. Look at the overall trend, not one point.",
      i.mode === "fit" ? `The stretch grows by about the same amount for each extra newton. From 0 N to 6 N it goes from 0 to about ${n2(i.data[5]![1])} cm.` : "",
    ],
  }),
  challenge({
    id: "off-the-edge",
    version: 1,
    title: "Off the edge",
    skills: ["phys.kinematics"],
    rating: 1400,
    make: (r, seed) => {
      const l = launch({ angle: 0, speed: pick(r, steps(3, 12)), height: pick(r, [5, 10, 20, 30, 45]) });
      const R = range(l);
      return {
        mode: "predict",
        seed,
        goal: `A ball rolls off a ${l.height} m ledge at ${l.speed} m/s. How far from the foot of the ledge does it land? (g = 9.8 m/s²)`,
        launch: l,
        ask: "range",
        view: fieldView(R, l.height),
      };
    },
    hints: (i) => [
      "Sideways and downward motion are independent. The fall time depends only on the height.",
      i.mode === "predict" ? `Fall time: t = √(2h / g) = √(2 × ${i.launch.height} / 9.8) ≈ ${n2(flightTime(i.launch))} s. Distance = speed × time.` : "",
    ],
  }),
  challenge({
    id: "predict-flight",
    version: 1,
    title: "Predict the flight",
    skills: ["phys.kinematics", { id: "trig.unit-circle", weight: 0.5 }],
    rating: 1550,
    make: (r, seed) => {
      const l = launch({ angle: pick(r, [20, 30, 37, 45, 53, 60, 70]), speed: pick(r, steps(10, 25)) });
      const ask = pick(r, ["range", "time", "peak"] as const);
      const what = ask === "range" ? "How far away does it land, in metres?" : ask === "time" ? "How long is it in the air, in seconds?" : "How high does it rise, in metres?";
      return {
        mode: "predict",
        seed,
        goal: `A ball is launched from the ground at ${l.speed} m/s, ${l.angle}° above horizontal. ${what} (g = 9.8 m/s²)`,
        launch: l,
        ask,
        view: fieldView(range(l), peak(l)),
      };
    },
    hints: (i) => {
      if (i.mode !== "predict") return [];
      const vx = i.launch.speed * Math.cos(rad(i.launch.angle));
      const vy = i.launch.speed * Math.sin(rad(i.launch.angle));
      return [
        `Split the launch speed: vx = v cos θ ≈ ${n2(vx)} m/s and vy = v sin θ ≈ ${n2(vy)} m/s.`,
        i.ask === "peak" ? "At the top, vertical speed is 0: height = vy² / (2g)." : `Time in the air is 2·vy / g ≈ ${n2(flightTime(i.launch))} s.${i.ask === "range" ? " Distance = vx × time." : ""}`,
      ];
    },
  }),
  challenge({
    id: "aim-speed",
    version: 1,
    title: "Hit the target: set the speed",
    skills: ["phys.kinematics", { id: "trig.unit-circle", weight: 0.5 }],
    rating: 1600,
    make: (r, seed) => {
      const angle = pick(r, [30, 40, 45, 50, 60]);
      const speed = pick(r, steps(10, 22, 0.5));
      const x = range(launch({ angle, speed }));
      return {
        mode: "aim",
        seed,
        goal: `The launcher is fixed at ${angle}°. Work out the launch speed that lands the ball on the target ${n2(x)} m away. You get one shot. (g = 9.8 m/s²)`,
        launch: launch({ angle, speed: 15 }),
        solveFor: "speed",
        target: { x, halfWidth: Math.max(0.6, 0.025 * x) },
        view: fieldView(x * 1.1, x * 0.35),
      };
    },
    hints: (i) => [
      "On level ground the range is R = v² sin(2θ) / g. Solve it for v.",
      i.mode === "aim" ? `v = √(R·g / sin 2θ) = √(${n2(i.target.x)} × 9.8 / sin ${2 * i.launch.angle}°).` : "",
    ],
  }),
  challenge({
    id: "aim-angle",
    version: 1,
    title: "Hit the target: set the angle",
    skills: ["phys.kinematics", { id: "trig.equations", weight: 0.5 }],
    rating: 1700,
    make: (r, seed) => {
      const speed = pick(r, [15, 18, 20, 22, 25]);
      // Away from 45°, where every angle lands in nearly the same place.
      const angle = pick(r, [...steps(15, 32), ...steps(58, 75)]);
      const x = range(launch({ angle, speed }));
      return {
        mode: "aim",
        seed,
        goal: `The launcher fires at ${speed} m/s. Work out an angle that lands the ball on the target ${n2(x)} m away. You get one shot. (g = 9.8 m/s²)`,
        launch: launch({ angle: 45, speed }),
        solveFor: "angle",
        target: { x, halfWidth: 0.6 },
        view: fieldView(Math.max(x, (speed * speed) / G) * 1.05, (speed * speed) / (2 * G)),
      };
    },
    hints: (i) => [
      "On level ground, R = v² sin(2θ) / g, so sin(2θ) = R·g / v².",
      i.mode === "aim" ? `sin(2θ) = ${n2(i.target.x)} × 9.8 / ${i.launch.speed}² ≈ ${n2((i.target.x * G) / i.launch.speed ** 2)}. Two angles work: θ and 90° − θ.` : "",
    ],
  }),
].map((c) => ({ ...c, hints: (i: MotionInstance) => c.hints(i).filter(Boolean) }));

/** The response a challenge starts from. Fair tests start from the classmate's flawed setup. */
export function initialResponse(inst: MotionInstance): MotionResponse {
  if (inst.mode === "aim") return { launch: { ...inst.launch } };
  if (inst.mode === "fair-test") return { runs: [{ ...inst.start[0] }, { ...inst.start[1] }] };
  return { value: "" };
}

export const motionLab: Lab<MotionInstance, MotionResponse> = {
  id: "motion",
  name: "Motion lab",
  subject: "science",
  reasoning: "experimental",
  summary: "Predict first, then run the experiment: launch projectiles, design fair tests and read trends from data.",
  challenges: motionChallenges,
};
