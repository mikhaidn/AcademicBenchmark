import type { SkillTag } from "@academic-benchmark/engine";

/** The kind of reasoning a lab exercises. Each gets its own workbench UI. */
export type Reasoning = "graphical" | "computational" | "verbal" | "experimental";

export interface Feedback {
  correct: boolean;
  /** One sentence for the student: what matched, or what's off. */
  message: string;
  /** Set when the response can't be graded at all, so the UI asks again without penalty. */
  unreadable?: boolean;
}

/**
 * One self-guided task inside a lab. Like a puzzle template, `id@version + seed`
 * regenerates the exact same instance, and its skill tags feed the same
 * per-skill Elo ratings as puzzles do.
 */
export interface Challenge<I = unknown, R = unknown> {
  id: string;
  version: number;
  title: string;
  /** Skill tags, primary first, with optional weights. Must exist in the skill tree. */
  skills: (string | SkillTag)[];
  /** Starting difficulty on the same scale as puzzle ratings. */
  rating: number;
  generate(seed: number): I;
  check(instance: I, response: R): Feedback;
  hints(instance: I): string[];
}

/**
 * A lab: a sandbox with a set of challenges. The `reasoning` picks which
 * workbench renders it, so a physics or code lab is a new Lab plus a workbench.
 */
export interface Lab<I = unknown, R = unknown> {
  id: string;
  name: string;
  subject: string;
  reasoning: Reasoning;
  /** Workbench to render with, when it isn't the default one for `reasoning`. */
  bench?: string;
  summary: string;
  challenges: Challenge<I, R>[];
}

export const challengeTags = (c: Pick<Challenge, "skills">): SkillTag[] =>
  c.skills.map((s) => (typeof s === "string" ? { id: s, weight: 1 } : s));

/** Stable key used for attempt records and adaptive challenge ratings. */
export const challengeKey = (lab: Pick<Lab, "id">, c: Pick<Challenge, "id">) => `lab:${lab.id}/${c.id}`;
