/**
 * Chemistry sandbox engine: formulas and molar masses, equation balancing,
 * limiting-reagent stoichiometry, titration curves from the full charge
 * balance, and mass-action kinetics toward equilibrium. Everything is plain
 * math with no grading, so the playground can show exactly what it computes.
 */

/** Standard atomic weights (IUPAC, abridged to 3 to 4 decimals). */
export const ATOMIC_MASS: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18,
  Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078,
  Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38,
  Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
  Mo: 95.95, Ag: 107.87, Cd: 112.41, Sn: 118.71, Sb: 121.76, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33, W: 183.84,
  Pt: 195.08, Au: 196.97, Hg: 200.59, Pb: 207.2, Bi: 208.98, U: 238.03,
};

export type Counts = Record<string, number>;

const add = (into: Counts, from: Counts, k = 1) => {
  for (const [el, n] of Object.entries(from)) into[el] = (into[el] ?? 0) + n * k;
  return into;
};

/**
 * Parse a formula like "Ca(OH)2", "CuSO4·5H2O" or "[Fe(CN)6]3-" into element
 * counts. Charges and state labels such as (aq) are ignored. Throws on bad input.
 */
export function parseFormula(raw: string): Counts {
  const src = raw
    .trim()
    .replace(/\((s|l|g|aq)\)$/i, "")
    .replace(/\^?\d*[+-]$/, "")
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  if (!src) throw new Error("Empty formula");
  // Hydrates: "CuSO4·5H2O" or "CuSO4*5H2O" or "CuSO4.5H2O".
  const parts = src.split(/[·*.•]/);
  const total: Counts = {};
  for (const part of parts) {
    const m = part.match(/^(\d+)(.*)$/);
    add(total, group(m ? m[2]! : part), m ? Number(m[1]) : 1);
  }
  return total;

  function group(s: string): Counts {
    let i = 0;
    const read = (): Counts => {
      const out: Counts = {};
      while (i < s.length) {
        const ch = s[i]!;
        if (ch === "(" || ch === "[") {
          i++;
          const inner = read();
          const close = s[i];
          if (close !== ")" && close !== "]") throw new Error(`Missing closing bracket in ${raw}`);
          i++;
          add(out, inner, num());
        } else if (ch === ")" || ch === "]") {
          return out;
        } else if (/[A-Z]/.test(ch)) {
          let el = ch;
          i++;
          while (i < s.length && /[a-z]/.test(s[i]!)) el += s[i++];
          if (!(el in ATOMIC_MASS)) throw new Error(`Unknown element “${el}”`);
          out[el] = (out[el] ?? 0) + num();
        } else {
          throw new Error(`Can't read “${ch}” in ${raw}`);
        }
      }
      return out;
    };
    const num = () => {
      let d = "";
      while (i < s.length && /\d/.test(s[i]!)) d += s[i++];
      return d ? Number(d) : 1;
    };
    const out = read();
    if (i < s.length) throw new Error(`Unmatched “${s[i]}” in ${raw}`);
    return out;
  }
}

export function molarMass(formula: string | Counts): number {
  const c = typeof formula === "string" ? parseFormula(formula) : formula;
  return Object.entries(c).reduce((s, [el, n]) => s + ATOMIC_MASS[el]! * n, 0);
}

// ---------------------------------------------------------------------------
// Balancing

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** Exact rational arithmetic on [numerator, denominator] pairs, enough for small matrices. */
type Q = [number, number];
const q = (n: number, d = 1): Q => {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1;
  return [n / g, d / g];
};
const qsub = (a: Q, b: Q): Q => q(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const qmul = (a: Q, b: Q): Q => q(a[0] * b[0], a[1] * b[1]);
const qdiv = (a: Q, b: Q): Q => q(a[0] * b[1], a[1] * b[0]);

export interface Equation {
  reactants: string[];
  products: string[];
  /** Smallest whole-number coefficients, reactants then products. */
  coeffs: number[];
}

/** Split "2H2 + O2 -> 2H2O" into species, dropping any coefficients typed in front. */
export function parseEquation(raw: string): { reactants: string[]; products: string[] } {
  const sides = raw.split(/\s*(?:->|→|=>|⇌|<=>|=)\s*/);
  if (sides.length !== 2) throw new Error("Write it as reactants -> products");
  const side = (s: string) =>
    s
      .split(/\s+\+\s+|\s*\+\s*(?=[A-Z0-9([])/)
      .map((x) => x.trim().replace(/^\d+\s*/, ""))
      .filter(Boolean);
  const [reactants, products] = sides.map(side) as [string[], string[]];
  if (!reactants.length || !products.length) throw new Error("Both sides need at least one species");
  return { reactants, products };
}

/**
 * Balance an equation by finding the null space of the element matrix with
 * exact fractions. Throws when there's no unique balance (e.g. two
 * independent reactions mixed together) or an element appears on one side only.
 */
export function balance(raw: string): Equation {
  const { reactants, products } = parseEquation(raw);
  const species = [...reactants, ...products];
  const counts = species.map(parseFormula);
  const els = [...new Set(counts.flatMap((c) => Object.keys(c)))];
  for (const el of els) {
    const inR = reactants.some((_, i) => counts[i]![el]);
    const inP = products.some((_, i) => counts[reactants.length + i]![el]);
    if (inR !== inP) throw new Error(`${el} appears on only one side`);
  }
  const n = species.length;
  const M: Q[][] = els.map((el) => species.map((_, j) => q((counts[j]![el] ?? 0) * (j < reactants.length ? 1 : -1))));
  // Row-reduce.
  const pivots: number[] = [];
  let row = 0;
  for (let col = 0; col < n && row < M.length; col++) {
    const p = M.findIndex((r, i) => i >= row && r[col]![0] !== 0);
    if (p < 0) continue;
    [M[row], M[p]] = [M[p]!, M[row]!];
    const pv = M[row]![col]!;
    M[row] = M[row]!.map((v) => qdiv(v, pv));
    for (let i = 0; i < M.length; i++) {
      if (i === row || M[i]![col]![0] === 0) continue;
      const f = M[i]![col]!;
      M[i] = M[i]!.map((v, j) => qsub(v, qmul(f, M[row]![j]!)));
    }
    pivots.push(col);
    row++;
  }
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j));
  if (free.length !== 1) throw new Error(free.length ? "More than one way to balance this; it may be two reactions" : "This can't be balanced");
  const f = free[0]!;
  const x: Q[] = Array.from({ length: n }, () => q(0));
  x[f] = q(1);
  pivots.forEach((col, r) => (x[col] = qsub(q(0), M[r]![f]!)));
  const lcm = x.reduce((l, v) => (l * v[1]) / gcd(l, v[1]), 1);
  let ints = x.map((v) => (v[0] * lcm) / v[1]);
  if (ints.some((v) => v <= 0)) {
    if (ints.every((v) => v < 0)) ints = ints.map((v) => -v);
    else throw new Error("No balance with positive coefficients");
  }
  const g = ints.reduce((a, b) => gcd(a, b));
  return { reactants, products, coeffs: ints.map((v) => v / g) };
}

export function formatEquation(eq: Equation): string {
  const term = (s: string, i: number) => (eq.coeffs[i] === 1 ? s : `${eq.coeffs[i]}${s}`);
  return `${eq.reactants.map(term).join(" + ")} → ${eq.products.map((s, i) => term(s, i + eq.reactants.length)).join(" + ")}`;
}

// ---------------------------------------------------------------------------
// Stoichiometry

export interface Reacted {
  /** Moles of reaction that run (extent). */
  extent: number;
  /** Index into reactants of the one that runs out first, if any reactant was given. */
  limiting?: number;
  /** Grams per species after the reaction, reactants then products. */
  after: number[];
  /** Moles per species after the reaction. */
  molesAfter: number[];
  masses: number[];
}

/** Mix the given grams of each reactant (products start at zero) and run to completion. */
export function react(eq: Equation, grams: number[]): Reacted {
  const species = [...eq.reactants, ...eq.products];
  const masses = species.map((s) => molarMass(s));
  const moles = eq.reactants.map((_, i) => Math.max(0, grams[i] ?? 0) / masses[i]!);
  let extent = Infinity;
  let limiting: number | undefined;
  moles.forEach((m, i) => {
    const e = m / eq.coeffs[i]!;
    if (e < extent) [extent, limiting] = [e, i];
  });
  if (!Number.isFinite(extent)) extent = 0;
  const molesAfter = species.map((_, i) => (i < eq.reactants.length ? moles[i]! - extent * eq.coeffs[i]! : extent * eq.coeffs[i]!));
  return { extent, limiting, molesAfter, after: molesAfter.map((m, i) => Math.max(0, m * masses[i]!)), masses };
}

// ---------------------------------------------------------------------------
// Titration

export const KW = 1e-14;

export interface Analyte {
  kind: "acid" | "base";
  /** pKa values for an acid (1 to 3), or pKb values for a base. Use [-6] for a strong one. */
  pK: number[];
  /** Concentration, mol/L. */
  conc: number;
  /** Volume, mL. */
  volume: number;
}

/**
 * Fractions of each protonation state for a polyprotic acid at [H+] = h.
 * alpha[k] is the fraction that has given up k protons.
 */
export function alphas(h: number, Ka: number[]): number[] {
  const terms = [1];
  for (const K of Ka) terms.push(terms[terms.length - 1]! * K / h);
  const s = terms.reduce((a, b) => a + b, 0);
  return terms.map((t) => t / s);
}

/**
 * pH of the analyte after adding `added` mL of strong titrant (NaOH for an
 * acid, HCl for a base) at `titrantConc`. Solves the full charge balance by
 * bisection on pH, so buffers, equivalence points and excess titrant all fall
 * out of the same equation.
 */
export function titrationPH(a: Analyte, titrantConc: number, added: number): number {
  const Vt = (a.volume + added) / 1000;
  const C = (a.conc * a.volume) / 1000 / Vt;
  const T = (titrantConc * added) / 1000 / Vt;
  const K = a.pK.map((p) => 10 ** -p);
  // For a base, work with its conjugate acid: pKa = 14 - pKb (reverse order).
  const Ka = a.kind === "acid" ? K : [...a.pK].reverse().map((p) => 10 ** -(14 - p));
  const n = Ka.length;
  const balance = (pH: number) => {
    const h = 10 ** -pH;
    const oh = KW / h;
    const al = alphas(h, Ka);
    if (a.kind === "acid") {
      // [H+] + [Na+] = [OH-] + sum k·[A^k-]
      const anions = al.reduce((s, f, k) => s + k * f * C, 0);
      return h + T - oh - anions;
    }
    // Base B fully protonated would be BH_n^{n+}; charge on species with k protons lost = n - k.
    const cations = al.reduce((s, f, k) => s + (n - k) * f * C, 0);
    return h + cations - oh - T;
  };
  let lo = -2;
  let hi = 16;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    // balance decreases as pH rises.
    if (balance(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function titrationCurve(a: Analyte, titrantConc: number, maxAdded: number, points = 241): [number, number][] {
  return Array.from({ length: points }, (_, i) => {
    const v = (maxAdded * i) / (points - 1);
    return [v, titrationPH(a, titrantConc, v)];
  });
}

/** Equivalence volumes, mL: one per proton for an acid, one per pK for a base. */
export const equivalenceVolumes = (a: Analyte, titrantConc: number) => a.pK.map((_, k) => ((k + 1) * a.conc * a.volume) / titrantConc);

export interface Indicator {
  id: string;
  name: string;
  range: [number, number];
  colors: [string, string];
}

export const INDICATORS: Indicator[] = [
  { id: "methyl-orange", name: "Methyl orange", range: [3.1, 4.4], colors: ["#D9442B", "#E8B931"] },
  { id: "methyl-red", name: "Methyl red", range: [4.4, 6.2], colors: ["#D23A4E", "#E8C431"] },
  { id: "bromothymol-blue", name: "Bromothymol blue", range: [6.0, 7.6], colors: ["#E2C93A", "#2F6FC4"] },
  { id: "phenolphthalein", name: "Phenolphthalein", range: [8.2, 10.0], colors: ["#FFFFFF", "#D63C9A"] },
];

/** Blend an indicator's two colours across its transition range. */
export function indicatorColor(ind: Indicator, pH: number): string {
  const t = Math.min(1, Math.max(0, (pH - ind.range[0]) / (ind.range[1] - ind.range[0])));
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = ind.colors.map(rgb) as [number[], number[]];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(", ")})`;
}

export interface AnalytePreset {
  id: string;
  name: string;
  kind: "acid" | "base";
  pK: number[];
}

export const ANALYTES: AnalytePreset[] = [
  { id: "hcl", name: "Hydrochloric acid (strong)", kind: "acid", pK: [-6] },
  { id: "acetic", name: "Acetic acid (weak, pKa 4.76)", kind: "acid", pK: [4.76] },
  { id: "formic", name: "Formic acid (weak, pKa 3.75)", kind: "acid", pK: [3.75] },
  { id: "hcn", name: "Hydrocyanic acid (very weak, pKa 9.2)", kind: "acid", pK: [9.21] },
  { id: "carbonic", name: "Carbonic acid (diprotic)", kind: "acid", pK: [6.35, 10.33] },
  { id: "phosphoric", name: "Phosphoric acid (triprotic)", kind: "acid", pK: [2.15, 7.2, 12.35] },
  { id: "naoh", name: "Sodium hydroxide (strong base)", kind: "base", pK: [-6] },
  { id: "ammonia", name: "Ammonia (weak base, pKb 4.75)", kind: "base", pK: [4.75] },
];

// ---------------------------------------------------------------------------
// Rates and equilibrium

export const R = 8.314;

export interface Equilibrium {
  /** Stoichiometry of aA + bB ⇌ cC + dD; set b or d to 0 to drop a species. */
  a: number;
  b: number;
  c: number;
  d: number;
  /** Forward and reverse rate constants at 25 °C (mass-action, orders = coefficients). */
  kf: number;
  kr: number;
  /** Activation energies, kJ/mol, for the temperature dependence. */
  EaF: number;
  EaR: number;
}

/** Rate constant at temperature T (°C), from its value at 25 °C by Arrhenius. */
export const kAt = (k25: number, EaKJ: number, TC: number) => k25 * Math.exp(((-EaKJ * 1000) / R) * (1 / (TC + 273.15) - 1 / 298.15));

export interface Spike {
  /** Time of the change, s. */
  at: number;
  /** Concentration added to each species (mol/L), may be negative to remove. */
  add?: Partial<Record<"A" | "B" | "C" | "D", number>>;
  /** New temperature from this time on, °C. */
  temp?: number;
}

export type Conc = Record<"A" | "B" | "C" | "D", number>;

/** Integrate the reversible reaction (backward Euler on the extent), applying spikes as they come. */
export function runEquilibrium(eq: Equilibrium, start: Conc, tempC: number, tEnd: number, spikes: Spike[] = [], steps = 3000) {
  const keys = ["A", "B", "C", "D"] as const;
  const nu = [-eq.a, -eq.b, eq.c, eq.d];
  let T = tempC;
  let kf = kAt(eq.kf, eq.EaF, T);
  let kr = kAt(eq.kr, eq.EaR, T);
  const rate = (y: number[]) => {
    const pos = y.map((v) => Math.max(0, v));
    const fwd = kf * pos[0]! ** eq.a * pos[1]! ** eq.b;
    const rev = kr * pos[2]! ** eq.c * pos[3]! ** eq.d;
    return fwd - rev;
  };
  let y = keys.map((k) => start[k]);
  const h = tEnd / steps;
  const out: { t: number; y: number[]; Q: number; K: number }[] = [];
  const pending = [...spikes].sort((p, q2) => p.at - q2.at);
  const Qof = (v: number[]) => {
    const num = Math.max(v[2]!, 1e-12) ** eq.c * Math.max(v[3]!, 1e-12) ** eq.d;
    const den = Math.max(v[0]!, 1e-12) ** eq.a * Math.max(v[1]!, 1e-12) ** eq.b;
    return num / den;
  };
  for (let i = 0; i <= steps; i++) {
    const t = i * h;
    while (pending.length && pending[0]!.at <= t + 1e-12) {
      const s = pending.shift()!;
      if (s.add) y = y.map((v, j) => Math.max(0, v + (s.add![keys[j]!] ?? 0)));
      if (s.temp !== undefined) {
        T = s.temp;
        kf = kAt(eq.kf, eq.EaF, T);
        kr = kAt(eq.kr, eq.EaR, T);
      }
    }
    out.push({ t, y, Q: Qof(y), K: kf / kr });
    // One reaction means one unknown, the extent ξ. Backward Euler on ξ is stable however fast
    // the rate constants get (e.g. after heating), and the rate falls as ξ grows, so bisection finds it.
    const sub = 4;
    const hs = h / sub;
    for (let k = 0; k < sub; k++) {
      let lo = -Infinity;
      let hi = Infinity;
      y.forEach((v, j) => {
        if (nu[j]! < 0) hi = Math.min(hi, v / -nu[j]!);
        if (nu[j]! > 0) lo = Math.max(lo, -v / nu[j]!);
      });
      if (!Number.isFinite(lo)) lo = -1e6;
      if (!Number.isFinite(hi)) hi = 1e6;
      const at = (xi: number) => y.map((v, j) => v + nu[j]! * xi);
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        if (mid - hs * rate(at(mid)) < 0) lo = mid;
        else hi = mid;
      }
      y = at((lo + hi) / 2).map((v) => Math.max(0, v));
    }
  }
  return out;
}
