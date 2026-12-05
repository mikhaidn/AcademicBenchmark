import type { Lab } from "../types.ts";
import { niceMax, thin, type ChartScene } from "../sim/chart.ts";
import { n1, n2, pick, predictChallenge, ratioOptions, type PredictChallenge, type PredictInstance, type PredictResponse, type Question } from "../sim/predict.ts";

/**
 * The kinetics lab. Reactions are simulated molecule by molecule with the
 * Gillespie stochastic simulation algorithm (seeded, so a seed replays the
 * same run), next to the smooth rate-law curve from an RK4 integration. The
 * noisy trace is the point: a reaction is lots of individual random events.
 */

export const R_GAS = 8.314;

/** Molecules per 1 mol/L in the simulated volume. */
export const OMEGA = 300;

export interface Reaction {
  /** Species consumed, one molecule per event. */
  from: "A" | "B";
  to: "A" | "B" | "P";
  k: number;
  /** Rate law order in `from`: rate = k[from]^order, in mol/(L·s). */
  order: 0 | 1 | 2;
}

export interface SsaResult {
  t: number[];
  counts: Record<"A" | "B" | "P", number[]>;
  /** Events per reaction during [from, to] of `window`. */
  events: number[];
}

/** Gillespie SSA, sampled on a regular grid. */
export function ssa(r: () => number, start: Partial<Record<"A" | "B" | "P", number>>, rxns: Reaction[], tEnd: number, samples = 200, window?: [number, number]): SsaResult {
  const n = { A: start.A ?? 0, B: start.B ?? 0, P: start.P ?? 0 };
  const out: SsaResult = { t: [], counts: { A: [], B: [], P: [] }, events: rxns.map(() => 0) };
  const record = (t: number) => {
    out.t.push(t);
    out.counts.A.push(n.A);
    out.counts.B.push(n.B);
    out.counts.P.push(n.P);
  };
  let t = 0;
  let next = 0;
  const dtS = tEnd / samples;
  record(0);
  next = dtS;
  for (let guard = 0; guard < 2e6; guard++) {
    const a = rxns.map((x) => {
      const c = n[x.from];
      if (c <= 0) return 0;
      return OMEGA * x.k * (c / OMEGA) ** x.order;
    });
    const total = a.reduce((s, v) => s + v, 0);
    const tau = total > 0 ? -Math.log(1 - r()) / total : Infinity;
    while (next <= tEnd + 1e-9 && t + tau > next) {
      record(next);
      next += dtS;
    }
    if (next > tEnd + 1e-9) break;
    t += tau;
    let pickAt = r() * total;
    let j = 0;
    while (j < a.length - 1 && pickAt >= a[j]!) pickAt -= a[j++]!;
    const x = rxns[j]!;
    n[x.from]--;
    n[x.to]++;
    if (window && t >= window[0] && t <= window[1]) out.events[j]!++;
  }
  return out;
}

/** RK4 for the rate-law ODEs. Returns concentrations on a grid. */
export function ode(start: Partial<Record<"A" | "B" | "P", number>>, rxns: Reaction[], tEnd: number, steps = 2000) {
  const f = (y: number[]) => {
    const d = [0, 0, 0];
    const idx = { A: 0, B: 1, P: 2 };
    for (const x of rxns) {
      const c = Math.max(0, y[idx[x.from]]!);
      const rate = x.order === 0 ? (c > 1e-9 ? x.k : 0) : x.k * c ** x.order;
      d[idx[x.from]]! -= rate;
      d[idx[x.to]]! += rate;
    }
    return d;
  };
  let y = [start.A ?? 0, start.B ?? 0, start.P ?? 0];
  const h = tEnd / steps;
  const t: number[] = [0];
  const ys: number[][] = [y];
  for (let i = 1; i <= steps; i++) {
    const k1 = f(y);
    const k2 = f(y.map((v, j) => v + (h / 2) * k1[j]!));
    const k3 = f(y.map((v, j) => v + (h / 2) * k2[j]!));
    const k4 = f(y.map((v, j) => v + h * k3[j]!));
    y = y.map((v, j) => Math.max(0, v + (h / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!)));
    t.push(i * h);
    ys.push(y);
  }
  return { t, A: ys.map((v) => v[0]!), B: ys.map((v) => v[1]!), P: ys.map((v) => v[2]!) };
}

/** First time a series falls to half its starting value (linear interpolation). */
export function halfLife(t: number[], y: number[]): number {
  const half = y[0]! / 2;
  for (let i = 1; i < y.length; i++) if (y[i]! <= half) return t[i - 1]! + ((t[i]! - t[i - 1]!) * (y[i - 1]! - half)) / (y[i - 1]! - y[i]!);
  return NaN;
}

export const arrhenius = (EaKJ: number, T1C: number, T2C: number) => Math.exp(((EaKJ * 1000) / R_GAS) * (1 / (T1C + 273.15) - 1 / (T2C + 273.15)));

const nearestOf = (xs: number[], v: number) => xs.reduce((best, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(best / v)) ? x : best));

const conc = (r: SsaResult, s: "A" | "B" | "P"): [number, number][] => r.t.map((t, i) => [t, r.counts[s][i]! / OMEGA]);
const curve = (o: { t: number[] } & Record<"A" | "B" | "P", number[]>, s: "A" | "B" | "P"): [number, number][] => thin(o.t.map((t, i) => [t, o[s][i]!]));

export type KineticsInstance = PredictInstance<ChartScene>;
type C = PredictChallenge<ChartScene>;

const ORDER_NAME = ["zero order", "first order", "second order"];
const RATE_LAW = ["rate = k", "rate = k[A]", "rate = k[A]²"];

export const kineticsChallenges: C[] = [
  predictChallenge<ChartScene>({
    id: "half-life",
    version: 1,
    title: "Halving, again and again",
    skills: ["kin.half-life", { id: "alg.exponents-logs", weight: 0.25 }],
    rating: 1250,
    make: (r, seed) => {
      const h = pick(r, [10, 15, 20, 30]);
      const k = Math.LN2 / h;
      const nHalves = pick(r, [2, 3, 4]);
      const askTime = r() < 0.4;
      const tEnd = h * 5;
      const rx: Reaction[] = [{ from: "A", to: "P", k, order: 1 }];
      const run1 = ssa(r, { A: OMEGA }, rx, tEnd);
      const run2 = ssa(r, { A: 2 * OMEGA }, rx, tEnd);
      const o1 = ode({ A: 1 }, rx, tEnd);
      const o2 = ode({ A: 2 }, rx, tEnd);
      const hRatio = halfLife(o2.t, o2.A) / halfLife(o1.t, o1.A);
      const left = 100 / 2 ** nHalves;
      const q1: Question = askTime
        ? { id: "time", kind: "number", label: "Time", prompt: `How long until only ${n2(left)}% is left?`, unit: "s", answer: nHalves * h, tolerance: Math.max(2, 0.06 * nHalves * h) }
        : { id: "left", kind: "number", label: "Amount left", prompt: `What percent of the starting amount is left at ${nHalves * h} s?`, unit: "%", answer: left, tolerance: 2.5 };
      return {
        seed,
        goal: `A first-order reaction A → P loses half its A in ${h} s. Predict, then watch ${OMEGA} molecules react one random event at a time.`,
        scene: {
          kind: "chart",
          setup: [
            { title: "Reaction", rows: [["Rate law", "rate = k[A] (first order)"], ["Half-life", `${h} s`], ["Start", "[A] = 1.0 mol/L"]] },
          ],
          chart: {
            x: "time (s)",
            y: "[A] (mol/L)",
            xMax: tEnd,
            yMin: 0,
            yMax: 2,
            series: [
              { label: "Start 1.0 M (molecules)", color: 0, pts: conc(run1, "A") },
              { label: "Start 2.0 M (molecules)", color: 1, pts: conc(run2, "A") },
              { label: "Rate law", color: 3, dashed: true, pts: curve(o1, "A") },
              { label: "Rate law", color: 3, dashed: true, pts: curve(o2, "A") },
            ],
          },
          notes: [`Half-life measured from the curves: ${n1(halfLife(o1.t, o1.A))} s starting at 1.0 M and ${n1(halfLife(o2.t, o2.A))} s starting at 2.0 M.`],
        },
        questions: [
          q1,
          { id: "double", kind: "choice", label: "Double start", prompt: "Starting with twice as much A, the half-life is…", options: ratioOptions([0.5, 1, 2]), answer: String(nearestOf([0.5, 1, 2], hRatio)) },
        ],
        takeaway: "In a first-order reaction every molecule has the same chance per second of reacting, so a fixed fraction goes each half-life no matter how much you start with.",
      };
    },
    hints: () => ["After one half-life, 50% is left. After another, half of that.", "Each molecule reacts on its own, at random. Does having more neighbours change one molecule's odds?"],
  }),
  predictChallenge<ChartScene>({
    id: "rate-order",
    version: 1,
    title: "Double the concentration",
    skills: ["kin.rate-laws", { id: "kin.half-life", weight: 0.5 }],
    rating: 1450,
    make: (r, seed) => {
      const order = pick(r, [0, 1, 2] as const);
      const k = order === 0 ? 0.01 : order === 1 ? 0.02 : 0.02;
      const rx: Reaction[] = [{ from: "A", to: "P", k, order }];
      const probe = ode({ A: 1 }, rx, 4000, 4000);
      const tEnd = Math.min(400, niceMax(halfLife(probe.t, probe.A) * 2.5));
      const o1 = ode({ A: 1 }, rx, tEnd);
      const o2 = ode({ A: 2 }, rx, tEnd);
      const run1 = ssa(r, { A: OMEGA }, rx, tEnd);
      const run2 = ssa(r, { A: 2 * OMEGA }, rx, tEnd);
      const initRate = (o: typeof o1) => (o.A[0]! - o.A[1]!) / (o.t[1]! - o.t[0]!);
      const rateRatio = initRate(o2) / initRate(o1);
      const h1 = halfLife(o1.t, o1.A);
      const h2 = halfLife(o2.t, o2.A);
      return {
        seed,
        goal: `This reaction is ${ORDER_NAME[order]}: ${RATE_LAW[order]}. Run 1 starts at 1.0 mol/L; run 2 starts at 2.0 mol/L. Predict how run 2 differs.`,
        scene: {
          kind: "chart",
          setup: [{ title: "Reaction A → P", rows: [["Rate law", `${RATE_LAW[order]} (${ORDER_NAME[order]})`], ["Run 1", "[A] = 1.0 mol/L"], ["Run 2", "[A] = 2.0 mol/L"]] }],
          chart: {
            x: "time (s)",
            y: "[A] (mol/L)",
            xMax: tEnd,
            yMin: 0,
            yMax: 2,
            series: [
              { label: "Run 1 (molecules)", color: 0, pts: conc(run1, "A") },
              { label: "Run 2 (molecules)", color: 1, pts: conc(run2, "A") },
              { label: "Rate law", color: 3, dashed: true, pts: curve(o1, "A") },
              { label: "Rate law", color: 3, dashed: true, pts: curve(o2, "A") },
            ],
          },
          notes: [`Starting rate: run 2 is ×${n1(rateRatio)} run 1. Half-life: ${n1(h1)} s vs ${Number.isNaN(h2) ? "more than " + tEnd : n1(h2)} s.`],
        },
        questions: [
          { id: "rate", kind: "choice", label: "Starting rate", prompt: "Run 2's starting rate is…", options: ratioOptions([1, 2, 4]), answer: String(nearestOf([1, 2, 4], rateRatio)) },
          { id: "half", kind: "choice", label: "Half-life", prompt: "Run 2's half-life is…", options: ratioOptions([0.5, 1, 2]), answer: String(nearestOf([0.5, 1, 2], h2 / h1)) },
        ],
        takeaway:
          order === 0
            ? "Zero order: the rate is capped (say, by a saturated catalyst surface), so twice as much takes twice as long to halve."
            : order === 1
              ? "First order: twice the molecules, twice the events per second, so the same fraction goes per second and the half-life doesn't move."
              : "Second order: two molecules must meet, so doubling the crowd quadruples the rate, and the half-life halves.",
      };
    },
    hints: (i) => [
      "Put [A] = 2 into the rate law and compare with [A] = 1.",
      "Half-life is about how long it takes to use up half. Twice as much stuff, at a rate that's ×1, ×2 or ×4 faster…",
      i.goal.includes("second") && "For second order, A molecules have to collide. Twice as many molecules means each one finds a partner twice as often.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "arrhenius",
    version: 1,
    title: "Turn up the heat",
    skills: ["kin.arrhenius", { id: "kin.rate-laws", weight: 0.25 }],
    rating: 1550,
    make: (r, seed) => {
      const OPTS = [1.5, 2, 3, 5, 10, 20, 50];
      for (;;) {
        const Ea = pick(r, [20, 30, 40, 50, 60, 80, 100]);
        const T1 = pick(r, [20, 25]);
        const dT = pick(r, [10, 20, 30, 50]);
        const ratio = arrhenius(Ea, T1, T1 + dT);
        const near = nearestOf(OPTS, ratio);
        const others = OPTS.filter((x) => x !== near).map((x) => Math.abs(Math.log(x / ratio)));
        if (ratio > 70 || ratio < 1.25 || Math.min(...others) - Math.abs(Math.log(near / ratio)) < 0.15) continue;
        const k1 = 0.01;
        const tEnd = 200;
        const rx = (k: number): Reaction[] => [{ from: "A", to: "P", k, order: 1 }];
        const cold = ssa(r, { A: OMEGA }, rx(k1), tEnd);
        const hot = ssa(r, { A: OMEGA }, rx(k1 * ratio), tEnd);
        const catRatio = arrhenius(Ea / 2, T1, T1 + dT);
        return {
          seed,
          goal: `A first-order reaction has an activation energy of ${Ea} kJ/mol. You heat it from ${T1} °C to ${T1 + dT} °C. How many times faster does it go?`,
          scene: {
            kind: "chart",
            setup: [{ title: "Reaction A → P", rows: [["Activation energy", `${Ea} kJ/mol`], ["Cool run", `${T1} °C`], ["Hot run", `${T1 + dT} °C`]] }],
            chart: {
              x: "time (s)",
              y: "[A] (mol/L)",
              xMax: tEnd,
              yMin: 0,
              yMax: 1,
              series: [
                { label: `${T1} °C`, color: 0, pts: conc(cold, "A") },
                { label: `${T1 + dT} °C`, color: 1, pts: conc(hot, "A") },
              ],
            },
            notes: [`Rate constant ratio from the Arrhenius equation: ×${n1(ratio)}.`, `With half the activation energy (a catalyst), the same heating would give ×${n1(catRatio)}.`],
          },
          questions: [
            { id: "ratio", kind: "choice", label: "Speed-up", prompt: "The hot run is about…", options: OPTS.map((x) => ({ id: String(x), label: `×${x} faster` })), answer: String(near) },
            {
              id: "catalyst",
              kind: "choice",
              label: "With a catalyst",
              prompt: "A catalyst halves the activation energy. Would the same heating then speed it up by…",
              options: [
                { id: "more", label: "A bigger factor" },
                { id: "same", label: "The same factor" },
                { id: "less", label: "A smaller factor" },
              ],
              answer: catRatio < ratio ? "less" : catRatio > ratio ? "more" : "same",
            },
          ],
          takeaway: "Only molecules with enough energy react, and that high-energy tail grows fast with temperature. The higher the barrier, the more a few degrees matter; the old rule of thumb, ×2 per 10 °C, fits barriers near 50 kJ/mol.",
        };
      }
    },
    hints: () => [
      "Rule of thumb: many reactions near room temperature roughly double in speed for every 10 °C.",
      "That rule fits an activation energy of about 50 kJ/mol. A higher barrier makes the reaction more sensitive to temperature.",
      "Arrhenius: ratio = exp[(Ea/R)(1/T₁ − 1/T₂)], with T in kelvin and R = 8.314 J/(mol·K).",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "equilibrium",
    version: 1,
    title: "Where does it settle?",
    skills: ["kin.equilibrium", { id: "kin.rate-laws", weight: 0.25 }],
    rating: 1600,
    make: (r, seed) => {
      const ks = [0.01, 0.02, 0.03, 0.05, 0.08];
      const kf = pick(r, ks);
      const kr = pick(r, ks.filter((k) => k !== kf));
      const fromB = r() < 0.3;
      const tEnd = Math.ceil(5 / (kf + kr) / 50) * 50;
      const rx: Reaction[] = [
        { from: "A", to: "B", k: kf, order: 1 },
        { from: "B", to: "A", k: kr, order: 1 },
      ];
      const start = fromB ? { B: OMEGA } : { A: OMEGA };
      const run = ssa(r, start, rx, tEnd, 200, [tEnd * 0.6, tEnd]);
      const o = ode(fromB ? { B: 1 } : { A: 1 }, rx, tEnd);
      // Answers come from a run long enough to be fully settled (20 time constants).
      const settle = 20 / (kf + kr);
      const oLong = ode(fromB ? { B: 1 } : { A: 1 }, rx, settle);
      const finalB = 100 * oLong.B[oLong.B.length - 1]!;
      const twist = r() < 0.5 ? "catalyst" : "add-a";
      const q3: Question =
        twist === "catalyst"
          ? {
              id: "twist",
              kind: "choice",
              label: "Catalyst",
              prompt: "Run it again with a catalyst that makes both directions 10× faster. The final percent B is…",
              options: [
                { id: "higher", label: "Higher" },
                { id: "same", label: "The same" },
                { id: "lower", label: "Lower" },
              ],
              answer: (() => {
                const oc = ode(fromB ? { B: 1 } : { A: 1 }, rx.map((x) => ({ ...x, k: x.k * 10 })), settle);
                const fb = 100 * oc.B[oc.B.length - 1]!;
                return Math.abs(fb - finalB) < 0.5 ? "same" : fb > finalB ? "higher" : "lower";
              })(),
            }
          : {
              id: "twist",
              kind: "choice",
              label: "Add more A",
              prompt: "After it settles, you pour in more A. Once it settles again, the amount of B is…",
              options: [
                { id: "higher", label: "Higher than before" },
                { id: "same", label: "The same as before" },
                { id: "lower", label: "Lower than before" },
              ],
              answer: (() => {
                const end = { A: oLong.A[oLong.A.length - 1]! + 1, B: oLong.B[oLong.B.length - 1]! };
                const o2 = ode(end, rx, settle);
                const b2 = o2.B[o2.B.length - 1]!;
                return Math.abs(b2 - end.B) < 1e-3 ? "same" : b2 > end.B ? "higher" : "lower";
              })(),
            };
      const [fwd = 0, back = 0] = run.events;
      return {
        seed,
        goal: `A ⇌ B. Each A molecule turns into B at ${kf}/s and each B turns back at ${kr}/s. The flask starts with only ${fromB ? "B" : "A"}. Predict where it settles.`,
        scene: {
          kind: "chart",
          setup: [{ title: "A ⇌ B", rows: [["Forward, A → B", `k = ${kf} /s`], ["Reverse, B → A", `k = ${kr} /s`], ["Start", `100% ${fromB ? "B" : "A"}`]] }],
          chart: {
            x: "time (s)",
            y: "percent of molecules",
            xMax: tEnd,
            yMin: 0,
            yMax: 100,
            series: [
              { label: "A", color: 0, pts: run.t.map((t, i) => [t, (100 * run.counts.A[i]!) / OMEGA]) },
              { label: "B", color: 1, pts: run.t.map((t, i) => [t, (100 * run.counts.B[i]!) / OMEGA]) },
              { label: "Rate law, B", color: 3, dashed: true, pts: thin(o.t.map((t, i) => [t, 100 * o.B[i]!])) },
            ],
          },
          notes: [`In the last ${Math.round(tEnd * 0.4)} s of the run: ${fwd} molecules went A → B and ${back} went B → A.`, `It settles at ${n1(finalB)}% B.`],
        },
        questions: [
          { id: "final", kind: "number", label: "Final percent B", prompt: "Once the amounts stop changing, what percent of the molecules are B?", unit: "%", answer: finalB, tolerance: 5 },
          {
            id: "dynamic",
            kind: "choice",
            label: "After it levels off",
            prompt: "Once the amounts level off, the molecules are…",
            options: [
              { id: "both", label: "Still converting, equally often each way" },
              { id: "stopped", label: "No longer reacting" },
              { id: "forward", label: "Still converting, mostly A → B" },
            ],
            answer: fwd > 0 && back > 0 && Math.abs(fwd - back) < 0.3 * (fwd + back) ? "both" : fwd > back ? "forward" : "stopped",
          },
          q3,
        ],
        takeaway: "Equilibrium is a traffic balance, not a stop: it settles where A → B and B → A happen equally often, which puts the fraction of B at k_f ÷ (k_f + k_r). A catalyst speeds both ways equally, so it gets there sooner but not further.",
      };
    },
    hints: () => [
      "At the end, the number of A → B events per second must equal the number of B → A events per second.",
      "A → B events per second ∝ k_f × (amount of A). B → A events ∝ k_r × (amount of B). Set them equal.",
    ],
  }),
];

export const kineticsLab: Lab<KineticsInstance, PredictResponse> = {
  id: "kinetics",
  name: "Kinetics lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "predict",
  summary: "Reaction rates, molecule by molecule: half-lives, rate orders, temperature and equilibrium, run as a stochastic simulation.",
  challenges: kineticsChallenges,
};
