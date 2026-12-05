/**
 * Test-out mastery checks: a short, mixed exam over a course unit (or a whole
 * course) that lets someone who already knows the material demonstrate it.
 *
 * - Fresh items from every puzzle-playable skill in scope, interleaved.
 * - No hints and no feedback until the end; untimed.
 * - Pass at MASTERY_PASS. A pass only certifies "Mastered" when the check
 *   covered enough of its blueprint (see coverage.ts); otherwise it is a
 *   partial check. A pass lifts a skill to the course bar only when it was
 *   answered correctly at least BOOST_MIN_CORRECT times with no misses.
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
/** A course final asks this many items per puzzle skill, up to FINAL_MAX_ITEMS. */
export const FINAL_ITEMS_PER_SKILL = 2;
export const FINAL_MAX_ITEMS = 32;
/** Every check asks at least this many items, repeating skills if needed. */
export const MIN_ITEMS = 4;

export interface MasteryRecord {
  /** Time of the last attempt, pass or fail. */
  lastAt: number;
  /** Set once passed; a pass is permanent. */
  passedAt?: number;
  /** Best score so far, 0..1. */
  best: number;
  /**
   * Skills tested in passing attempts (union). Mastery is judged against the
   * course as it is now, so a pass from before a course grew stops counting
   * once it no longer covers enough of it.
   */
  covered?: string[];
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

/**
 * Record an attempt, keeping a pass and the best score. `tested` is the
 * skills the attempt's items tested; a passing attempt adds them to `covered`.
 */
export function recordMastery(rec: MasteryRecord | undefined, correct: number, total: number, now: number, tested: Iterable<string> = []): MasteryRecord {
  const score = total ? correct / total : 0;
  const passed = masteryPassed(correct, total);
  const covered = passed ? [...new Set([...(rec?.covered ?? []), ...tested])] : rec?.covered;
  return {
    lastAt: now,
    best: Math.max(rec?.best ?? 0, score),
    ...(rec?.passedAt ? { passedAt: rec.passedAt } : passed ? { passedAt: now } : {}),
    ...(covered?.length ? { covered } : {}),
  };
}

/** Merge two records of the same check (e.g. on import): earliest pass, best score, union of coverage. */
export function mergeMastery(a: MasteryRecord | undefined, b: MasteryRecord | undefined): MasteryRecord | undefined {
  if (!a || !b) return a ?? b;
  const passedAt = a.passedAt && b.passedAt ? Math.min(a.passedAt, b.passedAt) : (a.passedAt ?? b.passedAt);
  const covered = [...new Set([...(a.covered ?? []), ...(b.covered ?? [])])];
  return { lastAt: Math.max(a.lastAt, b.lastAt), best: Math.max(a.best, b.best), ...(passedAt ? { passedAt } : {}), ...(covered.length ? { covered } : {}) };
}

/** One item's result in a check, by its primary skill. */
export interface ItemResult {
  skill: string;
  correct: boolean;
}

/** A skill needs this many correct answers, and no misses, in a passed check to be lifted. */
export const BOOST_MIN_CORRECT = 2;

/**
 * After a pass, a skill is lifted to at least the bar only when the check
 * asked it at least BOOST_MIN_CORRECT times and every answer was right. One
 * correct answer is weak evidence (a 4-option guess succeeds 25% of the
 * time), and a skill with any miss keeps its earned rating, so a pass doesn't
 * paper over a real gap.
 */
export function masteryBoost(skills: Record<string, SkillState>, results: Iterable<ItemResult>, bar: number): Record<string, SkillState> {
  const tally = new Map<string, { right: number; wrong: number }>();
  for (const r of results) {
    const t = tally.get(r.skill) ?? { right: 0, wrong: 0 };
    r.correct ? t.right++ : t.wrong++;
    tally.set(r.skill, t);
  }
  const out: Record<string, SkillState> = {};
  for (const [id, t] of tally) {
    if (t.wrong || t.right < BOOST_MIN_CORRECT) continue;
    const st = skills[id];
    if (st && st.rating >= bar) continue;
    out[id] = { attempted: st?.attempted ?? 0, solved: st?.solved ?? 0, rating: bar };
  }
  return out;
}

/** An attempt as far as rebuilding checks goes: which check, when, which skill, right or wrong. */
export interface ExamAttempt {
  exam?: string;
  at: number;
  correct: boolean;
  /** Primary skill of the item, or undefined when the item is no longer in the bank. */
  skill?: string;
}

/** One sitting of a check: all its items are recorded with the same time. */
export interface Sitting {
  exam: string;
  at: number;
  results: ItemResult[];
  correct: number;
  total: number;
}

/** Group exam-tagged attempts into sittings, oldest first. */
export function sittings(attempts: Iterable<ExamAttempt>): Sitting[] {
  const by = new Map<string, Sitting>();
  for (const a of attempts) {
    if (!a.exam) continue;
    const k = `${a.exam}|${a.at}`;
    const s = by.get(k) ?? { exam: a.exam, at: a.at, results: [], correct: 0, total: 0 };
    s.total++;
    if (a.correct) s.correct++;
    if (a.skill) s.results.push({ skill: a.skill, correct: a.correct });
    by.set(k, s);
  }
  return [...by.values()].sort((x, y) => x.at - y.at);
}

/**
 * Rebuild check records from an attempt log, so passes travel with exported
 * progress and every "Mastered" can be traced to the attempts behind it.
 */
export function masteryFromAttempts(attempts: Iterable<ExamAttempt>): Record<string, MasteryRecord> {
  const out: Record<string, MasteryRecord> = {};
  for (const s of sittings(attempts))
    out[s.exam] = recordMastery(out[s.exam], s.correct, s.total, s.at, s.results.map((r) => r.skill));
  return out;
}

/** Lab challenges per check: one alongside puzzles, more when a unit is labs-only, a few in a final. */
export const UNIT_LAB_ITEMS = 1;
export const LAB_ONLY_UNIT_ITEMS = 3;
export const FINAL_LAB_ITEMS = 3;
/** A final asks one lab challenge per lab-only skill, up to this many. */
export const FINAL_MAX_LAB_ITEMS = 8;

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
