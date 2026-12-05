import { loadContent, readLock } from "@academic-benchmark/content";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, migrate, seed, type Sql } from "../src/index.ts";

// Runs against a throwaway database: set TEST_DATABASE_URL (it is wiped).
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("schema + seed", () => {
  let sql: Sql;
  const pack = loadContent();

  beforeAll(async () => {
    sql = connect(url);
    await sql`DROP SCHEMA public CASCADE`;
    await sql`CREATE SCHEMA public`;
    await migrate(sql);
  });
  afterAll(() => sql?.end());

  it("migrations are idempotent", async () => {
    expect(await migrate(sql)).toEqual([]);
  });

  it("seeds content, and reseeding is a no-op", async () => {
    const first = await seed(sql, pack);
    expect(first.inserted.length).toBe(pack.templates.length);
    expect((await seed(sql, pack)).inserted).toEqual([]);
    const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM skills`;
    expect(row!.n).toBe(pack.groups.reduce((a, g) => a + g.skills.length, 0));
  });

  it("walks the prereq DAG with a recursive query", async () => {
    const rows = await sql<{ id: string }[]>`
      WITH RECURSIVE up(id) AS (
        SELECT prereq_id FROM skill_prereqs WHERE skill_id = 'calc1.chain-rule'
        UNION SELECT p.prereq_id FROM skill_prereqs p JOIN up ON p.skill_id = up.id)
      SELECT id FROM up ORDER BY id`;
    const ids = rows.map((r) => r.id);
    expect(ids).toContain("calc1.power-rule");
    expect(ids).toContain("pre.integer-ops");
  });

  it("refuses to republish a locked version with different content", async () => {
    const [first] = pack.templates;
    const tampered = { ...pack, templates: [{ ...first!, hash: "tampered" }, ...pack.templates.slice(1)] };
    const lock = { ...readLock(), [`${first!.template.id}@${first!.template.version}`]: "tampered" };
    await expect(seed(sql, tampered, lock)).rejects.toThrow(/different hash/);
  });

  it("records attempts pinned to a version and reports checkpoint progress", async () => {
    const [student] = await sql<{ id: string }[]>`INSERT INTO students (display_name) VALUES ('Test') RETURNING id`;
    const t = pack.templates.find((l) => l.template.id === "calc1.chain-rule-sin-poly")!.template;
    const [attempt] = await sql<{ id: string }[]>`
      INSERT INTO attempts (student_id, template_id, template_version, seed, correct, submitted_at)
      VALUES (${student!.id}, ${t.id}, ${t.version}, 123, true, now()) RETURNING id`;
    await sql`INSERT INTO skill_ratings (student_id, skill_id, rating, solved, attempted)
      VALUES (${student!.id}, 'calc1.chain-rule', 1508, 1, 1), (${student!.id}, 'trig.vectors-2d', 1520, 1, 1),
             (${student!.id}, 'calc2.series', 1210, 1, 1)`;
    await sql`INSERT INTO rating_events (attempt_id, student_id, skill_id, before, after)
      VALUES (${attempt!.id}, ${student!.id}, 'calc1.chain-rule', 1499, 1508)`;
    const [p] = await sql<{ total: number; met: number }[]>`
      SELECT total::int, met::int FROM checkpoint_progress
      WHERE student_id = ${student!.id} AND checkpoint_id = 'calc3-ready'`;
    expect(p).toEqual({ total: 5, met: 2 });

    // Courses read the same per-skill ratings. Calculus II covers calc2.series (1210, below the bar).
    const calc2 = pack.courses.find((c) => c.id === "calculus-2")!;
    const [cp] = await sql<{ total: number; met: number }[]>`
      SELECT total::int, met::int FROM course_progress
      WHERE student_id = ${student!.id} AND course_id = 'calculus-2'`;
    expect(cp).toEqual({ total: new Set(calc2.units.flatMap((u) => u.skills)).size, met: 0 });
    const [prereqs] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM course_prereqs WHERE course_id = 'circuits'`;
    expect(prereqs!.n).toBeGreaterThan(0);

    // Primer reads are runtime data and survive a reseed.
    await sql`INSERT INTO course_primer_reads (student_id, course_id) VALUES (${student!.id}, 'statics')`;
    await seed(sql, pack);
    const [reads] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM course_primer_reads`;
    expect(reads!.n).toBe(1);
    const [primer] = await sql<{ p: { reading: unknown[] } }[]>`SELECT primer AS p FROM courses WHERE id = 'statics'`;
    expect(primer!.p.reading.length).toBeGreaterThan(0);

    await expect(
      sql`INSERT INTO attempts (student_id, template_id, template_version, seed)
          VALUES (${student!.id}, ${t.id}, 999, 1)`,
    ).rejects.toThrow(/foreign key/);
  });
});
