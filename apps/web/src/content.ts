import type { Calibration, ContentBundle, Pack, Skill, SkillGroup } from "@academic-benchmark/content/browser";
import raw from "./generated/content.json";

/** The bank shipped with the site, validated in CI. */
export const builtin = raw as unknown as ContentBundle;

const PACKS_KEY = "academic-benchmark:packs";

/** Question packs imported in this browser (already validated at import). */
export function loadPacks(): Pack[] {
  try {
    const p = JSON.parse(localStorage.getItem(PACKS_KEY) ?? "[]");
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}
export const savePacks = (packs: Pack[]) => localStorage.setItem(PACKS_KEY, JSON.stringify(packs));

export const packs = loadPacks();

/** Built-in bank plus imported packs. Changing packs reloads the page. */
export const content: ContentBundle = {
  groups: [...builtin.groups, ...packs.flatMap((p) => p.groups)],
  checkpoints: builtin.checkpoints,
  courses: builtin.courses ?? [],
  templates: [...builtin.templates, ...packs.flatMap((p) => p.templates.map((e) => e.template))],
};

/** Imported templates start with provisional ratings; see puzzleConfidence. */
export const importedFrom = new Map<string, string>(packs.flatMap((p) => p.templates.map((e) => [e.template.id, p.name] as const)));
export const calibrationOf = new Map<string, Calibration>(
  packs.flatMap((p) => p.templates.filter((e) => e.calibration).map((e) => [e.template.id, e.calibration!] as const)),
);

const SUBJECT_NAMES: Record<string, string> = {
  math: "Math & quant",
  verbal: "Verbal",
  science: "Science",
  social: "History & geography",
  engineering: "Engineering",
  software: "Software engineering",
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
