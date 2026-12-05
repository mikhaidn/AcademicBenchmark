/**
 * Test-out blueprints and what a pass is allowed to claim.
 *
 * A check only certifies "Mastered" when the skills it actually tested cover
 * enough of the course or unit (see coverage in the engine). Coverage is
 * judged against the course as it is now, using the skills recorded with the
 * pass, so a course that grows can't keep an old, narrower pass.
 */
import { courseSkills, templateSkills, type Course } from "@academic-benchmark/content/browser";
import {
  coverage,
  FINAL_ITEMS_PER_SKILL,
  FINAL_LAB_ITEMS,
  FINAL_MAX_ITEMS,
  FINAL_MAX_LAB_ITEMS,
  LAB_ONLY_UNIT_ITEMS,
  masteryFromAttempts,
  masteryPlan,
  UNIT_ITEMS_PER_SKILL,
  UNIT_LAB_ITEMS,
  UNIT_MAX_ITEMS,
  type BlueprintUnit,
  type Coverage,
  type MasteryRecord,
} from "@academic-benchmark/engine";
import { challengeKey, challengeTags, LABS } from "@academic-benchmark/labs";
import { content } from "./content.ts";
import { benchFor } from "./labs/workbench.ts";
import type { AttemptRecord, Progress } from "./store.ts";
import type { LabChoice, LabSpec } from "./TestOut.tsx";

type Unit = Course["units"][number];

const labById = new Map(LABS.map((l) => [l.id, l]));
/** Skills some puzzle template tests as its primary skill. */
export const playable = new Set(content.templates.flatMap((t) => templateSkills(t).map((s) => s.id)));
/** Skills a test-out-able lab challenge tests as its primary skill. */
const labTestable = new Set(LABS.filter((l) => benchFor(l)).flatMap((l) => l.challenges.map((ch) => challengeTags(ch)[0]!.id)));
/** A skill can be assessed when a check could ask about it. */
export const assessable = (id: string) => playable.has(id) || labTestable.has(id);

/** Primary skill of an attempt's item: a puzzle template or a lab challenge (by attempt key). */
const skillOfItem = new Map<string, string>([
  ...content.templates.map((t) => [t.id, templateSkills(t)[0]!.id] as const),
  ...LABS.flatMap((l) => l.challenges.map((ch) => [challengeKey(l, ch), challengeTags(ch)[0]!.id] as const)),
]);
export const primarySkill = (itemId: string) => skillOfItem.get(itemId);

const blueprint = (c: Course): BlueprintUnit[] => c.units.map((u) => ({ skills: u.skills, planned: u.planned }));

/** How much of a course has anything to practice or assess: the "x% built" figure. */
export const courseBuilt = (c: Course): Coverage => coverage(blueprint(c), courseSkills(c).filter(assessable));

export const unitKey = (c: Course, i: number) => `${c.id}/u${i}`;
export const finalKey = (c: Course) => `${c.id}/final`;

/** Puzzle-playable skills, in order, that a check can ask about. */
const testable = (ids: string[]) => [...new Set(ids.filter((id) => playable.has(id)))];
/** Lab challenges from these labs whose primary skill is one of these skills. */
const labChoices = (labIds: string[], skills: string[]): LabChoice[] =>
  [...new Set(labIds)].flatMap((id) => {
    const lab = labById.get(id);
    if (!lab || !benchFor(lab)) return [];
    return lab.challenges.filter((ch) => skills.includes(challengeTags(ch)[0]!.id)).map((challenge) => ({ lab, challenge }));
  });

/** A check's makeup and what it would cover if every item is asked. */
export interface CheckSpec {
  key: string;
  title: string;
  plan: string[];
  labs: LabSpec;
  /** Items in the check. */
  count: number;
  /** Coverage of the blueprint by the skills this check asks about. */
  offered: Coverage;
}

/**
 * Lab-only skills a lab part will reach: labPicks covers `prefer` skills
 * first, one each, so the first `count` distinct ones are certain.
 */
function labCovered(labs: LabSpec): string[] {
  const reachable = [...new Set(labs.choices.map((c) => challengeTags(c.challenge)[0]!.id))].filter((id) => labs.prefer.includes(id));
  return reachable.slice(0, labs.count);
}

function spec(key: string, title: string, units: BlueprintUnit[], plan: string[], labs: LabSpec): CheckSpec {
  return { key, title, plan, labs, count: plan.length + labs.count, offered: coverage(units, [...plan, ...labCovered(labs)]) };
}

export function unitCheck(c: Course, i: number): CheckSpec {
  const u = c.units[i]!;
  const puzzles = testable(u.skills);
  const choices = labChoices(u.labs, u.skills);
  const prefer = u.skills.filter((id) => !playable.has(id));
  const labs: LabSpec = { choices, count: Math.min(choices.length, puzzles.length ? Math.max(UNIT_LAB_ITEMS, prefer.length) : LAB_ONLY_UNIT_ITEMS), prefer };
  const plan = puzzles.length ? masteryPlan(puzzles, UNIT_ITEMS_PER_SKILL, UNIT_MAX_ITEMS) : [];
  return spec(unitKey(c, i), u.name, [{ skills: u.skills, planned: u.planned }], plan, labs);
}

/** A course final: two items per puzzle skill, and a lab challenge for each lab-only skill. */
export function finalCheck(c: Course): CheckSpec {
  const skills = courseSkills(c);
  const puzzles = testable(skills);
  const choices = labChoices(
    c.units.flatMap((u) => u.labs),
    skills,
  );
  const prefer = skills.filter((id) => !playable.has(id));
  const labOnly = new Set(choices.map((ch) => challengeTags(ch.challenge)[0]!.id).filter((id) => prefer.includes(id))).size;
  const labs: LabSpec = { choices, count: Math.min(choices.length, Math.min(FINAL_MAX_LAB_ITEMS, Math.max(FINAL_LAB_ITEMS, labOnly))), prefer };
  const plan = puzzles.length ? masteryPlan(puzzles, FINAL_ITEMS_PER_SKILL, FINAL_MAX_ITEMS) : [];
  return spec(finalKey(c), c.name, blueprint(c), plan, labs);
}

/** A unit has a check if it has puzzles or lab challenges to ask. */
export const unitCheckable = (c: Course, i: number) => unitCheck(c, i).count > 0;

/**
 * Skills a passed check tested. Records from before coverage was stored are
 * rebuilt from the exam-tagged attempt log.
 */
function coveredBy(rec: MasteryRecord, key: string, attempts: AttemptRecord[]): string[] {
  if (rec.covered) return rec.covered;
  const mine = attempts.filter((a) => a.exam === key).map((a) => ({ ...a, skill: primarySkill(a.templateId) }));
  return masteryFromAttempts(mine)[key]?.covered ?? [];
}

export const passed = (progress: Progress, key: string) => !!progress.mastery?.[key]?.passedAt;

/** Whether a passed check's recorded coverage certifies these units now. */
function certified(progress: Progress, key: string, units: BlueprintUnit[]): boolean {
  const rec = progress.mastery?.[key];
  if (!rec?.passedAt) return false;
  return coverage(units, coveredBy(rec, key, progress.attempts)).certifies;
}

const finalCertified = (c: Course, p: Progress) => certified(p, finalKey(c), blueprint(c));

/** A unit is mastered by a certifying pass of its own check, or of the course final. */
export function unitMastered(c: Course, i: number, progress: Progress): boolean {
  const u = c.units[i]!;
  return certified(progress, unitKey(c, i), [{ skills: u.skills, planned: u.planned }]) || finalCertified(c, progress);
}

/** A unit check or final was passed, certifying or not (enough to skip Section 0 for it). */
export const unitPassed = (c: Course, i: number, progress: Progress) => passed(progress, unitKey(c, i)) || passed(progress, finalKey(c));

/**
 * A course is mastered by a certifying final, or by certifying passes of every
 * unit when those units together cover enough of the course.
 */
export function courseMastered(c: Course, progress: Progress): boolean {
  if (finalCertified(c, progress)) return true;
  const units = c.units.map((_, i) => i);
  if (!units.every((i) => unitMastered(c, i, progress))) return false;
  return coverage(blueprint(c), courseSkills(c).filter(assessable)).certifies;
}
