import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ContentBundle } from "./schema.ts";
import { ContentError, loadContent } from "./load.ts";
import { checkLock, readLock, updateLock, writeLock } from "./lock.ts";

const cmd = process.argv[2];

try {
  const pack = loadContent();
  const lock = readLock();
  if (cmd === "validate") {
    const problems = checkLock(pack, lock);
    if (problems.length) throw new ContentError(problems);
    const skills = pack.groups.reduce((n, g) => n + g.skills.length, 0);
    console.log(`ok: ${pack.groups.length} groups, ${skills} skills, ${pack.checkpoints.length} checkpoints, ${pack.courses.length} courses, ${pack.templates.length} templates`);
  } else if (cmd === "lock") {
    const { lock: next, added, conflicts } = updateLock(pack, lock);
    if (conflicts.length) throw new ContentError(conflicts);
    writeLock(next);
    console.log(added.length ? `locked: ${added.join(", ")}` : "lock is up to date");
  } else if (cmd === "bundle") {
    // Validated, lock-checked content as one JSON file for the static web app.
    const problems = checkLock(pack, lock);
    if (problems.length) throw new ContentError(problems);
    const out = process.argv[3];
    if (!out) throw new Error("usage: cli.ts bundle <out.json>");
    const bundle: ContentBundle = { groups: pack.groups, checkpoints: pack.checkpoints, templates: pack.templates.map((t) => t.template), courses: pack.courses };
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(bundle));
    console.log(`bundled ${bundle.templates.length} templates → ${out}`);
  } else {
    console.error("usage: cli.ts validate|lock|bundle <out.json>");
    process.exit(2);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
