import { rng } from "@academic-benchmark/content/browser";
import { describe, expect, it } from "vitest";
import { circuits, kinetics, mechanics, predict, thermo, views } from "../src/index.ts";
import type { PredictInstance, PredictResponse } from "../src/sim/predict.ts";
import type { Lab } from "../src/types.ts";

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 3);
const LABS: Lab<PredictInstance<any>, PredictResponse>[] = [circuits.circuitsLab, mechanics.mechanicsLab, thermo.thermoLab, kinetics.kineticsLab, views.viewsLab];

/** The response a perfect student would give. */
function perfect(inst: PredictInstance): PredictResponse {
  const answers: Record<string, string> = {};
  for (const q of inst.questions) {
    if (q.kind === "choice") answers[q.id] = q.answer;
    else if (q.kind === "number") answers[q.id] = String(q.answer);
    else if (q.kind === "grid") answers[q.id] = q.answer;
    else predict.expectedRanks(q).forEach((r, i) => (answers[`${q.id}.${q.items[i]!.id}`] = String(r)));
  }
  return { answers };
}

/** Flip one answer so it's wrong. */
function spoil(inst: PredictInstance, res: PredictResponse): PredictResponse {
  const q = inst.questions[0]!;
  const answers = { ...res.answers };
  if (q.kind === "choice") answers[q.id] = q.options.find((o) => o.id !== q.answer)!.id;
  else if (q.kind === "number") answers[q.id] = String(q.answer + 3 * q.tolerance + 1);
  else if (q.kind === "grid") answers[q.id] = q.answer.replace(/0/, "1") === q.answer ? q.answer.replace(/1(?=[^1]*$)/, "0") || "1" : q.answer.replace(/0/, "1");
  else {
    const ranks = predict.expectedRanks(q);
    // Reverse the order: wrong unless every item ties.
    const max = Math.max(...ranks);
    q.items.forEach((it, i) => (answers[`${q.id}.${it.id}`] = String(max + 1 - ranks[i]!)));
  }
  return { answers };
}

describe("engineering labs", () => {
  for (const lab of LABS)
    for (const c of lab.challenges)
      describe(`${lab.id}/${c.id}`, () => {
        it("is deterministic per seed", () => {
          for (const s of SEEDS.slice(0, 5)) expect(JSON.stringify(c.generate(s))).toBe(JSON.stringify(c.generate(s)));
        });
        it("accepts a perfect answer, rejects a wrong one, and asks again for a blank one", () => {
          for (const s of SEEDS) {
            const inst = c.generate(s);
            const good = perfect(inst);
            expect(c.check(inst, good).correct, `${c.id} seed ${s}`).toBe(true);
            const q = inst.questions[0]!;
            const allTie = q.kind === "rank" && new Set(predict.expectedRanks(q)).size === 1;
            if (!allTie) expect(c.check(inst, spoil(inst, good)).correct, `${c.id} seed ${s} spoiled`).toBe(false);
            expect(c.check(inst, { answers: {} }).unreadable).toBe(true);
            for (const qq of inst.questions) if (qq.kind === "choice") expect(qq.options.map((o) => o.id)).toContain(qq.answer);
            expect(c.hints(inst).length).toBeGreaterThan(0);
          }
        });
      });
});

describe("rank grading", () => {
  const q: predict.RankQuestion = { id: "r", kind: "rank", label: "R", prompt: "", more: "", items: ["A", "B", "C"].map((id) => ({ id, label: id })), values: [4, 1, 1] };
  it("needs ties ranked equal but not specific numbers", () => {
    expect(predict.gradeQuestion(q, { "r.A": "1", "r.B": "2", "r.C": "2" }).correct).toBe(true);
    expect(predict.gradeQuestion(q, { "r.A": "1", "r.B": "3", "r.C": "3" }).correct).toBe(true);
    expect(predict.gradeQuestion(q, { "r.A": "1", "r.B": "2", "r.C": "3" }).correct).toBe(false);
    expect(predict.gradeQuestion(q, { "r.A": "1", "r.B": "2" }).missing).toBeDefined();
  });
});

describe("circuit solver", () => {
  const { layout, solveCircuit, FULL, transient, FARADS, BULB_OHMS } = circuits;
  const b = (id: string): circuits.Part => ({ kind: "bulb", id });
  it("solves a bulb in series with a parallel pair", () => {
    const { parts } = layout({ s: [b("A"), { p: [b("B"), b("C")] }] });
    const p = solveCircuit(parts).power;
    // R = 10 + 5 = 15 Ω: I = 0.4 A through A, 0.2 A through B and C.
    expect(p.A).toBeCloseTo(0.4 ** 2 * 10, 6);
    expect(p.B).toBeCloseTo(0.2 ** 2 * 10, 6);
    expect(p.C).toBeCloseTo(p.B!, 9);
  });
  it("shorts a bulb when a parallel switch closes", () => {
    const { parts } = layout({ s: [b("A"), { p: [b("B"), { kind: "switch", id: "k" }] }] });
    const after = solveCircuit(parts, { closed: new Set(["k"]) }).power;
    expect(after.A).toBeCloseTo(FULL, 6);
    expect(after.B).toBeLessThan(1e-9);
  });
  it("charges a capacitor with time constant RC", () => {
    const { parts } = layout({ s: [{ kind: "switch", id: "k" }, b("A"), { kind: "capacitor", id: "cap" }] });
    const tr = transient(parts, 5, 2000);
    const tau = circuits.settleTime(tr, "A");
    expect(tau).toBeCloseTo(BULB_OHMS * FARADS, 1);
    expect(tr.power.A![0]).toBeCloseTo(FULL, 2);
  });
});

describe("mechanics solvers", () => {
  it("beam elements match the cantilever formula PL³/3EI", () => {
    const beam = { length: 2, width: 5, depth: 5, load: 200 };
    const { w } = mechanics.solveBeam(beam);
    const I = (0.05 * 0.05 ** 3) / 12;
    expect(-w[w.length - 1]!).toBeCloseTo((200 * 8) / (3 * mechanics.E_WOOD * I), 8);
  });
  it("solves a symmetric triangle truss", () => {
    const t: mechanics.Truss = {
      nodes: [[0, 0], [2, 0], [1, 1]],
      members: [[0, 1], [0, 2], [1, 2]],
      supports: [{ node: 0, type: "pin" }, { node: 1, type: "roller" }],
      load: { node: 2, fx: 0, fy: -10 },
    };
    const { force } = mechanics.solveTruss(t);
    // 45° legs each carry 10/(2 sin45°) in compression; the tie carries 5 in tension.
    expect(force[0]).toBeCloseTo(5, 6);
    expect(force[1]).toBeCloseTo(-10 / (2 * Math.SQRT1_2), 6);
  });
  it("idler gears flip direction but not speed ratio", () => {
    const g = (teeth: number, x: number, shaft: number): mechanics.Gear => ({ id: "", teeth, x, y: 0, shaft, rpm: 0 });
    const r = mechanics.radius;
    const gears = [g(20, 0, 1), g(40, r(20) + r(40), 2), g(10, r(20) + 2 * r(40) + r(10), 3)];
    const out = mechanics.spinGears(gears, 60);
    expect(out[2]!.rpm).toBeCloseTo(120, 9);
  });
});

describe("heat and kinetics solvers", () => {
  it("conduction time scales with length squared", () => {
    const a = thermo.rod(0.1, 1e-4, { probeTarget: 60 });
    const b = thermo.rod(0.2, 1e-4, { probeTarget: 60 });
    expect(b.reached / a.reached).toBeCloseTo(4, 1);
  });
  it("two bodies end at the heat-capacity weighted mean", () => {
    const ex = thermo.exchange({ label: "w", material: "water", mass: 1, temp: 20 }, { label: "c", material: "copper", mass: 1, temp: 100 });
    expect(ex.ta[ex.ta.length - 1]![1]).toBeCloseTo(ex.final, 3);
    expect(ex.final).toBeCloseTo((4186 * 20 + 385 * 100) / (4186 + 385), 9);
  });
  it("stochastic decay follows the first-order half-life on average", () => {
    const rx: kinetics.Reaction[] = [{ from: "A", to: "P", k: Math.LN2 / 10, order: 1 }];
    const left = Array.from({ length: 20 }, (_, i) => {
      const run = kinetics.ssa(rng(i + 1), { A: 1000 }, rx, 20, 20);
      return run.counts.A[run.counts.A.length - 1]!;
    });
    const mean = left.reduce((s, v) => s + v, 0) / left.length;
    expect(mean).toBeGreaterThan(230);
    expect(mean).toBeLessThan(270);
  });
  it("second-order half-life halves when concentration doubles", () => {
    const rx: kinetics.Reaction[] = [{ from: "A", to: "P", k: 0.02, order: 2 }];
    const a = kinetics.ode({ A: 1 }, rx, 200);
    const b = kinetics.ode({ A: 2 }, rx, 200);
    expect(kinetics.halfLife(b.t, b.A) / kinetics.halfLife(a.t, a.A)).toBeCloseTo(0.5, 2);
  });
});

describe("drafting lab projection", () => {
  // An L-shaped step: tall column front-left.
  const part: views.Part = [
    [2, 1],
    [1, 1],
  ];
  it("projects views with depth edges", () => {
    expect(views.project(part, "front")).toEqual([
      [0, 0],
      [0, null],
    ]);
    expect(views.project(part, "top")).toEqual([
      [0, 1],
      [1, 1],
    ]);
    // From the right, the tall column is hidden behind? No: right view sees x = 1 first, the tall one is farther.
    expect(views.project(part, "right")).toEqual([
      [0, 1],
      [0, null],
    ]);
  });
  it("four quarter turns are the identity", () => {
    const p: views.Part = [
      [1, 2, 0],
      [3, 1, 1],
      [1, 0, 2],
    ];
    const r4 = views.rotateCW(views.rotateCW(views.rotateCW(views.rotateCW(p))));
    expect(r4).toEqual(p);
    expect(views.partSig(views.rotateCW(p))).not.toBe(views.partSig(p));
  });
});

describe("heat engine and AC solvers", () => {
  it("a rectangle cycle's net work is its area, and a Carnot cycle hits 1 - Tc/Th", () => {
    const a = { P: 100, V: 2 };
    const b = { P: 300, V: 2 };
    const c = { P: 300, V: 6 };
    const d = { P: 100, V: 6 };
    const cyc = thermo.runCycle([
      { kind: "isochoric", from: a, to: b },
      { kind: "isobaric", from: b, to: c },
      { kind: "isochoric", from: c, to: d },
      { kind: "isobaric", from: d, to: a },
    ]);
    expect(cyc.W).toBeCloseTo(800, 6);
    const g = thermo.GAMMA;
    const Th = 600;
    const Tc = 300;
    const A = { V: 2, P: Th / 2 };
    const B = { V: 4, P: Th / 4 };
    const Cv = B.V * (Th / Tc) ** (1 / (g - 1));
    const Dv = A.V * (Th / Tc) ** (1 / (g - 1));
    const carnot = thermo.runCycle([
      { kind: "isothermal", from: A, to: B },
      { kind: "adiabatic", from: B, to: { V: Cv, P: Tc / Cv } },
      { kind: "isothermal", from: { V: Cv, P: Tc / Cv }, to: { V: Dv, P: Tc / Dv } },
      { kind: "adiabatic", from: { V: Dv, P: Tc / Dv }, to: A },
    ]);
    expect(carnot.efficiency).toBeCloseTo(0.5, 3);
  });
  it("capacitor current leads, inductor current lags, by about 90 degrees", () => {
    const f = 50;
    const w = 2 * Math.PI * f;
    const cap = circuits.drive({ R: 1, C: 1 / (w * 100) }, f);
    const ind = circuits.drive({ R: 1, L: 100 / w }, f);
    expect(cap.phase).toBeGreaterThan(85);
    expect(ind.phase).toBeLessThan(-85);
    expect(cap.I).toBeCloseTo(0.01, 3);
  });
  it("RLC current peaks at 1/(2 pi sqrt(LC)) with amplitude V/R", () => {
    const L = 0.05;
    const C = 4.7e-6;
    const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
    const at = circuits.drive({ R: 10, L, C }, f0);
    expect(at.I).toBeCloseTo(0.1, 2);
    expect(circuits.drive({ R: 10, L, C }, f0 * 1.2).I).toBeLessThan(at.I);
  });
});

describe("sketch constraint solver and second law", () => {
  const rect: views.Sketch = {
    points: [[0, 0], [50, 0], [50, 30], [0, 30]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0]],
    constraints: [],
  };
  it("counts degrees of freedom like a CAD solver", () => {
    expect(views.dof(rect)).toBe(8);
    const hv: views.Constraint[] = [
      { type: "horizontal", line: 0 },
      { type: "vertical", line: 1 },
      { type: "horizontal", line: 2 },
    ];
    expect(views.dof(rect, hv)).toBe(5);
    // The fourth side can still lean (its corner is free), so making it vertical counts...
    expect(views.dof(rect, [...hv, { type: "vertical", line: 3 }])).toBe(4);
    // ...but once both sides are vertical, "parallel" adds nothing.
    expect(views.dof(rect, [...hv, { type: "vertical", line: 3 }, { type: "parallel", a: 1, b: 3 }])).toBe(4);
    const full: views.Constraint[] = [...hv, { type: "fix", p: 0 }, { type: "length", line: 0, value: 50 }, { type: "length", line: 1, value: 30 }];
    expect(views.dof(rect, full)).toBe(1); // one free: the left side is not yet vertical, so it can lean
    expect(views.dof(rect, [...full, { type: "vertical", line: 3 }])).toBe(0);
  });
  it("a reversed Carnot cycle pumps heat at T_hot / (T_hot - T_cold) per unit work", () => {
    const cyc = thermo.carnotCycle(300, 270, true);
    const Qh = -cyc.legs.filter((l) => l.Q < 0).reduce((s, l) => s + l.Q, 0);
    expect(Qh / -cyc.W).toBeCloseTo(10, 2);
  });
});
