import { loadContent } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { challengeKey, challengeTags, graphing, LABS } from "../src/index.ts";

const { FAMILIES, graphingLab, snap } = graphing;
const skillIds = new Set(loadContent().groups.flatMap((g) => g.skills.map((s) => s.id)));
const SEEDS = Array.from({ length: 150 }, (_, i) => i * 7919 + 1);

describe("lab registry", () => {
  it("has unique keys and only tags skills that exist", () => {
    const keys = LABS.flatMap((l) => l.challenges.map((c) => challengeKey(l, c)));
    expect(new Set(keys).size).toBe(keys.length);
    for (const lab of LABS)
      for (const c of lab.challenges) {
        for (const t of challengeTags(c)) expect(skillIds, `${c.id} tags ${t.id}`).toContain(t.id);
        expect(c.hints(c.generate(1)).length).toBeGreaterThan(0);
      }
  });
});

describe("graphing lab", () => {
  for (const c of graphingLab.challenges) {
    describe(c.id, () => {
      it("generates deterministically", () => {
        for (const s of SEEDS.slice(0, 20)) expect(c.generate(s)).toEqual(c.generate(s));
      });

      it("accepts the target and rejects the starting position", () => {
        for (const s of SEEDS) {
          const inst = c.generate(s);
          if (inst.mode === "rule") {
            const latex = graphing.targetLatex(inst).replace(/\\lvert|\\rvert/g, "|").replace(/\\cdot/g, "*");
            expect(c.check(inst, { text: latex }).correct, latex).toBe(true);
            expect(c.check(inst, { text: "x + 100" }).correct).toBe(false);
            continue;
          }
          expect(c.check(inst, { params: inst.target }).correct, JSON.stringify(inst)).toBe(true);
          const same = Object.keys(inst.target).every((k) => inst.target[k] === inst.start[k]);
          if (!same) expect(c.check(inst, { params: inst.start }).correct).toBe(false);
        }
      });

      it("only targets values the sliders can reach", () => {
        for (const s of SEEDS) {
          const inst = c.generate(s);
          if (inst.mode === "rule") continue;
          const fam = inst.mode === "tangent" ? FAMILIES.linear : FAMILIES[inst.family];
          for (const p of fam.params) expect(snap(p, inst.target[p.name]!), `${p.name} in ${c.id}`).toBe(inst.target[p.name]);
        }
      });

      it("rejects being one slider step off", () => {
        for (const s of SEEDS.slice(0, 40)) {
          const inst = c.generate(s);
          if (inst.mode === "rule") continue;
          const fam = inst.mode === "tangent" ? FAMILIES.linear : FAMILIES[inst.family];
          for (const p of fam.params) {
            const off = { ...inst.target, [p.name]: inst.target[p.name]! + p.step };
            if (off[p.name]! > p.max) continue;
            expect(c.check(inst, { params: off }).correct, `${c.id} ${p.name}+${p.step} seed ${s}`).toBe(false);
          }
        }
      });
    });
  }

  it("accepts equivalent typed forms and asks again on unreadable input", () => {
    const rule = graphingLab.challenges.find((c) => c.id === "rule-from-graph")!;
    const inst = { ...rule.generate(1), family: "quadratic" as const, target: { a: 2, h: 1, k: -3 } };
    expect(rule.check(inst, { text: "y = 2x^2 - 4x - 1" }).correct).toBe(true);
    expect(rule.check(inst, { text: "2(x-1)^2 - 3" }).correct).toBe(true);
    expect(rule.check(inst, { text: "2(x+1)^2 - 3" }).correct).toBe(false);
    expect(rule.check(inst, { text: "x y +" }).unreadable).toBe(true);
  });

  it("explains a tangent that crosses instead of touching", () => {
    const tan = graphingLab.challenges.find((c) => c.id === "tangent-line")!;
    const inst = tan.generate(3);
    const fx = inst.points[0]![1];
    const wrongSlope = inst.target.m! + 1;
    const fb = tan.check(inst, { params: { m: wrongSlope, b: fx - wrongSlope * inst.at! } });
    expect(fb.correct).toBe(false);
    expect(fb.message).toMatch(/crosses/);
  });

  it("writes tidy equations", () => {
    expect(FAMILIES.linear.latex({ m: 1, b: -3 })).toBe("y = x - 3");
    expect(FAMILIES.linear.latex({ m: -0.5, b: 0 })).toBe("y = -0.5x");
    expect(FAMILIES.quadratic.latex({ a: -1, h: -2, k: 4 })).toBe("y = -(x + 2)^2 + 4");
    expect(FAMILIES.sine.latex({ A: 2, B: 1, C: 0, D: -1 })).toBe("y = 2\\sin(x) - 1");
  });
});
