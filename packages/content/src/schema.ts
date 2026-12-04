import { z } from "zod";

/** Dotted, lowercase ids: `calc1.chain-rule`, `alg.linear-equations`. */
export const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "ids are lowercase, dot or dash separated");

/** K-12 grade bands. `hs` covers 9-12; finer mapping to standards comes later. */
export const GradeBand = z.enum(["k-2", "3-5", "6-8", "hs"]);

export const Skill = z.object({
  id: Id,
  name: z.string().min(1),
  description: z.string().optional(),
  /** Skills that should be solid before this one. Forms a DAG across all files. */
  prereqs: z.array(Id).default([]),
  /** Optional external standards codes (e.g. Common Core), for later mapping. */
  standards: z.array(z.string()).default([]),
});

/** A skills file is one group (the "Algebra" / "Calculus 1" rows on the Skills page). */
export const SkillGroup = z.object({
  group: Id,
  name: z.string().min(1),
  subject: z.string().min(1),
  grade_band: GradeBand,
  order: z.number().int(),
  skills: z.array(Skill).min(1),
});

export const Checkpoint = z.object({
  id: Id,
  name: z.string().min(1),
  description: z.string().optional(),
  /** Rating every listed skill should hold. A gut check, not a gate. */
  threshold: z.number().int().positive(),
  skills: z.array(Id).min(1),
});

/**
 * A parameter is sampled from a range or a list. Sampling is driven by a seeded
 * RNG, so `template@version + seed` always regenerates the same puzzle.
 */
export const Param = z.union([
  z.object({ int: z.tuple([z.number().int(), z.number().int()]) }).strict(),
  z.object({ choice: z.array(z.number()).min(1) }).strict(),
]);

export const Template = z
  .object({
    id: Id,
    /**
     * Bump on any change to a published template. The lockfile pins each
     * version to a content hash, and CI fails if a published version changes.
     */
    version: z.number().int().positive(),
    /** Skills this puzzle exercises. The first is primary; weights default to 1. */
    skills: z
      .array(z.union([Id, z.object({ id: Id, weight: z.number().positive().max(1) })]))
      .min(1),
    /** Starting puzzle rating before any attempts. */
    rating: z.number().int().min(100).max(3500).default(1500),
    instruction: z.string().min(1),
    params: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/i), Param).default({}),
    /** Values computed from params, in order. Expressions use the safe evaluator. */
    derived: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/i), z.string()).default({}),
    /** Boolean expressions; sampling retries until all hold. */
    constraints: z.array(z.string()).default([]),
    /** LaTeX shown to the student. `{expr}` placeholders are evaluated and inlined. */
    prompt: z.string().min(1),
    answer: z.object({
      /** How the checker compares answers. Expression equivalence arrives with the engine. */
      kind: z.enum(["number", "expression"]),
      /** Canonical answer, LaTeX with `{expr}` placeholders. */
      latex: z.string().min(1),
    }),
    hints: z.array(z.string()).default([]),
  })
  .strict();

export type Skill = z.infer<typeof Skill>;
export type SkillGroup = z.infer<typeof SkillGroup>;
export type Checkpoint = z.infer<typeof Checkpoint>;
export type Param = z.infer<typeof Param>;
export type Template = z.infer<typeof Template>;
