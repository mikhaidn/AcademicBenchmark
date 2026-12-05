import { templateSkills } from "@academic-benchmark/content/browser";
import { reviewQueue, upcoming, type QueueInput } from "@academic-benchmark/engine";
import { content, skillIdsFor, templateById } from "./content.ts";
import type { Progress } from "./store.ts";

/** Primary skill of a puzzle template (lab ids aren't replayable, so they map to nothing). */
export const primaryOf = (id: string) => {
  const t = templateById.get(id);
  return t ? templateSkills(t)[0]!.id : undefined;
};

const playable = new Set(content.templates.flatMap((t) => templateSkills(t).map((s) => s.id)));

function input(progress: Progress, subject: string, now: number): QueueInput {
  return {
    attempts: progress.attempts,
    primaryOf,
    replayable: (id) => templateById.has(id),
    skills: new Set(skillIdsFor(subject).filter((id) => playable.has(id))),
    now,
  };
}

/** What's due in this subject now, interleaved across skills. */
export const dueFor = (progress: Progress, subject: string, now = Date.now()) => reviewQueue(input(progress, subject, now));
export const upcomingFor = (progress: Progress, subject: string, now = Date.now()) => upcoming(input(progress, subject, now));

/** "in 8 minutes", "in 3 hours", "in 2 days". */
export function inTime(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `in ${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 36) return `in ${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `in ${d} day${d === 1 ? "" : "s"}`;
}
