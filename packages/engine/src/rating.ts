import { templateSkills, type Template } from "@academic-benchmark/content/browser";

/** Where every skill starts before its first attempt. */
export const START_RATING = 1200;

export interface SkillState {
  rating: number;
  attempted: number;
  solved: number;
}

export interface Outcome {
  correct: boolean;
  hintsUsed: number;
  skipped?: boolean;
}

export const expected = (student: number, puzzle: number) => 1 / (1 + 10 ** ((puzzle - student) / 400));

/** 1 for a clean solve, less per hint (floor 0.5), 0 for a miss or skip. */
export function score(o: Outcome): number {
  if (o.skipped || !o.correct) return 0;
  return Math.max(0.5, 1 - 0.25 * o.hintsUsed);
}

/** Big steps while a skill is new, settling to 16 after ~24 attempts. */
export const studentK = (attempted: number) => Math.max(16, 40 - attempted);
export const PUZZLE_K = 12;

export interface RatingUpdate {
  skills: Record<string, { before: number; after: number }>;
  puzzleBefore: number;
  puzzleAfter: number;
}

/** A skill tag with its weight; the first tag in a list is primary. */
export interface SkillTag {
  id: string;
  weight: number;
}

/**
 * Elo update across every skill a puzzle tags, scaled by each skill's weight.
 * The puzzle moves the opposite way, judged against its primary skill.
 */
export function rate(
  template: Template,
  puzzleRating: number,
  skills: Record<string, SkillState | undefined>,
  outcome: Outcome,
): RatingUpdate {
  return rateTags(templateSkills(template), puzzleRating, skills, outcome);
}

/**
 * The same update for anything that tags skills: template puzzles, lab
 * challenges, or any future activity type.
 */
export function rateTags(
  tags: SkillTag[],
  puzzleRating: number,
  skills: Record<string, SkillState | undefined>,
  outcome: Outcome,
): RatingUpdate {
  const s = score(outcome);
  const out: RatingUpdate = { skills: {}, puzzleBefore: puzzleRating, puzzleAfter: puzzleRating };
  for (const { id, weight } of tags) {
    const st = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
    const delta = studentK(st.attempted) * weight * (s - expected(st.rating, puzzleRating));
    out.skills[id] = { before: st.rating, after: st.rating + delta };
  }
  const primary = skills[tags[0]!.id]?.rating ?? START_RATING;
  out.puzzleAfter = puzzleRating + PUZZLE_K * (expected(primary, puzzleRating) - s);
  return out;
}

/** Headline rating: mean of started skills, weighted by how much each has been practised. */
export function overall(skills: Record<string, SkillState>, ids?: string[]): number | undefined {
  let num = 0;
  let den = 0;
  for (const [id, s] of Object.entries(skills)) {
    if (ids && !ids.includes(id)) continue;
    if (!s.attempted) continue;
    const w = Math.min(s.attempted, 20);
    num += s.rating * w;
    den += w;
  }
  return den ? num / den : undefined;
}
