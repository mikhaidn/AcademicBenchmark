/**
 * Test-out mastery checks: a short, mixed exam over a course unit (or a whole
 * course) that lets someone who already knows the material demonstrate it.
 *
 * - Fresh items from every puzzle-playable skill in scope, interleaved.
 * - No hints and no feedback until the end; untimed.
 * - Pass at MASTERY_PASS. A pass marks the scope mastered and lifts each skill
 *   answered correctly to at least the course bar.
 * - A failed attempt can be retaken after MASTERY_COOLDOWN, so it can't be
 *   brute-forced by re-rolling items.
 */
import { templateSkills, type Template } from "@academic-benchmark/content/browser";
import type { SkillState } from "./rating.ts";

export const MASTERY_PASS = 0.8;
export const MASTERY_COOLDOWN = 24 * 60 * 60 * 1000;
/** Items per skill in a unit check, and the most items in one check. */
export const UNIT_ITEMS_PER_SKILL = 2;
export const UNIT_MAX_ITEMS = 12;
/** A course final asks one item per skill, up to this many. */
export const FINAL_MAX_ITEMS = 24;
/** Every check asks at least this many items, repeating skills if needed. */
export const MIN_ITEMS = 4;

export interface MasteryRecord {
  /** Time of the last attempt, pass or fail. */
  lastAt: number;
  /** Set once passed; a pass is permanent. */
  passedAt?: number;
  /** Best score so far, 0..1. */
  best: number;
}

/**
 * Which skill each item tests, interleaved round-robin so no two items in a
 * row share a skill (when there's more than one). Skills beyond `max` are
 * dropped from a final in a stable spread across the list.
 */
export function masteryPlan(skills: string[], perSkill: number, max: number): string[] {
  if (!skills.length) return [];
  let pool = skills;
  if (pool.length > max) {
    const step = pool.length / max;
    pool = Array.from({ length: max }, (_, i) => skills[Math.floor(i * step)]!);
  }
  const rounds = Math.max(perSkill, Math.ceil(MIN_ITEMS / pool.length));
  const plan: string[] = [];
  for (let r = 0; r < rounds; r++) plan.push(...pool);
  return plan.slice(0, Math.max(MIN_ITEMS, Math.min(max, pool.length * perSkill)));
}

/**
 * A template for each planned skill: one whose primary skill matches,
 * preferring ratings near the bar and not repeating a template while another
 * is available. `random` is injectable for tests.
 */
export function masteryItems(plan: string[], templates: Template[], bar: number, random: () => number = Math.random): Template[] {
  const bySkill = new Map<string, Template[]>();
  for (const t of templates) {
    const id = templateSkills(t)[0]!.id;
    bySkill.set(id, [...(bySkill.get(id) ?? []), t]);
  }
  const used = new Set<string>();
  const out: Template[] = [];
  for (const skill of plan) {
    const all = bySkill.get(skill) ?? [];
    if (!all.length) continue;
    const fresh = all.filter((t) => !used.has(t.id));
    const pool = (fresh.length ? fresh : all).slice().sort((a, b) => Math.abs(a.rating - bar) - Math.abs(b.rating - bar));
    // Choose among the closest few, so retakes see different items.
    const t = pool[Math.floor(random() * Math.min(3, pool.length))]!;
    used.add(t.id);
    out.push(t);
  }
  return out;
}

export const masteryPassed = (correct: number, total: number) => total > 0 && correct / total >= MASTERY_PASS - 1e-9;

/** When a retake opens: never blocked after a pass, else after the cooldown. */
export function retakeAt(rec: MasteryRecord | undefined): number {
  if (!rec || rec.passedAt) return 0;
  return rec.lastAt + MASTERY_COOLDOWN;
}

/** Record an attempt, keeping a pass and the best score. */
export function recordMastery(rec: MasteryRecord | undefined, correct: number, total: number, now: number): MasteryRecord {
  const score = total ? correct / total : 0;
  const passed = masteryPassed(correct, total);
  return {
    lastAt: now,
    best: Math.max(rec?.best ?? 0, score),
    ...(rec?.passedAt ? { passedAt: rec.passedAt } : passed ? { passedAt: now } : {}),
  };
}

/**
 * After a pass, every skill answered correctly at least once is lifted to at
 * least the bar. Skills that were missed every time keep their earned rating,
 * so a pass doesn't paper over a real gap.
 */
export function masteryBoost(skills: Record<string, SkillState>, solvedSkills: Iterable<string>, bar: number): Record<string, SkillState> {
  const out: Record<string, SkillState> = {};
  for (const id of new Set(solvedSkills)) {
    const st = skills[id];
    if (st && st.rating >= bar) continue;
    out[id] = { attempted: st?.attempted ?? 0, solved: st?.solved ?? 0, rating: bar };
  }
  return out;
}

/** Lab challenges per check: one alongside puzzles, more when a unit is labs-only, a few in a final. */
export const UNIT_LAB_ITEMS = 1;
export const LAB_ONLY_UNIT_ITEMS = 3;
export const FINAL_LAB_ITEMS = 3;

/** A lab challenge a check could ask, identified by its attempt key. */
export interface LabOption {
  id: string;
  /** Primary skill. */
  skill: string;
  rating: number;
}

/**
 * Distinct lab challenges for a check: cover as many different skills as
 * possible, skills in `prefer` (ones no puzzle can test) first, then ratings
 * near the bar, choosing among the closest few so retakes vary.
 */
export function labPicks(options: LabOption[], prefer: Set<string>, bar: number, count: number, random: () => number = Math.random): LabOption[] {
  const out: LabOption[] = [];
  const covered = new Set<string>();
  while (out.length < count) {
    const left = options.filter((o) => !out.includes(o));
    if (!left.length) break;
    const uncovered = left.filter((o) => !covered.has(o.skill));
    const pool = (uncovered.length ? uncovered : left)
      .slice()
      .sort((a, b) => Number(prefer.has(b.skill)) - Number(prefer.has(a.skill)) || Math.abs(a.rating - bar) - Math.abs(b.rating - bar));
    const tier = pool.filter((o) => prefer.has(o.skill) === prefer.has(pool[0]!.skill)).slice(0, 3);
    const pick = tier[Math.floor(random() * tier.length)]!;
    out.push(pick);
    covered.add(pick.skill);
  }
  return out;
}
