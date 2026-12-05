import { loadContent } from "@academic-benchmark/content";
import { describe, expect, it } from "vitest";
import { placementDone, placementFrontier, placementOrder, placementSeeds, placementSkill, placementStep, PLACED_RATING, PLACEMENT_MAX_STEPS, startPlacement, unlockedSkills } from "../src/index.ts";

const pack = loadContent();
const playable = new Set(pack.templates.flatMap((t) => t.template.skills.map((s) => (typeof s === "string" ? s : s.id))));
const order = placementOrder(pack.groups, "math", (id) => playable.has(id));

/** Simulate a student who knows exactly the first `k` skills. */
function run(k: number) {
  let s = startPlacement(order);
  while (!placementDone(s)) {
    const i = order.indexOf(placementSkill(s));
    s = placementStep(s, i < k);
  }
  return s;
}

describe("quick placement", () => {
  it("orders a subject's playable skills by curriculum", () => {
    expect(order[0]).toMatch(/^pre\./);
    expect(order.indexOf("alg.quadratics")).toBeLessThan(order.indexOf("calc1.chain-rule"));
    expect(order.every((id) => playable.has(id))).toBe(true);
  });

  it("finds the frontier of a consistent student within the step limit", () => {
    expect(Math.ceil(Math.log2(order.length + 1))).toBeLessThanOrEqual(PLACEMENT_MAX_STEPS);
    for (const k of [0, 1, 5, 12, order.length - 1, order.length]) {
      const s = run(k);
      expect(placementFrontier(s), `k=${k}`).toBe(k);
      expect(s.steps).toBeLessThanOrEqual(PLACEMENT_MAX_STEPS);
    }
  });

  it("seeds only unpractised skills before the frontier, and they unlock what follows", () => {
    const s = run(10);
    const practised = { [order[2]!]: { rating: 1250, attempted: 4, solved: 2 } };
    const seeds = placementSeeds(s, practised);
    expect(Object.keys(seeds)).toHaveLength(9);
    expect(seeds[order[2]!]).toBeUndefined();
    expect(seeds[order[0]!]).toEqual({ rating: PLACED_RATING, attempted: 0, solved: 0, placed: true });
    expect(seeds[order[10]!]).toBeUndefined();
    const unlocked = unlockedSkills(pack.groups, { ...practised, ...seeds }, "math");
    for (const id of order.slice(0, 10)) expect(unlocked.has(id)).toBe(true);
  });
});
