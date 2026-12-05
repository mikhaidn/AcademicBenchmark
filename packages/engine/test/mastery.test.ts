import { courseSkills, loadContent, templateSkills } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { labPicks, MASTERY_COOLDOWN, masteryBoost, masteryItems, masteryPassed, masteryPlan, MIN_ITEMS, recordMastery, retakeAt, templatesOf } from "../src/index.ts";

const pack = loadContent();
const templates = templatesOf(pack);

describe("mastery checks", () => {
  it("interleaves skills and respects the minimum and maximum", () => {
    expect(masteryPlan(["a", "b", "c"], 2, 12)).toEqual(["a", "b", "c", "a", "b", "c"]);
    expect(masteryPlan(["a"], 2, 12)).toHaveLength(MIN_ITEMS);
    expect(masteryPlan(["a", "b", "c", "d", "e", "f", "g", "h"], 2, 12)).toHaveLength(12);
    const final = masteryPlan(Array.from({ length: 40 }, (_, i) => `s${i}`), 1, 24);
    expect(final).toHaveLength(24);
    expect(new Set(final).size).toBe(24);
  });

  it("draws an item for each planned skill from that skill's templates", () => {
    const course = pack.courses!.find((c) => courseSkills(c).some((id) => templates.some((t) => templateSkills(t)[0]!.id === id)))!;
    const skills = course.units[0]!.skills.filter((id) => templates.some((t) => templateSkills(t)[0]!.id === id));
    const plan = masteryPlan(skills, 2, 12);
    const items = masteryItems(plan, templates, course.threshold, () => 0);
    expect(items.map((t) => templateSkills(t)[0]!.id)).toEqual(plan);
  });

  it("passes at 80%", () => {
    expect(masteryPassed(8, 10)).toBe(true);
    expect(masteryPassed(4, 5)).toBe(true);
    expect(masteryPassed(7, 10)).toBe(false);
    expect(masteryPassed(0, 0)).toBe(false);
  });

  it("enforces a cooldown after a fail, none after a pass, and keeps a pass", () => {
    const fail = recordMastery(undefined, 3, 6, 1000);
    expect(fail.passedAt).toBeUndefined();
    expect(retakeAt(fail)).toBe(1000 + MASTERY_COOLDOWN);
    const pass = recordMastery(fail, 6, 6, 5000);
    expect(pass.passedAt).toBe(5000);
    expect(retakeAt(pass)).toBe(0);
    const after = recordMastery(pass, 1, 6, 9000);
    expect(after.passedAt).toBe(5000);
    expect(after.best).toBe(1);
  });

  it("lifts solved skills to the bar but leaves missed and already-strong skills alone", () => {
    const skills = { a: { rating: 1100, attempted: 3, solved: 1 }, b: { rating: 1500, attempted: 9, solved: 8 }, c: { rating: 1000, attempted: 2, solved: 0 } };
    const boost = masteryBoost(skills, ["a", "b", "d"], 1300);
    expect(boost).toEqual({ a: { rating: 1300, attempted: 3, solved: 1 }, d: { rating: 1300, attempted: 0, solved: 0 } });
  });

  it("picks distinct lab challenges, covering lab-only skills first", () => {
    const opts = [
      { id: "l1", skill: "a", rating: 1300 },
      { id: "l2", skill: "a", rating: 1310 },
      { id: "l3", skill: "b", rating: 1900 },
      { id: "l4", skill: "c", rating: 1300 },
    ];
    expect(labPicks(opts, new Set(["b"]), 1300, 1, () => 0).map((o) => o.id)).toEqual(["l3"]);
    const three = labPicks(opts, new Set(), 1300, 3, () => 0);
    expect(new Set(three.map((o) => o.skill)).size).toBe(3);
    expect(labPicks(opts, new Set(), 1300, 9)).toHaveLength(4);
    expect(labPicks([], new Set(), 1300, 2)).toEqual([]);
  });
});
