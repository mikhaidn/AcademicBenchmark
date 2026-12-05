import { templateSkills, type ContentBundle, type SkillGroup, type Template } from "@academic-benchmark/content/browser";
import { START_RATING, type SkillState } from "./rating.ts";

export type Mode = "adaptive" | "focus" | "weakest";

export interface SelectInput {
  templates: Template[];
  groups: SkillGroup[];
  subject: string;
  mode: Mode;
  /** Required for `focus`. */
  focusSkill?: string;
  skills: Record<string, SkillState>;
  puzzleRatings: Record<string, number>;
  /** Most recent template ids, newest first, to avoid repeats. */
  recent: string[];
  random?: () => number;
}

/** Practised, or placed by quick placement. */
const started = (s: SkillState | undefined) => !!s && (s.attempted > 0 || !!s.placed);

/**
 * Skills whose prereqs have all been started, plus any already started.
 * With `subject`, prereqs from other subjects don't gate (chemistry shouldn't
 * wait on the math tab), they only inform the skill tree.
 */
export function unlockedSkills(groups: SkillGroup[], skills: Record<string, SkillState>, subject?: string): Set<string> {
  const inSubject = new Set(groups.filter((g) => !subject || g.subject === subject).flatMap((g) => g.skills.map((s) => s.id)));
  const out = new Set<string>();
  for (const g of groups)
    for (const s of g.skills)
      if (started(skills[s.id]) || s.prereqs.every((p) => !inSubject.has(p) || started(skills[p]))) out.add(s.id);
  return out;
}

const primarySkill = (t: Template) => templateSkills(t)[0]!.id;

/**
 * Pick the next puzzle. Candidates are templates whose primary skill fits the
 * mode; among them, prefer puzzles rated a little above the student's skill
 * (aim +50, the "productive struggle" zone), with randomness so it doesn't loop.
 */
export function selectNext(input: SelectInput): Template | undefined {
  const rand = input.random ?? Math.random;
  const subjectSkills = new Set(input.groups.filter((g) => g.subject === input.subject).flatMap((g) => g.skills.map((s) => s.id)));
  let pool = input.templates.filter((t) => subjectSkills.has(primarySkill(t)));
  const skillRating = (id: string) => input.skills[id]?.rating ?? START_RATING;

  if (input.mode === "focus" && input.focusSkill) {
    const focused = pool.filter((t) => templateSkills(t).some((s) => s.id === input.focusSkill));
    if (focused.length) pool = focused;
  } else {
    const unlocked = unlockedSkills(input.groups, input.skills, input.subject);
    const open = pool.filter((t) => unlocked.has(primarySkill(t)));
    if (open.length) pool = open;
    if (input.mode === "weakest") {
      const started = pool.filter((t) => input.skills[primarySkill(t)]?.attempted);
      const base = started.length ? started : pool;
      const lowest = Math.min(...base.map((t) => skillRating(primarySkill(t))));
      pool = base.filter((t) => skillRating(primarySkill(t)) <= lowest + 25);
    }
  }
  if (!pool.length) return undefined;

  const fresh = pool.filter((t) => !input.recent.slice(0, Math.min(3, pool.length - 1)).includes(t.id));
  const candidates = fresh.length ? fresh : pool;

  // Weight by closeness to target difficulty, split evenly across each skill's
  // templates so a skill with many templates doesn't crowd out the others.
  const perSkill = new Map<string, number>();
  for (const t of candidates) perSkill.set(primarySkill(t), (perSkill.get(primarySkill(t)) ?? 0) + 1);
  const weights = candidates.map((t) => {
    const gap = (input.puzzleRatings[t.id] ?? t.rating) - (skillRating(primarySkill(t)) + 50);
    return Math.exp(-((gap / 250) ** 2)) / perSkill.get(primarySkill(t))!;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

/** Templates from either a loaded pack (`{ template }` entries) or a browser bundle. */
export const templatesOf = (pack: { templates: (Template | { template: Template })[] }): Template[] =>
  pack.templates.map((t) => ("template" in t ? t.template : t));
export type { ContentBundle };
