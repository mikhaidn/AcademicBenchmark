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
    console.log(`ok: ${pack.groups.length} groups, ${skills} skills, ${pack.checkpoints.length} checkpoints, ${pack.templates.length} templates`);
  } else if (cmd === "lock") {
    const { lock: next, added, conflicts } = updateLock(pack, lock);
    if (conflicts.length) throw new ContentError(conflicts);
    writeLock(next);
    console.log(added.length ? `locked: ${added.join(", ")}` : "lock is up to date");
  } else {
    console.error("usage: cli.ts validate|lock");
    process.exit(2);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
