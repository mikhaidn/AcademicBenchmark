import { checkLock, ContentError, readLock, templateSkills, type ContentPack } from "@academic-benchmark/content";
import type { Sql } from "./index.ts";

/**
 * Upsert a validated content pack. Idempotent. Template versions are insert-only:
 * an existing (id, version) with a different hash is an error, never an update.
 * Versions missing from the pack are retired, not deleted, so attempts keep resolving.
 */
export async function seed(sql: Sql, pack: ContentPack, lock = readLock()): Promise<{ inserted: string[] }> {
  const lockProblems = checkLock(pack, lock);
  if (lockProblems.length) throw new ContentError(lockProblems);
  const inserted: string[] = [];

  await sql.begin(async (tx) => {
    for (const g of pack.groups) {
      await tx`INSERT INTO skill_groups (id, name, subject, grade_band, sort_order)
        VALUES (${g.group}, ${g.name}, ${g.subject}, ${g.grade_band}, ${g.order})
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, subject = EXCLUDED.subject,
          grade_band = EXCLUDED.grade_band, sort_order = EXCLUDED.sort_order`;
      for (const [i, s] of g.skills.entries()) {
        await tx`INSERT INTO skills (id, group_id, name, description, standards, sort_order)
          VALUES (${s.id}, ${g.group}, ${s.name}, ${s.description ?? null}, ${s.standards}, ${i})
          ON CONFLICT (id) DO UPDATE SET group_id = EXCLUDED.group_id, name = EXCLUDED.name,
            description = EXCLUDED.description, standards = EXCLUDED.standards, sort_order = EXCLUDED.sort_order`;
      }
    }

    // Prereqs: replace wholesale; content is the source of truth.
    await tx`DELETE FROM skill_prereqs`;
    for (const g of pack.groups)
      for (const s of g.skills)
        for (const p of s.prereqs) await tx`INSERT INTO skill_prereqs (skill_id, prereq_id) VALUES (${s.id}, ${p})`;

    for (const c of pack.checkpoints) {
      await tx`INSERT INTO checkpoints (id, name, description, threshold)
        VALUES (${c.id}, ${c.name}, ${c.description ?? null}, ${c.threshold})
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, threshold = EXCLUDED.threshold`;
      await tx`DELETE FROM checkpoint_skills WHERE checkpoint_id = ${c.id}`;
      for (const s of c.skills) await tx`INSERT INTO checkpoint_skills (checkpoint_id, skill_id) VALUES (${c.id}, ${s})`;
    }

    // Courses: upsert, so runtime rows that reference them (primer reads) survive a reseed.
    // Units and prereqs are content only and are replaced wholesale.
    await tx`DELETE FROM course_prereqs`;
    for (const [i, c] of pack.courses.entries()) {
      await tx`INSERT INTO courses (id, name, stage, equivalent, summary, threshold, sort_order, primer)
        VALUES (${c.id}, ${c.name}, ${c.stage}, ${c.equivalent}, ${c.summary}, ${c.threshold}, ${i}, ${c.primer ? tx.json(c.primer as never) : null})
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, stage = EXCLUDED.stage, equivalent = EXCLUDED.equivalent,
          summary = EXCLUDED.summary, threshold = EXCLUDED.threshold, sort_order = EXCLUDED.sort_order, primer = EXCLUDED.primer`;
      await tx`DELETE FROM course_units WHERE course_id = ${c.id}`;
      for (const [pos, u] of c.units.entries()) {
        await tx`INSERT INTO course_units (course_id, position, name, labs, planned)
          VALUES (${c.id}, ${pos}, ${u.name}, ${u.labs}, ${u.planned})`;
        for (const s of new Set(u.skills))
          await tx`INSERT INTO course_unit_skills (course_id, position, skill_id) VALUES (${c.id}, ${pos}, ${s})`;
      }
    }
    await tx`DELETE FROM courses WHERE NOT (id = ANY(${pack.courses.map((c) => c.id)}))`;
    for (const c of pack.courses)
      for (const p of c.prereqs) await tx`INSERT INTO course_prereqs (course_id, prereq_id) VALUES (${c.id}, ${p})`;

    for (const { template: t, hash } of pack.templates) {
      const [existing] = await tx<{ content_hash: string }[]>`
        SELECT content_hash FROM template_versions WHERE template_id = ${t.id} AND version = ${t.version}`;
      if (existing) {
        if (existing.content_hash !== hash)
          throw new Error(`${t.id}@${t.version} is already published with a different hash`);
        continue;
      }
      await tx`INSERT INTO template_versions (template_id, version, content_hash, body)
        VALUES (${t.id}, ${t.version}, ${hash}, ${tx.json(t as never)})`;
      for (const [i, s] of templateSkills(t).entries())
        await tx`INSERT INTO template_skills (template_id, version, skill_id, weight, sort_order)
          VALUES (${t.id}, ${t.version}, ${s.id}, ${s.weight}, ${i})`;
      await tx`INSERT INTO template_ratings (template_id, rating) VALUES (${t.id}, ${t.rating})
        ON CONFLICT (template_id) DO NOTHING`;
      inserted.push(`${t.id}@${t.version}`);
    }

    // Retire versions that are no longer current in the content repo.
    const live = pack.templates.map((l) => `${l.template.id}@${l.template.version}`);
    await tx`UPDATE template_versions SET retired_at = now()
      WHERE retired_at IS NULL AND NOT (template_id || '@' || version = ANY(${live}))`;
  });

  return { inserted };
}
