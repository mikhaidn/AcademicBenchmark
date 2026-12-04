import type { ContentBundle, Skill, SkillGroup } from "@academic-benchmark/content/browser";
import raw from "./generated/content.json";

export const content = raw as unknown as ContentBundle;

export const SUBJECTS = [
  { id: "math", name: "Math & quant" },
  { id: "verbal", name: "Verbal" },
] as const;
export type Subject = (typeof SUBJECTS)[number]["id"];

export const skillById = new Map<string, Skill & { group: SkillGroup }>(
  content.groups.flatMap((g) => g.skills.map((s) => [s.id, { ...s, group: g }] as const)),
);
export const groupsFor = (subject: string) =>
  content.groups.filter((g) => g.subject === subject).sort((a, b) => a.order - b.order);
export const skillIdsFor = (subject: string) => groupsFor(subject).flatMap((g) => g.skills.map((s) => s.id));
export const templateById = new Map(content.templates.map((t) => [t.id, t]));
