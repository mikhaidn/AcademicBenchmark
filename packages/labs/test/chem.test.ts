import { describe, expect, it } from "vitest";
import { chem } from "../src/index.ts";

const { parseFormula, molarMass, balance, formatEquation, react, titrationPH, equivalenceVolumes, runEquilibrium } = chem;

describe("chemistry engine", () => {
  it("parses formulas with groups and hydrates", () => {
    expect(parseFormula("Ca(OH)2")).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula("CuSO4·5H2O")).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula("[Fe(CN)6]3-")).toEqual({ Fe: 1, C: 6, N: 6 });
    expect(parseFormula("NaCl(aq)")).toEqual({ Na: 1, Cl: 1 });
    expect(() => parseFormula("Xx2")).toThrow(/Unknown element/);
    expect(() => parseFormula("Ca(OH")).toThrow();
    expect(molarMass("H2O")).toBeCloseTo(18.015, 2);
    expect(molarMass("C6H12O6")).toBeCloseTo(180.16, 1);
  });

  it("balances equations", () => {
    expect(formatEquation(balance("H2 + O2 -> H2O"))).toBe("2H2 + O2 → 2H2O");
    expect(balance("C3H8 + O2 -> CO2 + H2O").coeffs).toEqual([1, 5, 3, 4]);
    expect(balance("Fe + O2 = Fe2O3").coeffs).toEqual([4, 3, 2]);
    expect(balance("KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2").coeffs).toEqual([2, 16, 2, 2, 8, 5]);
    expect(balance("2H2 + O2 -> 2H2O").coeffs).toEqual([2, 1, 2]);
    expect(() => balance("H2 -> O2")).toThrow(/one side/);
  });

  it("finds the limiting reagent", () => {
    const eq = balance("H2 + O2 -> H2O");
    // 4 g H2 is ~2 mol (needs 1 mol O2); 16 g O2 is 0.5 mol, so oxygen limits.
    const r = react(eq, [4, 16]);
    expect(r.limiting).toBe(1);
    expect(r.after[2]).toBeCloseTo(18.0, 0);
    // Mass is conserved.
    expect(r.after.reduce((a, b) => a + b, 0)).toBeCloseTo(20, 1);
  });

  it("titrates strong and weak acids", () => {
    const strong = { kind: "acid" as const, pK: [-6], conc: 0.1, volume: 25 };
    expect(titrationPH(strong, 0.1, 0)).toBeCloseTo(1, 1);
    expect(titrationPH(strong, 0.1, 25)).toBeCloseTo(7, 1);
    expect(titrationPH(strong, 0.1, 50)).toBeGreaterThan(12);
    const acetic = { kind: "acid" as const, pK: [4.76], conc: 0.1, volume: 25 };
    expect(titrationPH(acetic, 0.1, 0)).toBeCloseTo(2.88, 1);
    // Half-equivalence: pH = pKa.
    expect(titrationPH(acetic, 0.1, 12.5)).toBeCloseTo(4.76, 1);
    // Equivalence of a weak acid is basic.
    expect(titrationPH(acetic, 0.1, 25)).toBeGreaterThan(8.3);
    const carbonic = { kind: "acid" as const, pK: [6.35, 10.33], conc: 0.1, volume: 25 };
    expect(equivalenceVolumes(carbonic, 0.1)).toEqual([25, 50]);
  });

  it("titrates a weak base with strong acid", () => {
    const nh3 = { kind: "base" as const, pK: [4.75], conc: 0.1, volume: 25 };
    expect(titrationPH(nh3, 0.1, 0)).toBeCloseTo(11.12, 1);
    expect(titrationPH(nh3, 0.1, 12.5)).toBeCloseTo(9.25, 1);
    expect(titrationPH(nh3, 0.1, 25)).toBeLessThan(6);
  });

  it("settles to K and shifts after a spike", () => {
    const eq = { a: 1, b: 0, c: 1, d: 0, kf: 0.2, kr: 0.1, EaF: 50, EaR: 50 };
    const run = runEquilibrium(eq, { A: 1, B: 0, C: 0, D: 0 }, 25, 100, [{ at: 50, add: { A: 1 } }]);
    const mid = run[Math.floor(run.length / 2) - 1]!;
    expect(mid.y[2]! / mid.y[0]!).toBeCloseTo(2, 2);
    const end = run[run.length - 1]!;
    expect(end.y[2]! / end.y[0]!).toBeCloseTo(2, 2);
    expect(end.y[0]! + end.y[2]!).toBeCloseTo(2, 3);
  });
});

describe("stiff equilibrium", () => {
  it("stays finite when heating speeds the reaction up a lot", () => {
    const eq = { a: 1, b: 1, c: 2, d: 0, kf: 0.4, kr: 0.008, EaF: 165, EaR: 175 };
    const run = chem.runEquilibrium(eq, { A: 1, B: 1, C: 0, D: 0 }, 100, 60, [{ at: 30, temp: 140 }]);
    expect(run.every((p) => p.y.every(Number.isFinite))).toBe(true);
    const end = run[run.length - 1]!;
    expect(end.Q / end.K).toBeCloseTo(1, 2);
  });
});
