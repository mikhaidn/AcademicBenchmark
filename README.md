# AcademicBenchmark

Adaptive K-12 practice built like chess puzzles: every skill has its own rating,
every puzzle has a rating, and checkpoints ("hold 1,500 in each topic") give a
soft readiness check.

## Layout

| Path | What |
| --- | --- |
| `packages/content` | The question bank as code: skill tree, checkpoints, puzzle templates (YAML), schema validation, seeded generator, version lockfile. |
| `packages/db` | Postgres schema (plain SQL migrations), migrate and seed scripts. |
| `docs/architecture.md` | The decisions that matter, and why. |

## Getting started

```sh
pnpm install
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
- **Versions are immutable.** After `pnpm content:lock`, a `template@version`
  is pinned to its content hash in `content.lock.json`. To change a template,
  bump `version` and lock again. CI fails if a locked version changes.
