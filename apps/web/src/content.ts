import type { ContentBundle, Skill, SkillGroup } from "@academic-benchmark/content/browser";
import raw from "./generated/content.json";

export const content = raw as unknown as ContentBundle;

const SUBJECT_NAMES: Record<string, string> = {
  math: "Math & quant",
  verbal: "Verbal",
  science: "Science",
  social: "History & geography",
};

/** Subjects in content order, so adding a subject is a content change only. */
export const SUBJECTS = [...new Set([...content.groups].sort((a, b) => a.order - b.order).map((g) => g.subject))].map((id) => ({
  id,
  name: SUBJECT_NAMES[id] ?? id[0]!.toUpperCase() + id.slice(1),
}));
export type Subject = string;

export const skillById = new Map<string, Skill & { group: SkillGroup }>(
  content.groups.flatMap((g) => g.skills.map((s) => [s.id, { ...s, group: g }] as const)),
);
export const groupsFor = (subject: string) =>
  content.groups.filter((g) => g.subject === subject).sort((a, b) => a.order - b.order);
export const skillIdsFor = (subject: string) => groupsFor(subject).flatMap((g) => g.skills.map((s) => s.id));
export const templateById = new Map(content.templates.map((t) => [t.id, t]));
