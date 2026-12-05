/**
 * Self-assessment: a spaced review queue and confidence calibration, built
 * only from the attempt log the app already keeps.
 *
 * - A puzzle you missed, skipped, needed hints on, or got right while
 *   guessing comes back later as the exact same instance (template + seed).
 *   Each clean replay pushes it further out; three clean replays retire it.
 * - Skills you haven't practised in a while come back as fresh puzzles.
 * - Replays are not rated: you've seen the answer, so a replay measures
 *   memory of that item, not the skill.
 */

export type Confidence = "sure" | "think" | "guess";

/** The parts of an attempt record these functions read. */
export interface ReviewAttempt {
  templateId: string;
  seed: number;
  correct: boolean;
  skipped: boolean;
  hintsUsed: number;
  at: number;
  confidence?: Confidence;
  /** A replay from the review queue. */
  review?: boolean;
  deltas: Record<string, { before: number; after: number }>;
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** Wait before the next replay, by how many clean replays the item has had. */
export const INTERVALS = [10 * MIN, 1 * DAY, 4 * DAY];
/** A skill unpractised for this long is due for a fresh puzzle. */
export const STALE_AFTER = 7 * DAY;

export type DueReason = "missed" | "skipped" | "hinted" | "guessed" | "sure-wrong";

export interface DueItem {
  kind: "replay";
  templateId: string;
  seed: number;
  skill: string;
  reason: DueReason;
  /** Clean replays so far (0 to INTERVALS.length - 1). */
  box: number;
  dueAt: number;
}

export interface StaleSkill {
  kind: "stale";
  skill: string;
  lastAt: number;
  dueAt: number;
}

export type ReviewItem = DueItem | StaleSkill;

/** A clean solve: right, no hints, and not a guess. */
const clean = (a: ReviewAttempt) => a.correct && !a.skipped && a.hintsUsed === 0 && a.confidence !== "guess";

function reasonFor(a: ReviewAttempt): DueReason | undefined {
  if (a.skipped) return "skipped";
  if (!a.correct) return a.confidence === "sure" ? "sure-wrong" : "missed";
  if (a.hintsUsed > 0) return "hinted";
  if (a.confidence === "guess") return "guessed";
  return undefined;
}

export interface QueueInput {
  attempts: ReviewAttempt[];
  /** Primary skill of a template or lab challenge id; undefined drops the item (e.g. removed content). */
  primaryOf: (templateId: string) => string | undefined;
  /** Only template ids that can be replayed exactly (puzzles, not labs). */
  replayable: (templateId: string) => boolean;
  /** Restrict to these skills (e.g. one subject). */
  skills?: Set<string>;
  now: number;
}

/** Everything in the review pipeline, due or not, keyed by template+seed. */
function replayItems(input: QueueInput): Map<string, DueItem> {
  const items = new Map<string, DueItem>();
  for (const a of input.attempts) {
    if (!input.replayable(a.templateId)) continue;
    const skill = input.primaryOf(a.templateId);
    if (!skill || (input.skills && !input.skills.has(skill))) continue;
    const key = `${a.templateId}#${a.seed}`;
    const item = items.get(key);
    if (!item) {
      if (a.review) continue;
      const reason = reasonFor(a);
      if (reason) items.set(key, { kind: "replay", templateId: a.templateId, seed: a.seed, skill, reason, box: 0, dueAt: a.at + INTERVALS[0]! });
      continue;
    }
    if (clean(a)) {
      if (item.box + 1 >= INTERVALS.length) items.delete(key);
      else items.set(key, { ...item, box: item.box + 1, dueAt: a.at + INTERVALS[item.box + 1]! });
    } else {
      items.set(key, { ...item, reason: reasonFor(a) ?? item.reason, box: 0, dueAt: a.at + INTERVALS[0]! });
    }
  }
  return items;
}

/** Skills with some practice whose last attempt is older than STALE_AFTER. */
function staleSkills(input: QueueInput): StaleSkill[] {
  const last = new Map<string, number>();
  for (const a of input.attempts) {
    if (a.review) continue;
    for (const id of Object.keys(a.deltas)) last.set(id, Math.max(last.get(id) ?? 0, a.at));
  }
  const out: StaleSkill[] = [];
  for (const [skill, lastAt] of last) {
    if (input.skills && !input.skills.has(skill)) continue;
    if (input.now - lastAt >= STALE_AFTER) out.push({ kind: "stale", skill, lastAt, dueAt: lastAt + STALE_AFTER });
  }
  return out.sort((a, b) => a.lastAt - b.lastAt);
}

/** Confidently wrong first: those are the misconceptions worth fixing. */
const PRIORITY: Record<DueReason, number> = { "sure-wrong": 0, missed: 1, skipped: 2, guessed: 3, hinted: 4 };

/**
 * What's due now, interleaved: one item per skill in turn, so a review session
 * mixes topics instead of drilling one block. Replays come before stale skills.
 */
export function reviewQueue(input: QueueInput): ReviewItem[] {
  const due = [...replayItems(input).values()].filter((i) => i.dueAt <= input.now);
  due.sort((a, b) => PRIORITY[a.reason] - PRIORITY[b.reason] || a.dueAt - b.dueAt);
  const bySkill = new Map<string, DueItem[]>();
  for (const i of due) bySkill.set(i.skill, [...(bySkill.get(i.skill) ?? []), i]);
  const lanes = [...bySkill.values()];
  const mixed: ReviewItem[] = [];
  for (let round = 0; lanes.some((l) => l.length > round); round++) for (const l of lanes) if (l[round]) mixed.push(l[round]!);
  return [...mixed, ...staleSkills(input)];
}

/** Items waiting but not due yet, soonest first: "next review in 8 minutes". */
export function upcoming(input: QueueInput): DueItem[] {
  return [...replayItems(input).values()].filter((i) => i.dueAt > input.now).sort((a, b) => a.dueAt - b.dueAt);
}

export interface Calibration {
  /** Attempts with a confidence tag (replays excluded). */
  tagged: number;
  levels: Record<Confidence, { n: number; correct: number }>;
  /** Skills where "sure" answers were wrong, most first. */
  sureWrong: { skill: string; n: number }[];
  /** Right answers marked as guesses. */
  luckyGuesses: number;
}

/** Below this many tagged answers the percentages are noise, so the UI waits. */
export const CALIBRATION_MIN = 20;

export function calibration(attempts: ReviewAttempt[], primaryOf: (id: string) => string | undefined, skills?: Set<string>): Calibration {
  const levels: Calibration["levels"] = { sure: { n: 0, correct: 0 }, think: { n: 0, correct: 0 }, guess: { n: 0, correct: 0 } };
  const wrong = new Map<string, number>();
  let tagged = 0;
  let luckyGuesses = 0;
  for (const a of attempts) {
    if (!a.confidence || a.review || a.skipped) continue;
    const skill = primaryOf(a.templateId);
    if (!skill || (skills && !skills.has(skill))) continue;
    tagged++;
    levels[a.confidence].n++;
    if (a.correct) levels[a.confidence].correct++;
    if (a.confidence === "sure" && !a.correct) wrong.set(skill, (wrong.get(skill) ?? 0) + 1);
    if (a.confidence === "guess" && a.correct) luckyGuesses++;
  }
  const sureWrong = [...wrong].map(([skill, n]) => ({ skill, n })).sort((a, b) => b.n - a.n);
  return { tagged, levels, sureWrong, luckyGuesses };
}
