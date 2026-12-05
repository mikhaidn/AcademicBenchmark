# Architecture decisions

## Decisions that matter

1. **The question bank is content in git, not rows in a database.** Templates
   are YAML validated by a Zod schema. CI loads every file, checks references
   and the prereq DAG, and generates 50 instances of each template.
2. **Published versions are immutable.** `content.lock.json` maps each
   `template@version` to a sha256 of its canonical JSON. It is append-only.
   The DB refuses to republish a version with a different hash, and retires
   (never deletes) versions that leave the repo.
3. **Every attempt stores `template_id`, `template_version` and `seed`.** The
   seeded generator (murmur-scrambled mulberry32) reproduces the exact puzzle a
   student saw. Ratings can be audited and replayed with a new algorithm.
4. **Templates are declarative.** Params, derived values and constraints use a
   whitelisted expression language, not arbitrary code, so teachers and LLMs
   can author them safely. A typed TypeScript generator can be added later as an
   escape hatch for the rare template that needs one.
5. **Answer checking is the hard problem.** Step 2 adds symbolic equivalence
   (`6x\cos(3x^2+1)` = `\cos(3x^2+1)\cdot 6x`) via a CAS. TypeScript keeps the
   checker usable in both browser and server.
6. **Postgres for everything at runtime.** The skill DAG is two tables and a
   recursive CTE. Ratings and attempts are plain relational data.

7. **Courses are a view over the skill tree, not a second tree.** A course
   (`packages/content/courses/*.yaml`) is units of skill ids, plus lab ids and
   `planned` topics the site doesn't cover yet. Skills can sit in several
   courses and ratings stay per skill, so progress comes for free and the
   `planned` lists are the content backlog. Course prereqs form their own DAG.

## Deliberately deferred (noise for now)

Web framework, ORM, hosting, graph databases, and the exact rating algorithm
(Elo vs Glicko). Attempts are replayable, so the rating algorithm can change.

## Data model

- Content: `skill_groups`, `skills`, `skill_prereqs` (DAG edges),
  `checkpoints`, `checkpoint_skills`, `template_versions`, `template_skills`
  (weighted, first is primary), `template_ratings` (one per template id),
  `courses`, `course_prereqs`, `course_units`, `course_unit_skills`.
- Runtime: `students`, `attempts`, `skill_ratings` (current), `rating_events`
  (history, for trend charts).
- Views: `current_templates`, `checkpoint_progress`, `course_progress`.
