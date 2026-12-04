# AcademicBenchmark

Adaptive K-12 practice built like chess puzzles: every skill has its own rating,
every puzzle has a rating, and checkpoints ("hold 1,500 in each topic") give a
soft readiness check.

## Layout

| Path | What |
| --- | --- |
| `packages/content` | The question bank as code: skill tree, checkpoints, puzzle templates (YAML), schema validation, seeded generator, version lockfile. |
| `packages/engine` | Answer checking (numbers, sets, symbolic expressions via Compute Engine, multiple choice), per-skill Elo ratings, next-puzzle selection. Runs in browser and server. |
| `apps/web` | Static practice app (Puzzles + Skills screens), deployed to GitHub Pages. Progress is stored in the browser. |
| `packages/db` | Postgres schema (plain SQL migrations), migrate and seed scripts, for when accounts arrive. |
| `docs/architecture.md` | The decisions that matter, and why. |

## Getting started

```sh
pnpm install
pnpm dev                       # web app at http://localhost:5173
pnpm content:validate          # schema, DAG, references, generation, lockfile
pnpm test                      # DB tests run when TEST_DATABASE_URL is set (it gets wiped)

export DATABASE_URL=postgres://localhost/academic_benchmark
pnpm db:migrate && pnpm db:seed
```

## Writing a template

Templates live in `packages/content/templates/**.yaml`. Example:

```yaml
id: calc1.chain-rule-sin-poly
version: 1
skills:
  - calc1.chain-rule
  - { id: calc1.trig-derivatives, weight: 0.5 }
rating: 1530
instruction: Find the derivative
params:
  a: { int: [2, 9] }
  n: { int: [2, 3] }
  b: { int: [1, 9] }
prompt: "y = \\sin({a}x^{{{n}}} + {b})"
answer:
  kind: expression
  latex: "{a*n}x^{{{n-1}}}\\cos({a}x^{{{n}}} + {b})"
```

- `{expr}` is evaluated with a small safe evaluator (arithmetic, comparisons,
  `gcd`, `abs`, `min`, `max`, ...). `{{` and `}}` are literal LaTeX braces.
- `derived` computes values from params; `constraints` must all hold, or the
  sampler retries.
- `answer.kind` is `number`, `set` (comma-separated, any order), `expression`
  (checked for symbolic equivalence) or `choice` (first choice is correct; order
  is shuffled per seed).
- `variants` is a word bank for non-numeric items: the seed picks a row and
  `[[field]]` is replaced with its value. See `templates/verbal/`.
- `format: text` renders prose instead of LaTeX.
- **Versions are immutable.** After `pnpm content:lock`, a `template@version`
  is pinned to its content hash in `content.lock.json`. To change a template,
  bump `version` and lock again. CI fails if a locked version changes.

## Subjects

- **Math & quant**: pre-algebra through Calculus 3, plus quantitative reasoning
  (percents, ratios and rates, averages, comparing quantities, word problems).
- **Verbal**: vocabulary and usage, verbal reasoning, and GRE Verbal (text
  completion, sentence equivalence, reading comprehension, argument analysis).
- **Science**: biology, chemistry and physics fundamentals.
- **History & geography**: US history from the colonies to civil rights, and
  physical, political and map-skills geography.

Subjects come from the `subject` field of each skills file, so adding one is a
content change.

## Sharing questions and progress

The Skills page has an **Import & export** panel.

- **Question packs** (`*.questions.json`, format `academic-benchmark/pack`)
  carry templates, any new skill groups, and a per-template calibration
  (`rating`, `attempts`). Each template is stored with its content hash, so an
  edited file is rejected. A template already in the bank with the same hash is
  skipped, and one with the same id but different content is refused (bump its
  `version`). See `examples/packs/statistics-starter.questions.json`.
- **Imported puzzles are provisional.** Until about 20 attempts (calibrated
  attempts count half), they move your rating less and their own rating more.
- **Progress files** (`academic-benchmark/progress`) hold the attempt log only.
  Importing merges and dedupes attempts, then recomputes every rating with
  `replay()`, so ratings never travel as trusted numbers.

## Deploy

Pushing to `main` builds `apps/web` and deploys it with GitHub Pages
(Settings → Pages → Source: **GitHub Actions**).
