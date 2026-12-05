import type { SkillGroup } from "@academic-benchmark/content/browser";
import type { SkillState } from "./rating.ts";

/**
 * Quick placement: a short binary search along a subject's skills in
 * curriculum order, so someone coming back to brush up starts near their
 * frontier instead of at the beginning.
 *
 * Each step serves one puzzle from the middle skill of the remaining range.
 * A clean solve moves the search later in the curriculum; a miss (or a hint)
 * moves it earlier. When the range closes, skills before the frontier that
 * haven't been practiced are seeded at PLACED_RATING and marked `placed`.
 * Placement puzzles are rated like any other attempt.
 */

export const PLACED_RATING = 1400;
export const PLACEMENT_MAX_STEPS = 8;

const BAND_RANK: Record<string, number> = { "k-2": 0, "3-5": 1, "6-8": 2, hs: 3, college: 4 };

/** Skills of a subject in curriculum order (grade band, then group order, then listed order), limited to ones with puzzles. */
export function placementOrder(groups: SkillGroup[], subject: string, playable: (skillId: string) => boolean): string[] {
  return [...groups]
    .filter((g) => g.subject === subject)
    .sort((a, b) => (BAND_RANK[a.grade_band] ?? 9) - (BAND_RANK[b.grade_band] ?? 9) || a.order - b.order)
    .flatMap((g) => g.skills.map((s) => s.id))
    .filter(playable);
}

export interface PlacementState {
  order: string[];
  lo: number;
  hi: number;
  steps: number;
  /** Skills asked so far and whether each was solved cleanly. */
  log: { skill: string; passed: boolean }[];
}

export const startPlacement = (order: string[]): PlacementState => ({ order, lo: 0, hi: order.length - 1, steps: 0, log: [] });

export const placementDone = (s: PlacementState) => s.lo > s.hi || s.steps >= PLACEMENT_MAX_STEPS || s.order.length === 0;

/** The skill to test next. */
export const placementSkill = (s: PlacementState) => s.order[(s.lo + s.hi) >> 1]!;

export function placementStep(s: PlacementState, passed: boolean): PlacementState {
  const mid = (s.lo + s.hi) >> 1;
  return {
    ...s,
    lo: passed ? mid + 1 : s.lo,
    hi: passed ? s.hi : mid - 1,
    steps: s.steps + 1,
    log: [...s.log, { skill: s.order[mid]!, passed }],
  };
}

/** Index of the first skill the search thinks isn't solid yet. */
export const placementFrontier = (s: PlacementState) => Math.min(s.lo, s.order.length);

/**
 * Seed skills before the frontier that have no practice yet. Skills already
 * practiced keep their real rating; nothing at or after the frontier changes.
 */
export function placementSeeds(s: PlacementState, skills: Record<string, SkillState>): Record<string, SkillState> {
  const out: Record<string, SkillState> = {};
  for (const id of s.order.slice(0, placementFrontier(s))) {
    if (skills[id]?.attempted || skills[id]?.placed) continue;
    out[id] = { rating: PLACED_RATING, attempted: 0, solved: 0, placed: true };
  }
  return out;
}
