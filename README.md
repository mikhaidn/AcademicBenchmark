# AcademicBenchmark

Adaptive K-12 practice built like chess puzzles: every skill has its own rating,
every puzzle has a rating, and checkpoints ("hold 1,500 in each topic") give a
soft readiness check.

## Layout

| Path | What |
| --- | --- |
| `packages/content` | The question bank as code: skill tree, checkpoints, course equivalents (`courses/`), puzzle templates (YAML), schema validation, seeded generator, version lockfile. |
| `packages/engine` | Answer checking (numbers, sets, symbolic expressions via Compute Engine, multiple choice), per-skill Elo ratings, next-puzzle selection. Runs in browser and server. |
| `packages/labs` | Self-guided labs: interactive challenges that feed the same skill ratings, from the graphing lab to the CAD modeling lab (`src/cad`: feature-tree solids on Manifold, STL/3MF export). |
| `apps/web` | Static practice app (Puzzles, Labs, Skills and Courses screens), deployed to GitHub Pages. Progress is stored in the browser. |
| `packages/db` | Postgres schema (plain SQL migrations), migrate and seed scripts, for when accounts arrive. |
| `docs/architecture.md` | The decisions that matter, and why. |
| `docs/privacy-and-security.md` | What the site stores and sends, and the gate for accounts. |

## Getting started

```sh
pnpm install
pnpm dev                       # web app at http://localhost:5173
pnpm content:validate          # schema, DAG, references, generation, lockfile
pnpm test                      # DB tests run when TEST_DATABASE_URL is set (it gets wiped)

export DATABASE_URL=postgres://localhost/academic_benchmark
pnpm db:migrate && pnpm db:seed
```

## Writing a course primer

A course's optional `primer` is its Section 0: required reading before practice
unlocks on the course page. Keep it short and original: `ideas` (core ideas),
`terms`, `intuition` (how to think about it, never a worked answer to a site
challenge), `reading` (links to openly licensed books or courses, with source
and license; they appear on the Credits page) and an optional `check` of concept
questions (first choice correct).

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
- `code` is an optional listing shown in monospace above the prompt (programming items); `{expr}` placeholders work inside it, so write literal braces as `{{` `}}`.
- `variants` is a word bank for non-numeric items: the seed picks a row and
  `[[field]]` is replaced with its value. See `templates/verbal/`.
- `format: text` renders prose instead of LaTeX.
- `solution` is a worked solution, one step per entry, shown after the item
  is answered (open by default on a miss). Placeholders fill like the prompt;
  wrap inline math in `$ ... $` (a `$` followed by a digit is a dollar
  amount, not math). Every new template should have one.
- `answer.feedback` (choice items) gives feedback per choice, in the same
  order as `choices`. Name the misconception behind each distractor ("You
  multiplied the bases instead of adding the exponents") rather than just
  saying it's wrong.
- **Bank depth.** Aim for 5+ templates and 30+ distinct instances per skill,
  so ratings measure the skill, not memory of a few items. `pnpm
  content:depth` regenerates `docs/item-bank.md`; CI fails if it is stale.
- **Skills state their objectives.** Each skill in `skills/*.yaml` has an
  `objective` (one sentence: what you can do), 2-4 `success` criteria, and
  optional `standards` codes prefixed by framework (`CCSS.MATH.CONTENT.`,
  `CCSS.ELA-LITERACY.`, `NGSS.`, `C3.`, `CSTA.`, `ABET.`; see
  `packages/content/src/standards.ts`). `pnpm content:validate` fails without
  them. `pnpm content:depth` also writes `docs/standards-crosswalk.md`, and
  the site shows the same on its "Objectives and standards" page.
- **Versions are immutable.** After `pnpm content:lock`, a `template@version`
  is pinned to its content hash in `content.lock.json`. To change a template,
  bump `version` and lock again. CI fails if a locked version changes.

## Subjects

- **Math & quant**: pre-algebra through Calculus 3, statistics, plus quantitative reasoning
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
## Labs

Labs are hands-on sandboxes. The student shapes something (a graph today; a
circuit, a titration or a program later), the lab checks the result, and the
outcome moves the same per-skill Elo ratings as puzzles.

- A **lab** (`packages/labs/src/types.ts`) has a `reasoning` kind and a list of
  **challenges**. Each challenge has skill tags, a rating, a seeded `generate`,
  a `check` that returns a one-sentence feedback, and hints. Like templates,
  `id@version + seed` regenerates the exact instance.
- A **workbench** (`apps/web/src/labs/workbench.ts`) is the UI for one
  reasoning kind. The lab shell handles picking, hints, rating and history.
- The **graphing lab** has 9 challenges: matching lines, |x|, parabolas and
  sine waves; passing through points; growth and decay; typing the equation of
  a graph; and finding a tangent line. Students drag handles or use sliders.
- The **motion lab** (Science) is predict-then-run: make a classmate's
  experiment a fair test, predict a spring's stretch from noisy data, predict
  where a ball rolling off a ledge lands, predict a projectile's range, time or
  height, and set the speed or angle that hits a target in one shot.
- The **trig waves lab** (Math) unwraps the unit circle: place the point for
  an angle on the sine or cosine graph, and sketch one cycle of A·sin(Bθ) from
  its five key points. The wave stays hidden until Check.
- The **statistics lab** (Math) builds a histogram or a box plot from a raw
  list, describes correlation in a scatter plot, and fits a trend line by eye
  (graded against the least-squares line).
- The **motion graphs lab** (Science) builds a position-time graph from a walk
  described in words, reads speed from slope, matches a graph to its story, and
  finds displacement as the area under a velocity-time graph.
- The **map lab** (History & geography) plots and reads latitude and longitude
  on a world map, and compares cities (farther north, south, east, west).
- Four **engineering labs** (Engineering subject, `bench: "predict"`) share one
  predict-then-run workbench: the student commits to a few predictions, then a
  real solver's output is revealed. Circuits use modified nodal analysis (with
  backward-Euler capacitors); trusses and cantilever beams use the direct
  stiffness method; heat uses lumped exchange, Newton cooling and finite
  differences; kinetics runs a seeded Gillespie stochastic simulation next to
  RK4 rate-law curves. Shared pieces are in `packages/labs/src/sim/` and
  `apps/web/src/labs/predict/`. Questions are choices, rankings (ties allowed)
  and estimates with generous tolerances, so intuition rather than plugging
  numbers into a formula is what's being rated.
- A lab can name its workbench with `bench`; otherwise its `reasoning` kind
  picks one. Shared plot pieces live in `apps/web/src/labs/Plot.tsx`.
- **Commit before feedback.** A rated challenge never shows the student's own
  result before they check, so a rating can't be earned by nudging a slider
  until two curves line up. In the graphing lab, "Show my curve" is allowed but
  costs the same as a hint. Keep new labs to this rule.

To add a lab: write its challenges in `packages/labs/src/<lab>/`, add it to
`LABS`, and register a workbench for its reasoning kind (or reuse one).

## Self-assessment

Built from the attempt log the app already keeps (`packages/engine/src/review.ts`).

- **Due for review.** Puzzles you miss, skip, need a hint on, or get right while
  marked "guessing" come back as the exact same instance (template + seed):
  10 minutes later, then 1 day, then 4 days, then they retire. Missing a replay
  starts the item over. Confidently wrong items go first, and the queue
  interleaves topics. Topics you haven't practiced for 7 days come back as
  fresh puzzles. Replays are recorded but **not rated**, because you've already
  seen the answer.
- **Confidence calibration.** An optional "How sure are you?" tap (Sure, Think
  so, Guessing) before Check. It never changes a rating. The Skills page shows
  how often each confidence level is right, and the skills with the most
  confident misses, once there are 20 tagged answers.

## Test out (mastery checks)

For someone who already knows a unit or a whole course
(`packages/engine/src/mastery.ts`, `coverage.ts`, `apps/web/src/mastery.ts`,
`TestOut.tsx`). A unit check asks two fresh items per puzzle topic (4 to 12)
plus a lab challenge for each labs-only topic; a course final asks two items
per puzzle topic (up to 32) plus a lab challenge per labs-only topic (up to
8). Items are interleaved, with no hints and no feedback until the end; lab
challenges are graded by the lab with no preview. Pass at 80%; a failed check
can be retaken after 24 hours.

**A check only awards Mastered for what it tested.** It certifies a unit or
course only if the topics it asked cover at least 80% of the blueprint
(topics plus `planned` ones not on the site yet) and, for a final, every
unit. Otherwise it is offered as a *partial check*: a pass still counts toward
ratings and skips Section 0, but no badge. Passes store the topics they
tested and are re-judged against the course as it is now. A pass lifts a
topic to the course bar only if it was answered right at least twice with no
misses; other topics keep their earned rating. Every answer is rated like a
normal attempt and logged with the check's key, so records travel with
exported progress and misses join the review queue. Each course shows "x%
built": the share of its topics that have puzzles or lab challenges.

## Quick placement

For someone coming back to brush up (`packages/engine/src/placement.ts`). A
binary search along the subject's skills in curriculum order (grade band, then
group order): at most 8 puzzles, a clean solve moves later, anything else
earlier. Unpracticed skills before the frontier are seeded at 1,400 and
marked `placed`, which also unlocks what follows them. Placement puzzles are
rated normally; placed estimates are replaced by real ratings on first
practice. Offered on the Skills page when a subject has no practice yet, and
as a Puzzles mode any time. (Seeds aren't part of exported progress, which
carries the attempt log only.)

## Credits

Outside software and data are listed, with licenses, on the site's Credits
page (`apps/web/src/Credits.tsx`). The map outline comes from Natural Earth
(public domain) via world-atlas (ISC), and is generated by
`scripts/gen-land.mjs`. Add any new asset there.

## Deploy

Pushing to `main` builds `apps/web` and deploys it with GitHub Pages
(Settings → Pages → Source: **GitHub Actions**).

## License

- **Code** (everything outside the content folders below): [MIT](LICENSE).
- **Content**: questions, skills, courses, primers and checkpoints in
  `packages/content/` (`templates/`, `skills/`, `courses/`, `checkpoints/`):
  [CC BY-SA 4.0](LICENSE-CONTENT). Credit "AcademicBenchmark contributors"
  and share adaptations under the same licence.
- Linked readings keep their own licences (listed on the Credits page and in
  each primer); nothing from them is copied into this repository.
- "GRE" is a registered trademark of ETS; this project is not affiliated with
  or endorsed by ETS.
