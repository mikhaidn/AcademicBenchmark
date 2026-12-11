import { z } from "zod";

/** Dotted, lowercase ids: `calc1.chain-rule`, `alg.linear-equations`. */
export const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "ids are lowercase, dot or dash separated");

/** K-12 grade bands. `hs` covers 9-12; finer mapping to standards comes later. */
export const GradeBand = z.enum(["k-2", "3-5", "6-8", "hs", "college"]);

export const Skill = z.object({
  id: Id,
  name: z.string().min(1),
  description: z.string().optional(),
  /** Skills that should be solid before this one. Forms a DAG across all files. */
  prereqs: z.array(Id).default([]),
  /** Learning objective, one sentence: what a student who has this skill can do. */
  objective: z.string().min(1).optional(),
  /** Observable success criteria (2-4) that show the objective is met. */
  success: z.array(z.string().min(1)).default([]),
  /** External standards codes, prefixed by framework (see standards.ts): `CCSS.MATH.CONTENT.HSF.TF.A.2`, `NGSS.HS-PS2-1`. */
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
 * Where a course sits on the path from middle school to the end of a first year
 * of engineering school. Display order follows this list.
 */
export const CourseStage = z.enum(["elementary", "middle", "high", "college-y1", "test-prep", "career"]);

/** One unit of a course: a handful of skill-tree nodes, plus labs that exercise them. */
export const CourseUnit = z
  .object({
    name: z.string().min(1),
    /** Skill-tree nodes this unit covers. Progress is read from their ratings. */
    skills: z.array(Id).default([]),
    /** Lab ids (packages/labs) whose challenges practice this unit. */
    labs: z.array(Id).default([]),
    /** Topics a real course covers here that the site has no skills for yet. */
    planned: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .refine((u) => u.skills.length || u.planned.length, { message: "a unit needs skills or planned topics" });

/** A cited open resource for a primer. Linked, not copied. */
export const Reading = z
  .object({
    title: z.string().min(1),
    /** Publisher or author, e.g. "OpenStax". */
    source: z.string().min(1),
    url: z.string().url().startsWith("https://"),
    license: z.string().min(1),
    /** Which parts to read, e.g. "Chapters 2-3". */
    sections: z.string().optional(),
  })
  .strict();

/** A concept question. The first choice is correct; `why` is shown after answering. */
export const ConceptCheck = z
  .object({
    q: z.string().min(1),
    choices: z.array(z.string().min(1)).min(2).max(5),
    why: z.string().min(1),
  })
  .strict();

/**
 * "Section 0": required reading before a course's practice unlocks. Orients,
 * names the ideas and builds intuition; it never works the site's challenges.
 */
export const Primer = z
  .object({
    /** Three to six core ideas, one sentence or two each. */
    ideas: z.array(z.string().min(1)).min(2).max(8),
    terms: z.array(z.object({ term: z.string().min(1), meaning: z.string().min(1) }).strict()).default([]),
    /** A short worked-intuition paragraph: how to think about it, not how to answer a puzzle. */
    intuition: z.string().min(1),
    reading: z.array(Reading).min(1),
    /**
     * Optional gate: a pool of concept questions. Each attempt draws `serve` of
     * them in a fresh order; all must be right to unlock the course's practice.
     */
    check: z.array(ConceptCheck).max(8).default([]),
    /** How many pool questions to serve per attempt. Defaults to all of them, at most 4. */
    serve: z.number().int().min(1).max(4).optional(),
  })
  .strict()
  .refine((p) => !p.serve || p.serve <= p.check.length, { message: "serve can't exceed the number of check questions" });

/**
 * A course equivalent: the skills a typical course of that name covers, as units.
 * Courses are a view over the skill tree, not a second tree: a skill can sit in
 * several courses, and ratings stay per skill.
 */
export const Course = z
  .object({
    id: Id,
    name: z.string().min(1),
    stage: CourseStage,
    /** The courses this lines up with, e.g. "AP Calculus AB; university Calculus I". */
    equivalent: z.string().min(1),
    summary: z.string().min(1),
    /** Display order within the stage. */
    order: z.number().int(),
    /** Courses to have done first. Must form a DAG. */
    prereqs: z.array(Id).default([]),
    /** Rating each skill should hold for the course to count as done. */
    threshold: z.number().int().positive().default(1500),
    units: z.array(CourseUnit).min(1),
    primer: Primer.optional(),
    /** A notice shown on the course page, e.g. a trademark or non-affiliation statement. */
    notice: z.string().min(1).optional(),
  })
  .strict();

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
    /**
     * Word-bank rows for non-numeric items (vocabulary, analogies, passages).
     * The seed picks one row; `[[field]]` in any text is replaced by its value.
     * Optional with no default, so templates without it keep their locked hash.
     */
    variants: z.array(z.record(z.string().regex(/^[a-z][a-z0-9_]*$/i), z.string())).min(1).optional(),
    /** `latex` (default) renders prompt and choices as math; `text` as plain prose. */
    format: z.enum(["latex", "text"]).optional(),
    /** Optional passage or context shown above the prompt (text format). */
    passage: z.string().optional(),
    /**
     * Optional code listing shown in monospace above the prompt (programming items).
     * `{expr}` placeholders and `[[field]]` are filled; whitespace is kept.
     */
    code: z.string().optional(),
    /** Shown to the student. `{expr}` placeholders are evaluated and inlined. */
    prompt: z.string().min(1),
    answer: z.object({
      /**
       * number: one numeric value (fractions and decimals both accepted).
       * expression: symbolically equivalent in the free variables.
       * set: comma-separated numbers, any order (e.g. roots).
       * choice: pick one of `choices`; the first listed is correct, order is shuffled per seed.
       * multi: pick exactly `correct_count` of `choices` (GRE sentence equivalence); the first
       *   `correct_count` listed are correct.
       */
      kind: z.enum(["number", "expression", "set", "choice", "multi"]),
      /** Canonical answer with `{expr}` placeholders. For `choice`, defaults to the first choice. */
      latex: z.string().min(1).optional(),
      choices: z.array(z.string().min(1)).min(2).max(6).optional(),
      /** For `multi`: how many choices are correct (default 2). */
      correct_count: z.number().int().min(2).max(4).optional(),
      /** For `number` and `set`: accepted relative error, e.g. 0.01 for rounded measurements. */
      tolerance: z.number().positive().max(0.1).optional(),
      /**
       * For `choice`: feedback per choice, in the same order as `choices`. Use it to
       * name the misconception behind each distractor ("You added the exponents...").
       */
      feedback: z.array(z.string().min(1)).optional(),
    })
      .refine((a) => (a.kind === "choice" || a.kind === "multi" ? !!a.choices : !!a.latex), {
        message: "choice and multi answers need `choices`; other kinds need `latex`",
      })
      .refine((a) => !a.feedback || (a.kind === "choice" && a.feedback.length === a.choices?.length), {
        message: "`feedback` is for choice answers and needs one entry per choice",
      }),
    hints: z.array(z.string()).default([]),
    /**
     * Worked solution, one step per entry, shown after the item is answered.
     * Placeholders fill like the prompt; `$...$` marks inline math.
     * Optional with no default, so templates without it keep their locked hash.
     */
    solution: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict();

export type Skill = z.infer<typeof Skill>;
export type SkillGroup = z.infer<typeof SkillGroup>;
export type Checkpoint = z.infer<typeof Checkpoint>;
export type Param = z.infer<typeof Param>;
export type Template = z.infer<typeof Template>;
export type Course = z.infer<typeof Course>;
export type CourseUnit = z.infer<typeof CourseUnit>;
export type CourseStage = z.infer<typeof CourseStage>;
export type Primer = z.infer<typeof Primer>;
export type Reading = z.infer<typeof Reading>;

/** A template's skill tags with weights filled in. The first is primary. */
export const templateSkills = (t: Template) =>
  t.skills.map((s) => (typeof s === "string" ? { id: s, weight: 1 } : s));

/** The JSON a browser loads: validated content, no file system needed. */
export interface ContentBundle {
  groups: SkillGroup[];
  checkpoints: Checkpoint[];
  templates: Template[];
  courses: Course[];
}

/** Skill ids a course covers, in unit order, without repeats. */
export const courseSkills = (c: Course) => [...new Set(c.units.flatMap((u) => u.skills))];
