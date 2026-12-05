import { niceMax, type ChartScene, type Series } from "../sim/chart.ts";
import { n1, n2, pick, predictChallenge, ratioOptions, type ChoiceQuestion, type PredictChallenge, type Question } from "../sim/predict.ts";

/**
 * AC circuits, simulated in the time domain: a series R, L and/or C driven by
 * a sine wave is integrated with RK4 until it settles, then amplitude and
 * phase are measured from the waveform, the way a scope would show them.
 */

export interface Series3 {
  R: number; // Ω
  L?: number; // H
  C?: number; // F
}

export interface Steady {
  /** Current amplitude, A. */
  I: number;
  /** Phase of the current relative to the source, degrees (positive = current leads). */
  phase: number;
  /** Amplitude across the capacitor and across the resistor, V. */
  VC: number;
  VR: number;
  /** One settled cycle for drawing, t in cycles. */
  wave: { t: number[]; v: number[]; i: number[]; vc: number[]; vr: number[] };
}

/** Drive the series circuit with V0·sin(2πft) and measure the steady state. */
export function drive(c: Series3, f: number, V0 = 1, stepsPerCycle = 120): Steady {
  const w = 2 * Math.PI * f;
  const T = 1 / f;
  // Keep each step well inside the circuit's fastest time scale, or RK4 blows up.
  const fastest = Math.min(T, c.C && !c.L ? c.R * c.C : Infinity, c.L ? c.L / c.R : Infinity, c.L && c.C ? Math.sqrt(c.L * c.C) : Infinity);
  stepsPerCycle = Math.max(stepsPerCycle, Math.ceil((5 * T) / fastest));
  const dt = T / stepsPerCycle;
  // Settle for several time constants (and at least a few cycles).
  const taus = [c.L ? (2 * c.L) / c.R : 0, c.C && !c.L ? c.R * c.C : 0];
  const settle = Math.max(4 * T, 7 * Math.max(...taus));
  const settleCycles = Math.ceil(settle / T);
  const deriv = (t: number, q: number, i: number): [number, number] => {
    const V = V0 * Math.sin(w * t);
    if (c.L) return [i, (V - i * c.R - (c.C ? q / c.C : 0)) / c.L];
    // No inductor: current is set by the resistor directly.
    const di = (V - (c.C ? q / c.C : 0)) / c.R;
    return [di, 0];
  };
  let q = 0;
  let i = 0;
  let t = 0;
  const current = (tt: number, qq: number, ii: number) => (c.L ? ii : deriv(tt, qq, ii)[0]);
  const step = () => {
    const k1 = deriv(t, q, i);
    const k2 = deriv(t + dt / 2, q + (dt / 2) * k1[0], i + (dt / 2) * k1[1]);
    const k3 = deriv(t + dt / 2, q + (dt / 2) * k2[0], i + (dt / 2) * k2[1]);
    const k4 = deriv(t + dt, q + dt * k3[0], i + dt * k3[1]);
    q += (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    i += (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    t += dt;
  };
  for (let k = 0; k < settleCycles * stepsPerCycle; k++) step();
  // Measure over two whole cycles by projecting onto sin and cos.
  let s = 0;
  let co = 0;
  let sc = 0;
  let cc = 0;
  const wave: Steady["wave"] = { t: [], v: [], i: [], vc: [], vr: [] };
  const N = 2 * stepsPerCycle;
  const t0 = t;
  for (let k = 0; k < N; k++) {
    const I = current(t, q, i);
    const vc = c.C ? q / c.C : 0;
    s += I * Math.sin(w * t);
    co += I * Math.cos(w * t);
    sc += vc * Math.sin(w * t);
    cc += vc * Math.cos(w * t);
    if (k <= stepsPerCycle && k % Math.max(1, Math.floor(stepsPerCycle / 160)) === 0) {
      wave.t.push((t - t0) / T);
      wave.v.push(V0 * Math.sin(w * t));
      wave.i.push(I);
      wave.vc.push(vc);
      wave.vr.push(I * c.R);
    }
    step();
  }
  const a = (2 * s) / N;
  const b = (2 * co) / N;
  const I = Math.hypot(a, b);
  return { I, phase: (Math.atan2(b, a) * 180) / Math.PI, VC: Math.hypot((2 * sc) / N, (2 * cc) / N), VR: I * c.R, wave };
}

/** Round to two significant figures, for frequencies a person would set on a generator. */
export const sig2 = (x: number) => {
  const p = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
};

const fmtF = (f: number) => (f >= 1000 ? `${n2(f / 1000)} kHz` : `${n2(f)} Hz`);
const fmtR = (r: number) => (r >= 1000 ? `${n2(r / 1000)} kΩ` : `${r} Ω`);
const fmtC = (c: number) => (c >= 1e-6 ? `${n2(c * 1e6)} µF` : `${n2(c * 1e9)} nF`);
const fmtL = (l: number) => `${n2(l * 1000)} mH`;

type C = PredictChallenge<ChartScene>;

const PASS = [
  { id: "all", label: "Nearly all of it" },
  { id: "most", label: "About 70%" },
  { id: "none", label: "Nearly none" },
];
const passOf = (g: number) => (g > 0.88 ? "all" : g > 0.5 ? "most" : g < 0.2 ? "none" : "most");

export const acChallenges: C[] = [
  predictChallenge<ChartScene>({
    id: "rc-filter",
    version: 1,
    title: "What gets through the filter?",
    skills: ["circ.filters", { id: "circ.rc-transients", weight: 0.25 }],
    rating: 1450,
    make: (r, seed) => {
      const R = pick(r, [1000, 2200, 4700, 10000]);
      const Cf = pick(r, [10e-9, 100e-9, 1e-6]);
      const across = pick(r, ["C", "R"] as const);
      const fc = 1 / (2 * Math.PI * R * Cf);
      const multiples = pick(r, [
        [0.1, 10],
        [0.1, 1],
        [1, 10],
      ]);
      const fs = multiples.map((m) => sig2(m * fc));
      const runs = fs.map((f) => drive({ R, C: Cf }, f));
      const gain = (s: Steady) => (across === "C" ? s.VC : s.VR);
      const questions: ChoiceQuestion[] = fs.map((f, k) => ({
        id: `f${k}`,
        kind: "choice",
        label: `At ${fmtF(f)}`,
        prompt: `At ${fmtF(f)}, how much of the input's swing appears across the ${across === "C" ? "capacitor" : "resistor"}?`,
        options: PASS,
        answer: passOf(gain(runs[k]!)),
      }));
      const series: Series[] = [
        { label: "Input", color: 3, dashed: true, pts: runs[0]!.wave.t.map((t, j) => [t, runs[0]!.wave.v[j]!]) },
        ...runs.map(
          (s, k): Series => ({
            label: `Output at ${fmtF(fs[k]!)}`,
            color: (k === 0 ? 0 : 1) as 0 | 1,
            pts: s.wave.t.map((t, j) => [t, across === "C" ? s.wave.vc[j]! : s.wave.vr[j]!]),
          }),
        ),
      ];
      return {
        seed,
        goal: `A ${fmtR(R)} resistor and a ${fmtC(Cf)} capacitor in series are driven by a 1 V sine wave. The output is taken across the ${across === "C" ? "capacitor" : "resistor"}. Predict how much gets through at each frequency.`,
        scene: {
          kind: "chart",
          setup: [{ title: "Circuit", rows: [["Resistor", fmtR(R)], ["Capacitor", fmtC(Cf)], ["Output across", across === "C" ? "capacitor" : "resistor"]] }],
          chart: { x: "time (cycles of the input)", y: "voltage (V)", xMax: 1, yMin: -1.2, yMax: 1.2, series },
          notes: [
            ...fs.map((f, k) => `At ${fmtF(f)}: output swing ${n2(gain(runs[k]!))} V of 1 V.`),
            `The crossover, where R and the capacitor's reactance match, is about ${fmtF(fc)}.`,
          ],
        },
        questions,
        takeaway: `A capacitor blocks slow signals (it has time to charge and push back) and passes fast ones. So the capacitor's voltage is a low-pass output and the resistor's is a high-pass output, crossing over near 1/(2πRC) ≈ ${fmtF(fc)}, where each gets about 70%.`,
      };
    },
    hints: (i) => [
      "At very low frequency the capacitor has time to charge fully each cycle, so it takes nearly all the voltage and no current flows.",
      "At very high frequency it never charges much, so it acts like a wire: the resistor takes nearly all the voltage.",
      i.goal.includes("capacitor") && "The crossover frequency is 1/(2πRC). Ten times below or above it is far from the crossover.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "ac-phase",
    version: 1,
    title: "Leads or lags?",
    skills: ["circ.ac-phase", { id: "trig.unit-circle", weight: 0.25 }],
    rating: 1400,
    make: (r, seed) => {
      const kind = pick(r, ["C", "L", "C", "L", "R"] as const);
      const f = pick(r, [50, 60, 100, 200]);
      const w = 2 * Math.PI * f;
      // A small series resistance (5% of the reactance) keeps the simulation physical.
      const X = pick(r, [100, 200, 500]);
      const circuit: Series3 = kind === "C" ? { R: 0.05 * X, C: 1 / (w * X) } : kind === "L" ? { R: 0.05 * X, L: X / w } : { R: X };
      const s1 = drive(circuit, f);
      const s2 = drive(circuit, 2 * f);
      const ratio = s2.I / s1.I;
      const lead = s1.phase > 20 ? "leads" : s1.phase < -20 ? "lags" : "together";
      const part = kind === "C" ? `a ${fmtC(circuit.C!)} capacitor` : kind === "L" ? `a ${fmtL(circuit.L!)} inductor` : `a ${X} Ω resistor`;
      const scale = 1 / Math.max(...s1.wave.i.map(Math.abs));
      const questions: Question[] = [
        {
          id: "phase",
          kind: "choice",
          label: "Current timing",
          prompt: "Compared with the source voltage, the current…",
          options: [
            { id: "leads", label: "Peaks a quarter cycle earlier (leads)" },
            { id: "together", label: "Peaks at the same moment" },
            { id: "lags", label: "Peaks a quarter cycle later (lags)" },
          ],
          answer: lead,
        },
        { id: "double", kind: "choice", label: "Double the frequency", prompt: `At ${2 * f} Hz instead of ${f} Hz, the current's size is…`, options: ratioOptions([0.5, 1, 2]), answer: String([0.5, 1, 2].reduce((b, x) => (Math.abs(Math.log(x / ratio)) < Math.abs(Math.log(b / ratio)) ? x : b))) },
      ];
      return {
        seed,
        goal: `A ${f} Hz sine-wave source drives ${part}${kind === "R" ? "" : " (with a little wire resistance)"}. Predict the current.`,
        scene: {
          kind: "chart",
          setup: [{ title: "Circuit", rows: [["Source", `${f} Hz sine`], ["Component", part]] }],
          chart: {
            x: "time (cycles)",
            y: "voltage, and current scaled to match",
            xMax: 1,
            yMin: -1.2,
            yMax: 1.2,
            series: [
              { label: "Source voltage", color: 3, dashed: true, pts: s1.wave.t.map((t, j) => [t, s1.wave.v[j]!]) },
              { label: "Current (scaled)", color: 0, pts: s1.wave.t.map((t, j) => [t, s1.wave.i[j]! * scale]) },
            ],
          },
          notes: [`Measured phase: current ${s1.phase >= 0 ? "leads" : "lags"} by ${Math.round(Math.abs(s1.phase))}°.`, `Current at ${2 * f} Hz is ×${n2(ratio)} the current at ${f} Hz.`],
        },
        questions,
        takeaway:
          kind === "C"
            ? "A capacitor's current is largest while its voltage is changing fastest, a quarter cycle before the voltage peaks; faster wiggles move more charge, so the current grows with frequency."
            : kind === "L"
              ? "An inductor resists changes in current, so the current builds up a quarter cycle behind the voltage; at higher frequency it has less time to build, so it's smaller."
              : "A resistor just follows Ohm's law moment by moment: current and voltage rise and fall together, at any frequency.",
      };
    },
    hints: () => [
      "Capacitor: current flows while the voltage is changing. When is a sine wave changing fastest?",
      "Inductor: the voltage sets how fast the current changes, so current keeps rising until the voltage turns negative.",
      "A resistor just follows Ohm's law at every instant.",
    ],
  }),
  predictChallenge<ChartScene>({
    id: "resonance",
    version: 1,
    title: "Find the resonance",
    skills: ["circ.resonance", { id: "circ.ac-phase", weight: 0.5 }],
    rating: 1600,
    make: (r, seed) => {
      const L = pick(r, [0.01, 0.05, 0.1]);
      const Cf = pick(r, [1e-6, 4.7e-6, 10e-6]);
      const R = pick(r, [10, 20]);
      const f0 = 1 / (2 * Math.PI * Math.sqrt(L * Cf));
      const fMax = sig2(3 * f0);
      const freqs = Array.from({ length: 36 }, (_, k) => fMax * (0.04 + (0.96 * k) / 35));
      const sweep = (c: Series3) => freqs.map((f) => [f, drive(c, f, 1, 40).I] as [number, number]);
      const peakOf = (c: Series3) => {
        // Golden-section refine around the best sweep point.
        const pts = sweep(c);
        let best = pts.reduce((b, p) => (p[1] > b[1] ? p : b));
        let lo = best[0] * 0.85;
        let hi = best[0] * 1.15;
        for (let k = 0; k < 14; k++) {
          const m1 = lo + (hi - lo) * 0.382;
          const m2 = lo + (hi - lo) * 0.618;
          if (drive(c, m1, 1, 40).I > drive(c, m2, 1, 40).I) hi = m2;
          else lo = m1;
        }
        const f = (lo + hi) / 2;
        best = [f, drive(c, f, 1, 40).I];
        return { pts, f: best[0], I: best[1] };
      };
      const base = peakOf({ R, L, C: Cf });
      const change = pick(r, [
        { text: "a capacitor twice as big", c: { R, L, C: 2 * Cf } },
        { text: "a capacitor four times as big", c: { R, L, C: 4 * Cf } },
        { text: "a capacitor half the size", c: { R, L, C: Cf / 2 } },
        { text: "an inductor four times as big", c: { R, L: 4 * L, C: Cf } },
      ]);
      const bigC = peakOf(change.c);
      const bigR = peakOf({ R: 2 * R, L, C: Cf });
      const fRatio = bigC.f / base.f;
      const iRatio = bigR.I / base.I;
      // Far below (or above) resonance: which part, if doubled, changes the current most?
      const below = r() < 0.5;
      const fLow = (below ? 0.15 : 2) * base.f;
      const iLow = drive({ R, L, C: Cf }, fLow).I;
      const effect = {
        C: Math.abs(Math.log(drive({ R, L, C: 2 * Cf }, fLow).I / iLow)),
        L: Math.abs(Math.log(drive({ R, L: 2 * L, C: Cf }, fLow).I / iLow)),
        R: Math.abs(Math.log(drive({ R: 2 * R, L, C: Cf }, fLow).I / iLow)),
      };
      const limiter = (Object.entries(effect) as [string, number][]).reduce((b, e) => (e[1] > b[1] ? e : b))[0];
      const near = (xs: number[], v: number) => String(xs.reduce((b, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(b / v)) ? x : b)));
      const fopts = [0.5, Math.SQRT1_2, Math.SQRT2, 2];
      const questions: Question[] = [
        {
          id: "c2",
          kind: "choice",
          label: "Swap a part",
          prompt: `Swap in ${change.text}. The peak moves to…`,
          options: fopts.map((x) => ({ id: String(x), label: x === Math.SQRT1_2 ? "×0.71 the frequency" : x === Math.SQRT2 ? "×1.41 the frequency" : `×${x === 0.5 ? "½" : 2} the frequency` })),
          answer: near(fopts, fRatio),
        },
        { id: "r2", kind: "choice", label: "Double R", prompt: "Double the resistance instead. The peak current becomes…", options: ratioOptions([0.5, 1, 2]), answer: near([0.5, 1, 2], iRatio) },
        {
          id: "low",
          kind: "choice",
          label: below ? "Far below resonance" : "Above resonance",
          prompt: `At ${fmtF(sig2(fLow))}, ${below ? "far below" : "well above"} the peak, which part mostly limits the current?`,
          options: [
            { id: "C", label: "The capacitor" },
            { id: "L", label: "The inductor" },
            { id: "R", label: "The resistor" },
          ],
          answer: limiter,
        },
      ];
      const yMax = niceMax(base.I * 1000 * 1.1);
      return {
        seed,
        goal: `A ${R} Ω resistor, ${fmtL(L)} inductor and ${fmtC(Cf)} capacitor in series are driven by a 1 V source while the frequency is swept. Predict how the resonance peak responds.`,
        scene: {
          kind: "chart",
          setup: [{ title: "Series RLC", rows: [["Resistor", `${R} Ω`], ["Inductor", fmtL(L)], ["Capacitor", fmtC(Cf)], ["Peak (as built)", fmtF(base.f)]] }],
          chart: {
            x: "frequency (Hz)",
            y: "current amplitude (mA)",
            xMax: fMax,
            yMin: 0,
            yMax,
            series: [
              { label: "As built", color: 0, pts: base.pts.map(([f, I]) => [f, I * 1000]) },
              { label: change.text[0]!.toUpperCase() + change.text.slice(1), color: 1, pts: bigC.pts.map(([f, I]) => [f, I * 1000]) },
              { label: "Resistance ×2", color: 2, pts: bigR.pts.map(([f, I]) => [f, I * 1000]) },
            ],
          },
          notes: [
            `Peak: ${fmtF(base.f)} as built, ${fmtF(bigC.f)} with ${change.text} (×${n2(fRatio)}).`,
            `Peak current: ${n1(base.I * 1000)} mA as built, ${n1(bigR.I * 1000)} mA with resistance doubled.`,
          ],
        },
        questions,
        takeaway: "At resonance the inductor's and capacitor's pushes cancel, so only the resistor limits the current. The peak sits at 1/(2π√(LC)): doubling C moves it down by √2. Below resonance the capacitor dominates; above it, the inductor.",
      };
    },
    hints: () => [
      "Resonance is where the inductor's and capacitor's effects cancel: f₀ = 1/(2π√(LC)).",
      "At the peak, what's left to limit the current once L and C cancel?",
      "At low frequency a capacitor barely lets current through; an inductor barely notices slow changes.",
    ],
  }),
];
