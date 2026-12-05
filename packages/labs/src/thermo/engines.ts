import { niceMax, type ChartScene, type Series } from "../sim/chart.ts";
import { n1, pick, predictChallenge, shuffle, type ChoiceQuestion, type PredictChallenge, type Question } from "../sim/predict.ts";

/**
 * Heat engines: an ideal monatomic gas taken around a cycle. Each leg is
 * integrated step by step (W = ∫P dV, ΔU = 3/2 Δ(PV), Q = ΔU + W), so the
 * work and heat come out of the simulation rather than a formula sheet.
 * Units: P in kPa, V in L, so P·V is in joules.
 */

export const GAMMA = 5 / 3;

export type LegKind = "isobaric" | "isochoric" | "isothermal" | "adiabatic" | "line";
export interface State {
  P: number;
  V: number;
}
export interface Leg {
  kind: LegKind;
  from: State;
  to: State;
}
export interface LegResult {
  kind: LegKind;
  W: number;
  Q: number;
  dU: number;
  pts: [number, number][];
}

/** Integrate one leg in `n` steps along its path. */
export function runLeg(leg: Leg, n = 400): LegResult {
  const { from, to } = leg;
  const P = (V: number, t: number): number => {
    switch (leg.kind) {
      case "isobaric":
        return from.P;
      case "isothermal":
        return (from.P * from.V) / V;
      case "adiabatic":
        return (from.P * from.V ** GAMMA) / V ** GAMMA;
      case "line":
      case "isochoric":
        return from.P + (to.P - from.P) * t;
    }
  };
  const pts: [number, number][] = [];
  let W = 0;
  let prev: [number, number] | undefined;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const V = from.V + (to.V - from.V) * t;
    const p = P(V, t);
    if (prev) W += ((p + prev[1]) / 2) * (V - prev[0]);
    prev = [V, p];
    pts.push([V, p]);
  }
  const end = pts[pts.length - 1]!;
  const dU = 1.5 * (end[0] * end[1] - from.V * from.P);
  return { kind: leg.kind, W, dU, Q: dU + W, pts };
}

export function runCycle(legs: Leg[]) {
  const res = legs.map((l) => runLeg(l));
  const W = res.reduce((s, r) => s + r.W, 0);
  const Qin = res.reduce((s, r) => s + Math.max(0, r.Q), 0);
  return { legs: res, W, Qin, efficiency: W / Qin };
}

const mid = (r: LegResult) => r.pts[Math.floor(r.pts.length / 2)]!;

function cycleChart(results: LegResult[], labels: boolean): ChartScene["chart"] {
  const allV = results.flatMap((r) => r.pts.map((p) => p[0]));
  const allP = results.flatMap((r) => r.pts.map((p) => p[1]));
  const series: Series[] = [{ label: "Cycle", color: 0, pts: results.flatMap((r) => r.pts) }];
  return {
    x: "volume (L)",
    y: "pressure (kPa)",
    xMax: niceMax(Math.max(...allV) * 1.1),
    yMin: 0,
    yMax: niceMax(Math.max(...allP) * 1.15),
    series,
    arrows: results.map((r) => {
      const i = Math.floor(r.pts.length / 2);
      const [a, b] = [r.pts[i - 1]!, r.pts[i + 1]!];
      return { x: r.pts[i]![0], y: r.pts[i]![1], dx: b[0] - a[0], dy: b[1] - a[1] };
    }),
    labels: labels
      ? results.map((r, i) => {
          const [V, P] = mid(r);
          const cx = allV.reduce((s, v) => s + v, 0) / allV.length;
          const cy = allP.reduce((s, v) => s + v, 0) / allP.length;
          // Nudge the leg number outward from the cycle's centre.
          const k = 0.12;
          return { x: V + (V - cx) * k * 2 + 0.0001, y: P + (P - cy) * k * 2, text: String(i + 1) };
        })
      : undefined,
  };
}

const kindName: Record<LegKind, string> = {
  isobaric: "constant pressure",
  isochoric: "constant volume",
  isothermal: "constant temperature",
  adiabatic: "insulated (no heat)",
  line: "straight line",
};

type C = PredictChallenge<ChartScene>;

export const engineChallenges: C[] = [
  predictChallenge<ChartScene>({
    id: "cycle-work",
    version: 1,
    title: "The area is the work",
    skills: ["thermo.cycles", { id: "phys.energy", weight: 0.25 }],
    rating: 1350,
    make: (r, seed) => {
      const V1 = pick(r, [1, 2, 3]);
      const V2 = V1 + pick(r, [2, 3, 4, 5]);
      const P1 = pick(r, [100, 150, 200]);
      const P2 = P1 + pick(r, [100, 150, 200, 300]);
      const tri = r() < 0.4;
      const corners: State[] = tri
        ? [
            { P: P1, V: V1 },
            { P: P2, V: V1 },
            { P: P1, V: V2 },
          ]
        : [
            { P: P1, V: V1 },
            { P: P2, V: V1 },
            { P: P2, V: V2 },
            { P: P1, V: V2 },
          ];
      // Corner order above runs clockwise on a P–V diagram; reverse for counterclockwise.
      const cw = r() < 0.55;
      const pts = cw ? corners : [corners[0]!, ...corners.slice(1).reverse()];
      const legs: Leg[] = pts.map((from, i) => {
        const to = pts[(i + 1) % pts.length]!;
        const kind: LegKind = from.V === to.V ? "isochoric" : from.P === to.P ? "isobaric" : "line";
        return { kind, from, to };
      });
      const cyc = runCycle(legs);
      const questions: Question[] = [
        { id: "work", kind: "number", label: "Work per cycle", prompt: "How much work is exchanged per trip around the cycle (its size, in joules)?", unit: "J", answer: Math.abs(cyc.W), tolerance: Math.max(0.12 * Math.abs(cyc.W), 20) },
        {
          id: "what",
          kind: "choice",
          label: "Engine or fridge",
          prompt: "Running in the direction of the arrows, this machine is…",
          options: [
            { id: "engine", label: "An engine: the gas does net work" },
            { id: "fridge", label: "A fridge or heat pump: work is done on the gas" },
          ],
          answer: cyc.W > 0 ? "engine" : "fridge",
        },
      ];
      return {
        seed,
        goal: "A gas is taken around this cycle on a pressure–volume diagram (1 kPa × 1 L = 1 J). Estimate from the picture.",
        scene: {
          kind: "chart",
          show: "always",
          setup: [{ title: "Gas", rows: [["Type", "ideal, monatomic"], ["Path", `${tri ? "triangle" : "rectangle"}, ${cw ? "clockwise" : "counterclockwise"}`]] }],
          chart: cycleChart(cyc.legs, false),
          notes: [
            ...cyc.legs.map((l, i) => `Leg ${i + 1} (${kindName[l.kind]}): work by gas ${Math.round(l.W)} J, heat in ${Math.round(l.Q)} J.`),
            `Net work by the gas: ${Math.round(cyc.W)} J per cycle.`,
          ],
        },
        questions,
        takeaway: "Work by the gas is the area under the path while it expands, minus the area under it while it's compressed: what's left is the area inside the loop. Clockwise loops are engines, counterclockwise ones pump heat.",
      };
    },
    hints: () => [
      "Work done by the gas is ∫P dV: the area under the path as volume grows. Compression subtracts the area under its path.",
      "So the net work is the area enclosed by the loop. Count grid boxes, or use width × height (½ for a triangle).",
      "Which way round? Clockwise means the gas expands at high pressure and is squeezed back at low pressure.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "cycle-heat",
    version: 1,
    title: "Where does heat flow?",
    skills: ["thermo.cycles", { id: "thermo.heat-transfer", weight: 0.25 }],
    rating: 1500,
    make: (r, seed) => {
      const type = pick(r, ["carnot", "otto", "rect"] as const);
      let legs: Leg[];
      if (type === "carnot") {
        const a = { P: 400, V: 2 };
        const bV = pick(r, [3.5, 4]);
        const b = { P: (a.P * a.V) / bV, V: bV };
        const cV = bV * pick(r, [1.6, 1.8]);
        const c = { P: (b.P * b.V ** GAMMA) / cV ** GAMMA, V: cV };
        // d lies on the isotherm through c and the adiabat through a.
        const Tc = c.P * c.V;
        const d = { V: (Tc / (a.P * a.V ** GAMMA)) ** (1 / (1 - GAMMA)), P: 0 };
        d.P = Tc / d.V;
        legs = [
          { kind: "isothermal", from: a, to: b },
          { kind: "adiabatic", from: b, to: c },
          { kind: "isothermal", from: c, to: d },
          { kind: "adiabatic", from: d, to: a },
        ];
      } else if (type === "otto") {
        const V1 = 6;
        const V2 = pick(r, [2, 2.5]);
        const s1 = { P: 100, V: V1 };
        const s2 = { P: 100 * (V1 / V2) ** GAMMA, V: V2 };
        const s3 = { P: s2.P * pick(r, [1.8, 2.2]), V: V2 };
        const s4 = { P: s3.P * (V2 / V1) ** GAMMA, V: V1 };
        legs = [
          { kind: "adiabatic", from: s1, to: s2 },
          { kind: "isochoric", from: s2, to: s3 },
          { kind: "adiabatic", from: s3, to: s4 },
          { kind: "isochoric", from: s4, to: s1 },
        ];
      } else {
        const a = { P: 100, V: 2 };
        const b = { P: 300, V: 2 };
        const c = { P: 300, V: 6 };
        const d = { P: 100, V: 6 };
        legs = r() < 0.5 ? [
          { kind: "isochoric", from: a, to: b },
          { kind: "isobaric", from: b, to: c },
          { kind: "isochoric", from: c, to: d },
          { kind: "isobaric", from: d, to: a },
        ] : [
          { kind: "isobaric", from: a, to: d },
          { kind: "isochoric", from: d, to: c },
          { kind: "isobaric", from: c, to: b },
          { kind: "isochoric", from: b, to: a },
        ];
      }
      // Start the numbering on a random leg so the pattern isn't memorable.
      const shift = Math.floor(r() * 4);
      legs = [...legs.slice(shift), ...legs.slice(0, shift)];
      const cyc = runCycle(legs);
      const maxQ = Math.max(...cyc.legs.map((l) => Math.abs(l.Q)));
      const FLOW = [
        { id: "in", label: "Heat flows in" },
        { id: "out", label: "Heat flows out" },
        { id: "none", label: "No heat" },
      ];
      const questions: ChoiceQuestion[] = cyc.legs.map((l, i) => ({
        id: `leg${i + 1}`,
        kind: "choice",
        label: `Leg ${i + 1}`,
        prompt: `Leg ${i + 1} (${kindName[l.kind]})`,
        options: FLOW,
        answer: Math.abs(l.Q) < 1e-3 * maxQ ? "none" : l.Q > 0 ? "in" : "out",
      }));
      return {
        seed,
        goal: "A gas goes around this cycle in the direction of the arrows. On each numbered leg, does heat flow into the gas, out of it, or not at all?",
        scene: {
          kind: "chart",
          show: "always",
          setup: [{ title: "Legs", rows: cyc.legs.map((l, i) => [`Leg ${i + 1}`, kindName[l.kind]] as [string, string]) }],
          chart: cycleChart(cyc.legs, true),
          notes: [
            ...cyc.legs.map((l, i) => `Leg ${i + 1}: work by gas ${Math.round(l.W)} J, internal energy change ${Math.round(l.dU)} J, so heat in = ${Math.round(l.Q)} J.`),
            `Efficiency: ${n1(100 * cyc.efficiency)}% of the heat taken in comes out as work.`,
          ],
        },
        questions,
        takeaway: "First law on every leg: heat in = change in internal energy + work done by the gas. Internal energy tracks temperature (P·V); expanding does work. Insulated legs exchange no heat by definition, even though the temperature changes.",
      };
    },
    hints: () => [
      "Heat in = ΔU + W. For this gas ΔU = 1.5 × Δ(P·V), and W is positive while the volume grows.",
      "Constant temperature: ΔU = 0, so heat in equals the work done (expanding needs heat in).",
      "Constant volume: no work, so heat follows the temperature: pressure rising means heat flowing in.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "carnot-limit",
    version: 1,
    title: "Can that engine exist?",
    skills: ["thermo.efficiency", { id: "thermo.cycles", weight: 0.25 }],
    rating: 1550,
    make: (r, seed) => {
      const Th = pick(r, [500, 600, 700, 800, 900]);
      const Tc = pick(r, [280, 300, 320, 350]);
      const limit = 1 - Tc / Th;
      // Run an actual Carnot cycle between the two temperatures (n·R scaled so P·V = T).
      const a = { V: 2, P: Th / 2 };
      const b = { V: 4, P: Th / 4 };
      const cV = b.V * (Th / Tc) ** (1 / (GAMMA - 1));
      const c = { V: cV, P: Tc / cV };
      const dV = a.V * (Th / Tc) ** (1 / (GAMMA - 1));
      const d = { V: dV, P: Tc / dV };
      const cyc = runCycle([
        { kind: "isothermal", from: a, to: b },
        { kind: "adiabatic", from: b, to: c },
        { kind: "isothermal", from: c, to: d },
        { kind: "adiabatic", from: d, to: a },
      ]);
      const pctLimit = 100 * limit;
      const claims = shuffle(r, [
        Math.round(pctLimit * pick(r, [0.5, 0.6, 0.7])),
        Math.min(95, Math.round(pctLimit + pick(r, [6, 8, 10, 12]))),
        Math.round(pctLimit + (r() < 0.5 ? -1 : 1) * pick(r, [4, 5])),
      ]);
      const POSS = [
        { id: "possible", label: "Possible" },
        { id: "impossible", label: "Impossible" },
      ];
      const hot = 1 - Tc / (Th + 50);
      const cold = 1 - (Tc - 50) / Th;
      const questions: Question[] = [
        ...claims.map(
          (e, i): ChoiceQuestion => ({ id: `claim${i}`, kind: "choice", label: `Claim of ${e}%`, prompt: `An inventor claims ${e}% efficiency`, options: POSS, answer: e <= pctLimit ? "possible" : "impossible" }),
        ),
        {
          id: "lever",
          kind: "choice",
          label: "Better upgrade",
          prompt: "Which raises the best possible efficiency more?",
          options: [
            { id: "hot", label: "Hot side 50 K hotter" },
            { id: "cold", label: "Cold side 50 K colder" },
            { id: "same", label: "Both the same" },
          ],
          answer: Math.abs(hot - cold) < 1e-6 ? "same" : hot > cold ? "hot" : "cold",
        },
      ];
      return {
        seed,
        goal: `An engine takes heat from a source at ${Th} K and dumps waste heat at ${Tc} K. Judge each inventor's claim, then pick the better upgrade.`,
        scene: {
          kind: "chart",
          setup: [{ title: "Reservoirs", rows: [["Hot", `${Th} K (${Th - 273} °C)`], ["Cold", `${Tc} K (${Tc - 273} °C)`]] }],
          chart: { ...cycleChart(cyc.legs, false), x: "volume (arb.)", y: "pressure (arb.)" },
          notes: [
            `Simulated Carnot cycle between ${Th} K and ${Tc} K: work out ÷ heat in = ${n1(100 * cyc.efficiency)}%. That's the most any engine between these temperatures can manage.`,
            `Hot side +50 K: limit ${n1(100 * hot)}%. Cold side −50 K: limit ${n1(100 * cold)}%.`,
          ],
        },
        questions,
        takeaway: `No engine between ${Th} K and ${Tc} K beats 1 − ${Tc}/${Th} ≈ ${n1(pctLimit)}%: some heat must always be dumped. Lowering the cold side helps more than heating the hot side by the same amount.`,
      };
    },
    hints: (i) => [
      "The best possible engine (Carnot) has efficiency 1 − T_cold / T_hot, with temperatures in kelvin.",
      i.goal.includes("K") && "Compare each claim to that limit. Anything above it would make energy flow from cold to hot for free.",
      "For the upgrade, compute 1 − Tc/Th both ways. Th is in the denominator, Tc in the numerator.",
    ],
  }),
];
