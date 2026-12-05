import { generate, loadContent } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { checkAnswer, expected, overall, plotFunction, puzzleConfidence, rate, rateTags, replay, selectNext, START_RATING, templatesOf } from "../src/index.ts";

const pack = loadContent();
const templates = templatesOf(pack);
const byId = (id: string) => templates.find((t) => t.id === id)!;

describe("checkAnswer", () => {
  const chain = { ...generate(byId("calc1.chain-rule-sin-poly"), 1), answerLatex: "6x\\cos(3x^{2} + 1)" };
  it.each([
    ["6x cos(3x^2+1)", true],
    ["cos(3x^2+1)*6x", true],
    ["dy/dx = 6x\\cos(3x^2+1)", true],
    ["6x cos(3x^2)", false],
    ["x cos(3x^2+1)", false],
  ])("expression %s → %s", (input, ok) => expect(checkAnswer(chain, input).correct).toBe(ok));

  it("flags unreadable input instead of marking it wrong", () => {
    expect(checkAnswer(chain, "((").unreadable).toBe(true);
  });

  it("accepts equivalent numbers and sets in any order", () => {
    const frac = { ...generate(byId("pre.add-fractions"), 1), answerLatex: "\\frac{3}{2}" };
    for (const r of ["3/2", "1.5", "\\frac{3}{2}"]) expect(checkAnswer(frac, r).correct).toBe(true);
    expect(checkAnswer(frac, "1.4").correct).toBe(false);
    const quad = { ...generate(byId("alg.factor-monic-quadratic"), 1), answerLatex: "-9, -1" };
    expect(checkAnswer(quad, "-1, -9").correct).toBe(true);
    expect(checkAnswer(quad, "x=-9, x=-1").correct).toBe(true);
    expect(checkAnswer(quad, "-9").correct).toBe(false);
  });

  it("grades choices by index", () => {
    const i = generate(byId("verbal.synonyms-core"), 3);
    expect(checkAnswer(i, i.correctIndex!).correct).toBe(true);
    expect(checkAnswer(i, (i.correctIndex! + 1) % 4).correct).toBe(false);
  });

  it("every generated answer checks as correct against itself", () => {
    for (const t of templates)
      for (let seed = 1; seed <= 10; seed++) {
        const i = generate(t, seed);
        const r = i.kind === "choice" ? i.correctIndex! : i.kind === "multi" ? i.correctIndices! : i.answerLatex;
        expect(checkAnswer(i, r).correct, `${t.id} seed ${seed}: ${i.answerLatex}`).toBe(true);
      }
  });

  it("grades select-two answers as a set, and asks again on the wrong count", () => {
    const i = generate(byId("gre.sentence-equivalence"), 5);
    const [a, b] = i.correctIndices!;
    expect(checkAnswer(i, [b!, a!]).correct).toBe(true);
    const wrong = [0, 1, 2, 3, 4, 5].find((x) => !i.correctIndices!.includes(x))!;
    expect(checkAnswer(i, [a!, wrong]).correct).toBe(false);
    expect(checkAnswer(i, [a!]).unreadable).toBe(true);
  });

  it("accepts pi, square roots and rounded decimals", () => {
    const rr = { ...generate(byId("calc1.related-rates-circle"), 1), answerLatex: "40\\pi" };
    for (const r of ["40pi", "40π", "125.66"]) expect(checkAnswer(rr, r).correct, r).toBe(true);
    const trig = { ...generate(byId("trig.solve-equation"), 1), answerLatex: "\\frac{\\pi}{6}, \\frac{5\\pi}{6}" };
    expect(checkAnswer(trig, "5pi/6, pi/6").correct).toBe(true);
    const mag = { ...generate(byId("trig.vector-magnitude"), 1), answerLatex: "\\sqrt{29}" };
    for (const r of ["sqrt(29)", "√29", "5.39"]) expect(checkAnswer(mag, r).correct, r).toBe(true);
  });

  it("puts the correct choice in every position across seeds", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) seen.add(generate(byId("verbal.analogies"), seed).correctIndex!);
    expect(seen.size).toBe(4);
  });
});

describe("rate", () => {
  const t = byId("calc1.chain-rule-sin-poly");
  it("moves student up and puzzle down on a solve, scaled by weight", () => {
    const u = rate(t, 1500, {}, { correct: true, hintsUsed: 0 });
    const main = u.skills["calc1.chain-rule"]!;
    const side = u.skills["calc1.trig-derivatives"]!;
    expect(main.before).toBe(START_RATING);
    expect(main.after).toBeGreaterThan(main.before);
    expect(side.after - side.before).toBeCloseTo((main.after - main.before) / 2);
    expect(u.puzzleAfter).toBeLessThan(1500);
  });
  it("hints shrink the gain and misses lose rating", () => {
    const clean = rate(t, 1500, {}, { correct: true, hintsUsed: 0 }).skills["calc1.chain-rule"]!.after;
    const hinted = rate(t, 1500, {}, { correct: true, hintsUsed: 1 }).skills["calc1.chain-rule"]!.after;
    const miss = rate(t, 1500, {}, { correct: false, hintsUsed: 0 }).skills["calc1.chain-rule"]!.after;
    expect(hinted).toBeLessThan(clean);
    expect(miss).toBeLessThan(START_RATING);
  });
  it("expected score is symmetric", () => expect(expected(1500, 1500)).toBe(0.5));
  it("overall ignores unstarted skills", () => {
    expect(overall({ a: { rating: 1600, attempted: 4, solved: 3 }, b: { rating: 900, attempted: 0, solved: 0 } })).toBe(1600);
  });
});

describe("selectNext", () => {
  const base = { templates, groups: pack.groups, skills: {}, puzzleRatings: {}, recent: [], random: () => 0.5 };
  it("stays within the subject and starts at unlocked skills", () => {
    const verbal = selectNext({ ...base, subject: "verbal", mode: "adaptive" })!;
    expect(verbal.id.startsWith("verbal.")).toBe(true);
    const math = selectNext({ ...base, subject: "math", mode: "adaptive" })!;
    expect(math.skills.length).toBeGreaterThan(0);
    // with nothing started, only skills without prereqs are open
    const primary = typeof math.skills[0] === "string" ? math.skills[0] : math.skills[0]!.id;
    const skill = pack.groups.flatMap((g) => g.skills).find((s) => s.id === primary)!;
    expect(skill.prereqs).toEqual([]);
  });
  it("cross-subject prereqs don't lock a subject", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(selectNext({ ...base, subject: "science", mode: "adaptive", random: Math.random })!.id.split(".")[0]!);
    expect([...seen].sort()).toEqual(["bio", "chem", "phys", "sci"]);
  });

  it("focus mode only serves the focused skill", () => {
    for (let i = 0; i < 10; i++) {
      const t = selectNext({ ...base, subject: "math", mode: "focus", focusSkill: "quant.percents", random: Math.random })!;
      expect(JSON.stringify(t.skills)).toContain("quant.percents");
    }
  });
  it("weakest mode targets the lowest started skill", () => {
    const skills = {
      "vocab.synonyms": { rating: 1500, attempted: 5, solved: 4 },
      "vocab.antonyms": { rating: 1100, attempted: 5, solved: 1 },
    };
    const t = selectNext({ ...base, subject: "verbal", mode: "weakest", skills })!;
    const primary = typeof t.skills[0] === "string" ? t.skills[0] : t.skills[0]!.id;
    expect(primary).toBe("vocab.antonyms");
  });
  it("avoids immediate repeats", () => {
    const t = selectNext({ ...base, subject: "verbal", mode: "focus", focusSkill: "vocab.synonyms", recent: ["verbal.synonyms-core"] })!;
    expect(t.id).not.toBe("verbal.synonyms-core");
  });
});

describe("provisional puzzles and replay", () => {
  const t = byId("calc1.chain-rule-sin-poly");
  it("a provisional puzzle moves the student less and itself more", () => {
    const trusted = rate(t, 1500, {}, { correct: true, hintsUsed: 0 }, 1);
    const fresh = rate(t, 1500, {}, { correct: true, hintsUsed: 0 }, 0);
    const gain = (u: typeof trusted) => u.skills["calc1.chain-rule"]!.after - START_RATING;
    expect(gain(fresh)).toBeCloseTo(gain(trusted) * 0.25);
    expect(1500 - fresh.puzzleAfter).toBeCloseTo((1500 - trusted.puzzleAfter) * 3);
  });
  it("confidence grows with attempts and calibration", () => {
    expect(puzzleConfidence({ provisional: false, attempts: 0 })).toBe(1);
    expect(puzzleConfidence({ provisional: true, attempts: 0 })).toBe(0);
    expect(puzzleConfidence({ provisional: true, attempts: 10 })).toBe(0.5);
    expect(puzzleConfidence({ provisional: true, attempts: 0, calibratedAttempts: 20 })).toBe(0.5);
    expect(puzzleConfidence({ provisional: true, attempts: 30 })).toBe(1);
  });
  it("replay recomputes ratings from the log, order-independent of input", () => {
    const map = new Map(templates.map((x) => [x.id, x]));
    const log = [
      { templateId: t.id, correct: true, skipped: false, hintsUsed: 0, at: 2 },
      { templateId: t.id, correct: false, skipped: false, hintsUsed: 0, at: 1 },
      { templateId: "gone.template", correct: true, skipped: false, hintsUsed: 0, at: 3 },
    ];
    const a = replay(log, map);
    const b = replay([...log].reverse(), map);
    expect(a.skills).toEqual(b.skills);
    expect(a.skipped).toBe(1);
    expect(a.skills["calc1.chain-rule"]!.attempted).toBe(2);
    expect(a.puzzleAttempts[t.id]).toBe(2);
  });
  it("replay leaves review replays unrated and re-rates lab activities", () => {
    const map = new Map(templates.map((x) => [x.id, x]));
    const log = [
      { templateId: t.id, correct: false, skipped: false, hintsUsed: 0, at: 1 },
      { templateId: t.id, correct: true, skipped: false, hintsUsed: 0, at: 2, review: true },
      { templateId: "lab:motion/fair-test", correct: true, skipped: false, hintsUsed: 0, at: 3 },
    ];
    const r = replay(log, map, { activity: (id) => (id.startsWith("lab:") ? { tags: [{ id: "sci.variables", weight: 1 }], rating: 1200 } : undefined) });
    expect(r.deltas[1]).toEqual({});
    expect(r.skills["calc1.chain-rule"]!.attempted).toBe(1);
    expect(r.skills["sci.variables"]!.rating).toBeGreaterThan(START_RATING);
    expect(r.skipped).toBe(0);
  });
});

describe("labs support", () => {
  it("compiles typed functions for plotting", () => {
    expect(plotFunction("y = 2|x - 1| + 3")!(4)).toBe(9);
    expect(plotFunction("sin(x)")!(0)).toBeCloseTo(0);
    expect(plotFunction("x y")).toBeUndefined();
    expect(plotFunction("")).toBeUndefined();
  });

  it("rates arbitrary skill tags like a template", () => {
    const u = rateTags([{ id: "a", weight: 1 }, { id: "b", weight: 0.5 }], 1200, {}, { correct: true, hintsUsed: 0 });
    expect(u.skills.a!.after - 1200).toBeCloseTo(2 * (u.skills.b!.after - 1200));
    expect(u.puzzleAfter).toBeLessThan(1200);
  });
});
