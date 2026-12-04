import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTENT_ROOT, type ContentPack } from "./load.ts";

/**
 * content.lock.json pins every published `template@version` to its content hash.
 * Entries are append-only: once a version is locked, its hash may never change.
 * Change a template → bump its version → `pnpm content:lock` adds the new entry.
 * Old versions stay in the lock (and the DB) so past attempts can be replayed.
 */
export type Lock = Record<string, string>;

export const LOCK_FILE = join(CONTENT_ROOT, "content.lock.json");

export function readLock(file = LOCK_FILE): Lock {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Lock) : {};
}

export const lockKey = (id: string, version: number) => `${id}@${version}`;

/** Problems where the current content breaks the lock. */
export function checkLock(pack: ContentPack, lock: Lock): string[] {
  const problems: string[] = [];
  for (const { template: t, hash, file } of pack.templates) {
    const key = lockKey(t.id, t.version);
    const locked = lock[key];
    if (locked === undefined) problems.push(`${file}: ${key} is not in content.lock.json (run pnpm content:lock)`);
    else if (locked !== hash) problems.push(`${file}: ${key} changed after it was locked. Bump its version instead.`);
    const newer = Object.keys(lock)
      .filter((k) => k.startsWith(`${t.id}@`))
      .map((k) => Number(k.slice(t.id.length + 1)))
      .filter((v) => v > t.version);
    if (newer.length) problems.push(`${file}: ${key} is older than locked version ${Math.max(...newer)}`);
  }
  return problems;
}

/** Add entries for new versions. Never rewrites an existing entry. */
export function updateLock(pack: ContentPack, lock: Lock): { lock: Lock; added: string[]; conflicts: string[] } {
  const next = { ...lock };
  const added: string[] = [];
  const conflicts: string[] = [];
  for (const { template: t, hash, file } of pack.templates) {
    const key = lockKey(t.id, t.version);
    if (next[key] === undefined) {
      next[key] = hash;
      added.push(key);
    } else if (next[key] !== hash) {
      conflicts.push(`${file}: ${key} changed after it was locked. Bump its version instead.`);
    }
  }
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
  return { lock: sorted, added, conflicts };
}

export function writeLock(lock: Lock, file = LOCK_FILE) {
  writeFileSync(file, JSON.stringify(lock, null, 2) + "\n");
}
