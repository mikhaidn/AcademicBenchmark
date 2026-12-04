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

/**
 * Elo update across every skill a puzzle tags, scaled by each skill's weight.
 * The puzzle moves the opposite way, judged against its primary skill.
 */
/** Attempts after which a new (imported) puzzle's rating is trusted fully. */
export const PROVISIONAL_ATTEMPTS = 20;

/**
 * How much to trust a puzzle's rating, 0..1. Built-in puzzles are trusted
 * (1). Imported ones start at 0 and earn trust per attempt, or start partway
 * if the pack carried a calibration (counted at half weight: it's a prior,
 * measured on someone else's students).
 */
export function puzzleConfidence(opts: { provisional: boolean; attempts: number; calibratedAttempts?: number }): number {
  if (!opts.provisional) return 1;
  return Math.min(1, (opts.attempts + (opts.calibratedAttempts ?? 0) / 2) / PROVISIONAL_ATTEMPTS);
}

export function rate(
  template: Template,
  puzzleRating: number,
  skills: Record<string, SkillState | undefined>,
  outcome: Outcome,
  /** 0..1 trust in the puzzle's rating; see puzzleConfidence. Default 1. */
  confidence = 1,
): RatingUpdate {
  const s = score(outcome);
  // A provisional puzzle barely moves the student (25% at zero confidence)
  // and itself moves up to 3x faster until it settles.
  const studentScale = 0.25 + 0.75 * confidence;
  const puzzleScale = 1 + 2 * (1 - confidence);
  const out: RatingUpdate = { skills: {}, puzzleBefore: puzzleRating, puzzleAfter: puzzleRating };
  const tags = templateSkills(template);
  for (const { id, weight } of tags) {
    const st = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
    const delta = studentK(st.attempted) * weight * studentScale * (s - expected(st.rating, puzzleRating));
    out.skills[id] = { before: st.rating, after: st.rating + delta };
  }
  const primary = skills[tags[0]!.id]?.rating ?? START_RATING;
  out.puzzleAfter = puzzleRating + PUZZLE_K * puzzleScale * (expected(primary, puzzleRating) - s);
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

export interface ReplayAttempt {
  templateId: string;
  correct: boolean;
  skipped: boolean;
  hintsUsed: number;
  at: number;
}

export interface ReplayState {
  skills: Record<string, SkillState>;
  puzzleRatings: Record<string, number>;
  puzzleAttempts: Record<string, number>;
  /** Per-attempt rating changes, aligned with the attempts that were replayed. */
  deltas: Record<string, { before: number; after: number }>[];
  /** Attempts whose template is not in the bank. */
  skipped: number;
}

/**
 * Recompute every rating from an attempt log, oldest first. This is what makes
 * progress portable: the log (template id + seed + outcome) is the truth, and
 * ratings are derived from it against whatever bank is loaded.
 */
export function replay(
  attempts: ReplayAttempt[],
  templates: Map<string, Template>,
  opts: { provisional?: (id: string) => boolean; calibratedAttempts?: (id: string) => number } = {},
): ReplayState {
  const st: ReplayState = { skills: {}, puzzleRatings: {}, puzzleAttempts: {}, deltas: [], skipped: 0 };
  for (const a of [...attempts].sort((x, y) => x.at - y.at)) {
    const t = templates.get(a.templateId);
    if (!t) {
      st.skipped++;
      st.deltas.push({});
      continue;
    }
    const n = st.puzzleAttempts[t.id] ?? 0;
    const conf = puzzleConfidence({ provisional: opts.provisional?.(t.id) ?? false, attempts: n, calibratedAttempts: opts.calibratedAttempts?.(t.id) });
    const u = rate(t, st.puzzleRatings[t.id] ?? t.rating, st.skills, a, conf);
    for (const [id, d] of Object.entries(u.skills)) {
      const prev = st.skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
      st.skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (a.correct ? 1 : 0) };
    }
    st.puzzleRatings[t.id] = u.puzzleAfter;
    st.puzzleAttempts[t.id] = n + 1;
    st.deltas.push(u.skills);
  }
  return st;
}
