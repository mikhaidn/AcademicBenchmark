import { loadContent } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { challengeKey, challengeTags, graphing, LABS, map, motion, motionGraphs, stats, waves } from "../src/index.ts";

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

describe("motion graphs lab", () => {
  const { motionGraphsLab, corners, positionAt, velocityAt, story, initialMGResponse } = motionGraphs;
  const walk = { start: 2, legs: [{ dt: 3, v: 2 }, { dt: 2, v: 0 }, { dt: 4, v: -1 }] };

  it("computes corners, position, velocity and the story", () => {
    expect(corners(walk)).toEqual([[0, 2], [3, 8], [5, 8], [9, 4]]);
    expect(positionAt(walk)(4)).toBe(8);
    expect(positionAt(walk)(7)).toBe(6);
    expect(velocityAt(walk)(1)).toBe(2);
    expect(story(walk)).toBe("Starts 2 m from the sensor, walks away from the sensor at 2 m/s for 3 s, stands still for 2 s, then walks back toward the sensor at 1 m/s for 4 s.");
  });

  for (const c of motionGraphsLab.challenges)
    it(`${c.id}: deterministic, in range, accepts the answer and rejects the start`, () => {
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(c.generate(s)).toEqual(inst);
        expect(c.hints(inst).length).toBeGreaterThan(0);
        for (const [t, x] of corners(inst.walk)) {
          expect(t).toBeLessThanOrEqual(10);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(10);
        }
        const start = initialMGResponse(inst);
        if (inst.mode === "build") {
          expect(c.check(inst, { points: corners(inst.walk).slice(1) }).correct).toBe(true);
          const same = JSON.stringify((start as { points: unknown }).points) === JSON.stringify(corners(inst.walk).slice(1));
          if (!same) expect(c.check(inst, start).correct).toBe(false);
        } else if (inst.mode === "story") {
          expect(new Set(inst.choices).size).toBe(4);
          expect(c.check(inst, { choice: inst.answer }).correct).toBe(true);
          expect(c.check(inst, { choice: (inst.answer + 1) % 4 }).correct).toBe(false);
          expect(c.check(inst, {}).unreadable).toBe(true);
        } else {
          const want = inst.mode === "speed" ? Math.abs(inst.walk.legs[inst.leg]!.v) : corners(inst.walk).at(-1)![1] - inst.walk.start;
          expect(c.check(inst, { value: String(want) }).correct).toBe(true);
          expect(c.check(inst, { value: String(want + 1) }).correct).toBe(false);
          expect(c.check(inst, start).unreadable).toBe(true);
        }
      }
    });
});

describe("trig waves lab", () => {
  const { wavesLab, keyPoints, value, initialWaveResponse, Y_STEP } = waves;
  it("key points of sin and cos", () => {
    expect(keyPoints("sin", 2, 1)).toEqual([[0, 0], [90, 2], [180, 0], [270, -2], [360, 0]]);
    expect(keyPoints("cos", 1, 2)).toEqual([[0, 1], [45, 0], [90, -1], [135, 0], [180, 1]]);
  });
  for (const c of wavesLab.challenges)
    it(`${c.id}: the snapped answer passes, the start fails`, () => {
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(c.generate(s)).toEqual(inst);
        const snap = (y: number) => Math.round(y / Y_STEP) * Y_STEP;
        if (inst.mode === "unwrap") {
          expect(c.check(inst, { points: [[inst.angle, snap(value(inst.fn, inst.angle))]] }).correct, `${c.id} ${inst.angle}`).toBe(true);
          expect(c.check(inst, { points: [[inst.angle + 15, snap(value(inst.fn, inst.angle))]] }).correct).toBe(false);
        } else {
          const pts = inst.keys.map(([x, y]) => [x, snap(y)] as [number, number]);
          expect(c.check(inst, { points: [...pts].reverse() }).correct).toBe(true);
          expect(c.check(inst, { points: pts.map(([x, y]) => [x, -y + (y === 0 ? 0.5 : 0)] as [number, number]) }).correct).toBe(false);
        }
        expect(c.check(inst, initialWaveResponse(inst)).correct).toBe(false);
      }
    });
});

describe("map lab", () => {
  const { mapLab, CITIES, lonGap, initialMapResponse, LAND_PATH } = map;
  it("has sane city data and a land outline", () => {
    for (const c of CITIES) {
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180);
    }
    expect(LAND_PATH.length).toBeGreaterThan(10_000);
    expect(lonGap(170, -170)).toBe(20);
  });
  for (const c of mapLab.challenges)
    it(`${c.id}: grades plots, readings and comparisons`, () => {
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(c.generate(s)).toEqual(inst);
        expect(c.check(inst, initialMapResponse(inst)).unreadable).toBe(true);
        if (inst.mode === "plot") {
          expect(c.check(inst, { point: [inst.lon + 2, inst.lat - 2] }).correct).toBe(true);
          expect(c.check(inst, { point: [inst.lon, inst.lat + 6] }).correct).toBe(false);
        } else if (inst.mode === "read") {
          const r = { lat: String(Math.abs(inst.lat)), ns: inst.lat < 0 ? "S" : "N", lon: String(Math.abs(inst.lon)), ew: inst.lon < 0 ? "W" : "E" } as const;
          expect(c.check(inst, r).correct).toBe(true);
          if (Math.abs(inst.lat) > 3) expect(c.check(inst, { ...r, ns: r.ns === "N" ? "S" : "N" }).correct).toBe(false);
        } else {
          expect(c.check(inst, { choice: inst.answer }).correct).toBe(true);
          expect(c.check(inst, { choice: inst.answer === 0 ? 1 : 0 }).correct).toBe(false);
        }
      }
    });
});

describe("statistics lab", () => {
  const { statsLab, fiveNumber, binCounts, leastSquares, correlation, fitGap, FIT_TOL, initialStatsResponse, labelFor } = stats;
  it("computes summaries", () => {
    expect(fiveNumber([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toEqual([1, 3, 6, 9, 11]);
    expect(fiveNumber([1, 2, 3, 4])).toEqual([1, 1.5, 2.5, 3.5, 4]);
    expect(binCounts([40, 49, 50, 99], 40, 10, 6)).toEqual([2, 1, 0, 0, 0, 1]);
    const ls = leastSquares([[0, 1], [1, 3], [2, 5]]);
    expect(ls.m).toBeCloseTo(2);
    expect(ls.b).toBeCloseTo(1);
    expect(correlation([[0, 0], [1, 1], [2, 2]])).toBeCloseTo(1);
    expect(labelFor(-0.9)).toBe("Strong negative");
  });
  for (const c of statsLab.challenges)
    it(`${c.id}: deterministic; answer passes, start fails`, () => {
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(c.generate(s)).toEqual(inst);
        const start = initialStatsResponse(inst);
        if (inst.mode === "histogram") {
          const want = binCounts(inst.data, inst.lo, inst.width, inst.bins);
          expect(want.reduce((a, b) => a + b, 0)).toBe(inst.data.length);
          expect(c.check(inst, { heights: want }).correct).toBe(true);
          expect(c.check(inst, start).correct).toBe(false);
        } else if (inst.mode === "boxplot") {
          const want = fiveNumber(inst.data);
          for (const v of want) expect(Number.isInteger(v)).toBe(true);
          expect(c.check(inst, { summary: [...want].reverse() }).correct).toBe(true);
          if (JSON.stringify((start as { summary: number[] }).summary) !== JSON.stringify(want)) expect(c.check(inst, start).correct).toBe(false);
        } else if (inst.mode === "correlation") {
          expect(c.check(inst, { choice: inst.answer }).correct).toBe(true);
          expect(c.check(inst, start).unreadable).toBe(true);
        } else {
          const ls = leastSquares(inst.points);
          const line: [[number, number], [number, number]] = [[1, ls.m + ls.b], [9, 9 * ls.m + ls.b]];
          expect(fitGap(inst.points, line)).toBeLessThan(1e-9);
          expect(c.check(inst, { line }).correct).toBe(true);
          expect(c.check(inst, { line: [[1, line[0][1] + 2], [9, line[1][1] - 2]] }).correct).toBe(false);
          expect(c.check(inst, start).correct).toBe(false);
          expect(FIT_TOL).toBeGreaterThan(0);
        }
      }
    });
});

describe("courses", () => {
  it("only point at labs that exist", () => {
    const ids = new Set(LABS.map((l) => l.id));
    const unknown = loadContent().courses.flatMap((c) => c.units.flatMap((u) => u.labs.filter((l) => !ids.has(l)).map((l) => `${c.id}: ${l}`)));
    expect(unknown).toEqual([]);
  });
});
