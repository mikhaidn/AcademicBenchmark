import { loadContent } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { challengeKey, challengeTags, graphing, LABS, motion } from "../src/index.ts";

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

describe("motion lab", () => {
  const { motionLab, range, flightTime, peak, trajectory, expectedValue, initialResponse, OPTIONS } = motion;
  const byId = (id: string) => motionLab.challenges.find((c) => c.id === id)!;

  it("matches textbook projectile results", () => {
    const l = { angle: 45, speed: 20, height: 0, mass: 1 };
    expect(range(l)).toBeCloseTo(400 / 9.8, 6);
    expect(flightTime(l)).toBeCloseTo((2 * 20 * Math.SQRT1_2) / 9.8, 6);
    expect(peak(l)).toBeCloseTo(200 / (2 * 9.8), 6);
    const cliff = { angle: 0, speed: 5, height: 20, mass: 1 };
    expect(range(cliff)).toBeCloseTo(5 * Math.sqrt(40 / 9.8), 6);
    expect(trajectory(cliff)(range(cliff))).toBeCloseTo(0, 6);
    expect(trajectory(l)(-1)).toBeNaN();
  });

  for (const c of motionLab.challenges) {
    it(`${c.id}: deterministic, has hints, rejects the starting response`, () => {
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(c.generate(s)).toEqual(inst);
        expect(c.hints(inst).length).toBeGreaterThan(0);
        const start = initialResponse(inst);
        const fb = c.check(inst, start);
        if (inst.mode === "aim") {
          const ok = Math.abs(range((start as { launch: motion.Launch }).launch) - inst.target.x) <= inst.target.halfWidth;
          expect(fb.correct).toBe(ok);
        } else if (inst.mode === "fair-test") expect(fb.correct).toBe(false);
        else expect(fb.unreadable).toBe(true);
      }
    });
  }

  it("aim challenges have an exact slider setting that hits, and one step off misses for speed", () => {
    for (const s of SEEDS) {
      const angle = byId("aim-angle");
      const ia = angle.generate(s);
      if (ia.mode !== "aim") throw new Error();
      const hits = Array.from({ length: 90 }, (_, i) => i).filter((a) => angle.check(ia, { launch: { ...ia.launch, angle: a } }).correct);
      expect(hits.length, `seed ${s}`).toBeGreaterThan(0);
      expect(hits.length).toBeLessThanOrEqual(6);

      const speed = byId("aim-speed");
      const is = speed.generate(s);
      if (is.mode !== "aim") throw new Error();
      const ok = Array.from({ length: 81 }, (_, i) => i / 2).filter((v) => speed.check(is, { launch: { ...is.launch, speed: v } }).correct);
      expect(ok.length, `seed ${s}`).toBe(1);
    }
  });

  it("predict and fit accept the answer within tolerance, with units, and reject a 15% miss", () => {
    for (const id of ["off-the-edge", "predict-flight", "spring-fit"]) {
      const c = byId(id);
      for (const s of SEEDS) {
        const inst = c.generate(s);
        const want = expectedValue(inst);
        expect(c.check(inst, { value: `${(want * 1.01).toFixed(2)} m` }).correct, `${id} ${s}`).toBe(true);
        expect(c.check(inst, { value: String(want * 1.15 + 0.6) }).correct, `${id} ${s}`).toBe(false);
        expect(c.check(inst, { value: "about ten" }).unreadable).toBe(true);
      }
    }
  });

  it("fair tests pass only when the tested variable is the single difference", () => {
    const c = byId("fair-test");
    for (const s of SEEDS) {
      const inst = c.generate(s);
      if (inst.mode !== "fair-test") throw new Error();
      const [a] = inst.start;
      const other = OPTIONS[inst.variable].find((x) => x !== a[inst.variable])!;
      expect(c.check(inst, { runs: [a, { ...a, [inst.variable]: other }] }).correct).toBe(true);
      expect(c.check(inst, { runs: [a, { ...a }] }).correct).toBe(false);
      const confound = motion.VARIABLES.find((v) => v.id !== inst.variable)!.id;
      const bad = { ...a, [inst.variable]: other, [confound]: OPTIONS[confound].find((x) => x !== a[confound])! };
      expect(c.check(inst, { runs: [a, bad] }).message).toMatch(/Not fair/);
    }
  });
});
