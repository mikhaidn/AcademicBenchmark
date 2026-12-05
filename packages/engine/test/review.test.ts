import { describe, expect, it } from "vitest";
import { calibration, INTERVALS, reviewQueue, STALE_AFTER, upcoming, type ReviewAttempt } from "../src/review.ts";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const skillOf: Record<string, string> = { t1: "a.one", t2: "a.one", t3: "b.two", "lab:x/y": "a.one" };
const base = { primaryOf: (id: string) => skillOf[id], replayable: (id: string) => !id.startsWith("lab:") };
const att = (p: Partial<ReviewAttempt>): ReviewAttempt => ({ templateId: "t1", seed: 1, correct: true, skipped: false, hintsUsed: 0, at: 0, deltas: { [skillOf[p.templateId ?? "t1"]!]: { before: 1200, after: 1210 } }, ...p });

describe("review queue", () => {
  it("brings back misses, skips, hinted solves and lucky guesses after the first interval, but not clean solves", () => {
    const attempts = [
      att({ seed: 1, correct: false }),
      att({ seed: 2, skipped: true, correct: false }),
      att({ seed: 3, hintsUsed: 1 }),
      att({ seed: 4, confidence: "guess" }),
      att({ seed: 5 }),
      att({ templateId: "lab:x/y", seed: 6, correct: false }),
    ];
    expect(reviewQueue({ ...base, attempts, now: INTERVALS[0]! - 1 })).toEqual([]);
    const due = reviewQueue({ ...base, attempts, now: INTERVALS[0]! });
    expect(due.map((d) => (d.kind === "replay" ? d.seed : -1)).sort()).toEqual([1, 2, 3, 4]);
    expect(upcoming({ ...base, attempts, now: 0 })).toHaveLength(4);
  });

  it("spaces out clean replays and retires an item after the last interval", () => {
    let attempts = [att({ correct: false, at: 0 })];
    let t = INTERVALS[0]!;
    for (let box = 1; box < INTERVALS.length; box++) {
      attempts = [...attempts, att({ review: true, at: t, deltas: {} })];
      expect(reviewQueue({ ...base, attempts, now: t + INTERVALS[box]! - 1 })).toEqual([]);
      t += INTERVALS[box]!;
      expect(reviewQueue({ ...base, attempts, now: t })).toHaveLength(1);
    }
    attempts = [...attempts, att({ review: true, at: t, deltas: {} })];
    expect(reviewQueue({ ...base, attempts, now: t + 100 * DAY }).filter((i) => i.kind === "replay")).toEqual([]);
  });

  it("a missed replay goes back to the start", () => {
    const attempts = [att({ correct: false, at: 0 }), att({ review: true, at: INTERVALS[0]!, deltas: {} }), att({ review: true, correct: false, at: INTERVALS[0]! + DAY, deltas: {} })];
    const q = reviewQueue({ ...base, attempts, now: INTERVALS[0]! + DAY + INTERVALS[0]! });
    expect(q[0]).toMatchObject({ kind: "replay", box: 0 });
  });

  it("puts confidently wrong first and interleaves skills", () => {
    const attempts = [
      att({ templateId: "t1", seed: 1, correct: false }),
      att({ templateId: "t2", seed: 2, correct: false }),
      att({ templateId: "t3", seed: 3, correct: false }),
      att({ templateId: "t3", seed: 4, correct: false, confidence: "sure" }),
    ];
    const q = reviewQueue({ ...base, attempts, now: DAY });
    expect(q.map((i) => (i.kind === "replay" ? i.seed : 0))).toEqual([4, 1, 3, 2]);
  });

  it("flags skills not practised for a week, limited to the subject", () => {
    const attempts = [att({ templateId: "t1", at: 0 }), att({ templateId: "t3", at: 5 * DAY })];
    const q = reviewQueue({ ...base, attempts, now: STALE_AFTER + DAY });
    expect(q).toEqual([{ kind: "stale", skill: "a.one", lastAt: 0, dueAt: STALE_AFTER }]);
    expect(reviewQueue({ ...base, attempts, now: STALE_AFTER + DAY, skills: new Set(["b.two"]) })).toEqual([]);
  });
});

describe("calibration", () => {
  it("tallies accuracy per confidence level, confidently-wrong skills and lucky guesses", () => {
    const attempts = [
      att({ confidence: "sure" }),
      att({ confidence: "sure", correct: false }),
      att({ templateId: "t3", confidence: "sure", correct: false }),
      att({ templateId: "t3", confidence: "sure", correct: false }),
      att({ confidence: "guess" }),
      att({ confidence: "think", correct: false }),
      att({ confidence: "sure", review: true }),
      att({}),
    ];
    const c = calibration(attempts, base.primaryOf);
    expect(c.tagged).toBe(6);
    expect(c.levels.sure).toEqual({ n: 4, correct: 1 });
    expect(c.levels.guess).toEqual({ n: 1, correct: 1 });
    expect(c.sureWrong).toEqual([{ skill: "b.two", n: 2 }, { skill: "a.one", n: 1 }]);
    expect(c.luckyGuesses).toBe(1);
  });
});
