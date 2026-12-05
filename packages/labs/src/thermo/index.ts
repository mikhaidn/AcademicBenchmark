import type { Lab } from "../types.ts";
import { engineChallenges, entropyChallenges } from "./engines.ts";
export * from "./engines.ts";
import { niceMax, thin, type ChartScene } from "../sim/chart.ts";
import { n1, pick, predictChallenge, ratioOptions, shuffle, type PredictChallenge, type PredictInstance, type PredictResponse, type Question } from "../sim/predict.ts";

/**
 * The thermo lab. Heat flow is integrated numerically: lumped bodies exchange
 * heat through a contact conductance, a cup cools by Newton's law, and a rod
 * conducts by explicit finite differences of the heat equation.
 */

export interface Material {
  id: string;
  name: string;
  /** Specific heat, J/(kg·K). */
  c: number;
  /** Thermal diffusivity, m²/s. */
  alpha: number;
}

export const MATERIALS: Record<string, Material> = {
  water: { id: "water", name: "water", c: 4186, alpha: 1.43e-7 },
  aluminum: { id: "aluminum", name: "aluminum", c: 900, alpha: 9.7e-5 },
  copper: { id: "copper", name: "copper", c: 385, alpha: 1.11e-4 },
  iron: { id: "iron", name: "iron", c: 450, alpha: 2.3e-5 },
  steel: { id: "steel", name: "steel", c: 490, alpha: 1.2e-5 },
  granite: { id: "granite", name: "granite", c: 790, alpha: 1.1e-6 },
};

export interface Body {
  label: string;
  material: string;
  mass: number; // kg
  temp: number; // °C
}

/** Two bodies in contact, insulated from everything else. Returns both temperature traces. */
export function exchange(a: Body, b: Body, hA = 20, tEnd = 3600, steps = 3000) {
  const Ca = a.mass * MATERIALS[a.material]!.c;
  const Cb = b.mass * MATERIALS[b.material]!.c;
  const dt = tEnd / steps;
  let Ta = a.temp;
  let Tb = b.temp;
  const ta: [number, number][] = [[0, Ta]];
  const tb: [number, number][] = [[0, Tb]];
  // Exact per-step update for two coupled bodies keeps it stable for any dt.
  const decay = Math.exp(-hA * (1 / Ca + 1 / Cb) * dt);
  for (let i = 1; i <= steps; i++) {
    const mean = (Ca * Ta + Cb * Tb) / (Ca + Cb);
    Ta = mean + (Ta - mean) * decay;
    Tb = mean + (Tb - mean) * decay;
    ta.push([i * dt, Ta]);
    tb.push([i * dt, Tb]);
  }
  return { ta, tb, final: (Ca * a.temp + Cb * b.temp) / (Ca + Cb) };
}

/** A drink cooling (or warming) toward the room, with an optional splash added at time `addAt`. */
export function cup(opts: { temp: number; mass: number; room: number; k: number; add: { mass: number; temp: number; at: number }; tEnd: number; dt?: number }) {
  const dt = opts.dt ?? 0.05;
  const steps = Math.round(opts.tEnd / dt);
  const addStep = Math.round(opts.add.at / dt);
  let T = opts.temp;
  let m = opts.mass;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    if (i === addStep) {
      T = (m * T + opts.add.mass * opts.add.temp) / (m + opts.add.mass);
      m += opts.add.mass;
    }
    pts.push([i * dt, T]);
    T += -opts.k * (T - opts.room) * dt;
  }
  return { pts, final: pts[pts.length - 1]![1] };
}

/**
 * A rod at `start` °C whose left end is suddenly held at `hot` °C; the right end is
 * insulated. Explicit finite differences; returns the far-end temperature over time.
 */
export function rod(length: number, alpha: number, opts: { start?: number; hot?: number; probeTarget: number; cells?: number; tMax?: number }) {
  const N = opts.cells ?? 30;
  const dx = length / N;
  const dt = (0.4 * dx * dx) / alpha;
  const hot = opts.hot ?? 100;
  const T = new Array<number>(N + 1).fill(opts.start ?? 20);
  T[0] = hot;
  const pts: [number, number][] = [[0, T[N]!]];
  let t = 0;
  let reached = NaN;
  const r = (alpha * dt) / (dx * dx);
  for (let step = 0; step < 200000; step++) {
    const next = [...T];
    for (let i = 1; i < N; i++) next[i] = T[i]! + r * (T[i - 1]! - 2 * T[i]! + T[i + 1]!);
    next[N] = T[N]! + 2 * r * (T[N - 1]! - T[N]!); // insulated end (mirror node)
    t += dt;
    const before = T[N]!;
    for (let i = 1; i <= N; i++) T[i] = next[i]!;
    pts.push([t, T[N]!]);
    if (Number.isNaN(reached) && T[N]! >= opts.probeTarget) reached = t - dt + (dt * (opts.probeTarget - before)) / (T[N]! - before);
    if (!Number.isNaN(reached) && t > (opts.tMax ?? reached * 1.6)) break;
  }
  return { pts, reached };
}

export type ThermoInstance = PredictInstance<ChartScene>;
type C = PredictChallenge<ChartScene>;

const mat = (id: string) => MATERIALS[id]!;

export const thermoChallenges: C[] = [
  predictChallenge<ChartScene>({
    id: "thermal-mass",
    version: 1,
    title: "Who wins the tug of war?",
    skills: ["thermo.heat-capacity", { id: "phys.energy", weight: 0.25 }],
    rating: 1250,
    make: (r, seed) => {
      const metal = pick(r, ["aluminum", "copper", "iron", "granite"]);
      const metalHot = r() < 0.5;
      const water: Body = { label: "Water", material: "water", mass: pick(r, [0.2, 0.25, 0.5, 1]), temp: metalHot ? pick(r, [10, 15, 20]) : pick(r, [70, 80, 90]) };
      const block: Body = { label: `${mat(metal).name[0]!.toUpperCase()}${mat(metal).name.slice(1)} block`, material: metal, mass: pick(r, [0.5, 1, 2]), temp: metalHot ? pick(r, [80, 90, 100]) : pick(r, [5, 10, 20]) };
      const [a, b] = r() < 0.5 ? [water, block] : [block, water];
      const ex = exchange(a, b, 15, 2400, 1200);
      const dA = Math.abs(ex.final - a.temp);
      const dB = Math.abs(ex.final - b.temp);
      const questions: Question[] = [
        {
          id: "final",
          kind: "number",
          label: "Final temperature",
          prompt: "Once they stop changing, what temperature do both settle at?",
          unit: "°C",
          answer: ex.final,
          tolerance: 3,
        },
        {
          id: "more",
          kind: "choice",
          label: "Bigger change",
          prompt: "Which one changes temperature more?",
          options: [
            { id: "a", label: a.label },
            { id: "b", label: b.label },
            { id: "same", label: "Both change by the same amount" },
          ],
          answer: Math.abs(dA - dB) < 0.5 ? "same" : dA > dB ? "a" : "b",
        },
      ];
      const row = (x: Body): [string, string][] => [
        ["Mass", `${x.mass} kg`],
        ["Starts at", `${x.temp} °C`],
        ["Specific heat", `${mat(x.material).c} J/(kg·K)`],
      ];
      const yMax = niceMax(Math.max(a.temp, b.temp) + 5);
      return {
        seed,
        goal: `${a.label} and ${b.label.toLowerCase()} are sealed together in an insulated box. Estimate where they end up; an eyeball estimate within 3 °C counts.`,
        scene: {
          kind: "chart",
          setup: [
            { title: a.label, rows: row(a) },
            { title: b.label, rows: row(b) },
          ],
          chart: {
            x: "time (min)",
            y: "temperature (°C)",
            xMax: 40,
            yMin: 0,
            yMax,
            series: [
              { label: a.label, color: a.temp > b.temp ? 1 : 0, pts: thin(ex.ta.map(([t, T]) => [t / 60, T])) },
              { label: b.label, color: a.temp > b.temp ? 0 : 1, pts: thin(ex.tb.map(([t, T]) => [t / 60, T])) },
            ],
          },
          notes: [
            `Heat capacity (mass × specific heat): ${a.label} ${Math.round(a.mass * mat(a.material).c)} J/K, ${b.label.toLowerCase()} ${Math.round(b.mass * mat(b.material).c)} J/K.`,
            `${a.label} moved ${n1(dA)} °C; ${b.label.toLowerCase()} moved ${n1(dB)} °C.`,
          ],
        },
        questions,
        takeaway: "The heat one loses is the heat the other gains, so the one with the bigger heat capacity (mass × specific heat) barely moves. Water's specific heat is huge, which is why it dominates.",
      };
    },
    hints: (i) => [
      "Heat lost by the hot one = heat gained by the cold one. Neither can overshoot the other.",
      "Compare heat capacities: mass × specific heat. The final temperature is a weighted average, weighted by heat capacity.",
      i.scene.setup.length === 2 && `Weighted average: (C₁·T₁ + C₂·T₂) ÷ (C₁ + C₂), with C = mass × specific heat.`,
    ],
  }),
  predictChallenge<ChartScene>({
    id: "milk-timing",
    version: 1,
    title: "Milk now or later?",
    skills: ["thermo.heat-transfer", { id: "thermo.heat-capacity", weight: 0.5 }],
    rating: 1450,
    make: (r, seed) => {
      const iced = r() < 0.3;
      const room = iced ? pick(r, [28, 32]) : pick(r, [18, 20, 22]);
      const drink = iced ? { name: "iced tea", temp: pick(r, [4, 6]), add: "ice-cold lemonade", addTemp: 0 } : { name: "coffee", temp: pick(r, [85, 90, 95]), add: "cold milk", addTemp: pick(r, [4, 6]) };
      const mass = 0.25;
      const addMass = pick(r, [0.06, 0.08, 0.1]);
      const k = pick(r, [0.06, 0.08, 0.1]); // per minute
      const T = 10;
      const options = [0, 5, 10];
      const runs = options.map((at) => cup({ temp: drink.temp, mass, room, k, add: { mass: addMass, temp: drink.addTemp, at }, tEnd: T }));
      const goalHot = !iced && r() < 0.5;
      const want = iced ? "coldest" : goalHot ? "hottest" : "coolest";
      const finals = runs.map((x) => x.final);
      const best = goalHot ? finals.indexOf(Math.max(...finals)) : finals.indexOf(Math.min(...finals));
      const labels = ["Right away", "At 5 minutes", "At 10 minutes, just before drinking"];
      const order = shuffle(r, [0, 1, 2]);
      return {
        seed,
        goal: `${iced ? "An" : "A"} ${drink.name} at ${drink.temp} °C sits in a ${room} °C room. You'll add ${Math.round(addMass * 1000)} g of ${drink.add} at some point and drink it at 10 minutes. When should you add it so the drink is ${want} when you drink it?`,
        scene: {
          kind: "chart",
          setup: [
            { title: drink.name[0]!.toUpperCase() + drink.name.slice(1), rows: [["Amount", `${mass * 1000} g`], ["Starts at", `${drink.temp} °C`]] },
            { title: drink.add[0]!.toUpperCase() + drink.add.slice(1), rows: [["Amount", `${Math.round(addMass * 1000)} g`], ["Temperature", `${drink.addTemp} °C`]] },
            { title: "Room", rows: [["Air", `${room} °C`]] },
          ],
          chart: {
            x: "time (min)",
            y: "drink temperature (°C)",
            xMax: 10,
            yMin: iced ? 0 : Math.floor(Math.min(...finals) / 10) * 10 - 10,
            yMax: iced ? niceMax(room) : niceMax(drink.temp + 2),
            series: runs.map((x, i) => ({ label: labels[i]!, color: ([0, 1, 2] as const)[i]!, pts: thin(x.pts) })),
          },
          notes: runs.map((x, i) => `${labels[i]}: ${n1(x.final)} °C at 10 minutes.`),
        },
        questions: [
          {
            id: "when",
            kind: "choice",
            label: "Best time",
            prompt: `To have it ${want} at 10 minutes, add the ${drink.add.split(" ").pop()}…`,
            options: order.map((i) => ({ id: String(i), label: labels[i]! })),
            answer: String(best),
          },
        ],
        takeaway: "Heat flows faster across a bigger temperature gap. Keep the drink close to room temperature for as long as possible and it trades less heat with the room.",
      };
    },
    hints: (i) => [
      "Does a very hot cup lose heat faster or slower than a lukewarm one in the same room?",
      "Adding the splash changes how far the drink is from room temperature for the rest of the wait.",
      i.goal.includes("coldest") && "For a cold drink in a warm room, everything flips: it gains heat faster the colder it is.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "rod-conduction",
    version: 1,
    title: "How long until the far end warms?",
    skills: ["thermo.conduction", { id: "thermo.heat-transfer", weight: 0.5 }],
    rating: 1600,
    make: (r, seed) => {
      const base = { material: pick(r, ["copper", "aluminum", "steel"]), length: pick(r, [0.1, 0.2, 0.3]), diameter: pick(r, [1, 2]) };
      const variants: [string, typeof base][] = [
        ["twice as long", { ...base, length: base.length * 2 }],
        ["half as long", { ...base, length: base.length / 2 }],
        ["three times as long", { ...base, length: base.length * 3 }],
        ["twice as thick", { ...base, diameter: base.diameter * 2 }],
      ];
      if (base.material !== "steel") variants.push(["made of steel instead", { ...base, material: "steel" }]);
      if (base.material === "steel") variants.push(["made of copper instead", { ...base, material: "copper" }]);
      const [story, b] = pick(r, variants);
      const target = 60;
      // Run both rods over the same window so the chart compares like with like.
      const first = Math.max(rod(base.length, mat(base.material).alpha, { probeTarget: target }).reached, rod(b.length, mat(b.material).alpha, { probeTarget: target }).reached);
      const ra = rod(base.length, mat(base.material).alpha, { probeTarget: target, tMax: first * 1.5 });
      const rb = rod(b.length, mat(b.material).alpha, { probeTarget: target, tMax: first * 1.5 });
      const ratio = rb.reached / ra.reached;
      const ratios = [1 / 9, 1 / 4, 1 / 2, 1, 2, 4, 9];
      const nearest = ratios.reduce((best, x) => (Math.abs(Math.log(x / ratio)) < Math.abs(Math.log(best / ratio)) ? x : best));
      const unit = Math.max(ra.reached, rb.reached) > 600 ? 60 : 1;
      const uname = unit === 60 ? "min" : "s";
      const xMax = Math.max(ra.reached, rb.reached) * 1.5;
      const desc = (x: typeof base): [string, string][] => [
        ["Material", mat(x.material).name],
        ["Length", `${Math.round(x.length * 100)} cm`],
        ["Diameter", `${x.diameter} cm`],
      ];
      return {
        seed,
        goal: `Rods A and B start at 20 °C, their sides insulated. At t = 0 one end of each is held at 100 °C. Rod B is ${story}. How long does B's far end take to reach ${target} °C, compared with A's?`,
        scene: {
          kind: "chart",
          setup: [
            { title: "Rod A", rows: desc(base) },
            { title: "Rod B", rows: desc(b) },
          ],
          chart: {
            x: `time (${uname})`,
            y: "far-end temperature (°C)",
            xMax: niceMax(xMax / unit),
            yMin: 0,
            yMax: 100,
            series: [
              { label: "Rod A", color: 0, pts: thin(ra.pts.map(([t, T]) => [t / unit, T])) },
              { label: "Rod B", color: 1, pts: thin(rb.pts.map(([t, T]) => [t / unit, T])) },
            ],
            marks: [{ y: target, label: `${target} °C` }],
          },
          notes: [`Rod A: ${n1(ra.reached / unit)} ${uname}. Rod B: ${n1(rb.reached / unit)} ${uname}. Ratio ≈ ${n1(ratio)}.`],
        },
        questions: [{ id: "ratio", kind: "choice", label: "B compared with A", prompt: "B takes…", options: ratioOptions(ratios), answer: String(nearest) }],
        takeaway: "Heat spreads by diffusion: the time grows with length squared and shrinks in proportion to the material's diffusivity. Thickness doesn't matter when the sides are insulated: more area carries more heat, but there's more rod to warm.",
      };
    },
    hints: (i) => [
      "Diffusion is a random walk: to go twice as far takes about four times as long.",
      "A thicker rod carries more heat, but it also has proportionally more metal to warm up.",
      i.goal.includes("instead") && "Copper spreads heat about nine times faster than steel (its thermal diffusivity is about 9× bigger).",
    ],
  }),
];

export const thermoLab: Lab<ThermoInstance, PredictResponse> = {
  id: "thermo",
  name: "Heat lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "predict",
  summary: "Thermal mass, cooling, conduction and heat engines: predict where heat goes and how much work comes out, then watch the simulation.",
  challenges: [...thermoChallenges, ...engineChallenges, ...entropyChallenges],
};
