import { namesIn } from "./expr.ts";
import { generate } from "./generate.ts";
import { sha256 } from "./sha256.ts";
import { templateSkills, type Checkpoint, type Course, type SkillGroup, type Template } from "./schema.ts";

/**
 * Validation shared by the repo loader (CI) and the browser (pack import).
 * No file system, no Node APIs.
 */

export class ContentError extends Error {
  constructor(public problems: string[]) {
    super(`${problems.length} content problem(s):\n- ${problems.join("\n- ")}`);
  }
}

/** Stable JSON: sorted keys, so the hash ignores key order and YAML formatting. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const keys = Object.keys(v as object).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

/** sha256 of canonical JSON. Pure JS so the browser computes the same hash as CI. */
export const hashOf = (v: unknown) => sha256(canonical(v));

export interface ValidationInput {
  groups: SkillGroup[];
  checkpoints: Checkpoint[];
  /** `file` labels problems: a path in the repo, or a pack entry in the browser. */
  templates: { template: Template; file: string }[];
  /** Course equivalents: a view over the skill tree. */
  courses?: Course[];
}

/** Cross-file checks: unique ids, references, DAG, expression names, generation. */
export function validateContent({ groups, checkpoints, templates, courses = [] }: ValidationInput): string[] {
  const problems: string[] = [];
  // Unique ids.
  const skillIds = new Map<string, string>();
  for (const g of groups)
    for (const s of g.skills) {
      if (skillIds.has(s.id)) problems.push(`skill ${s.id} is defined twice`);
      skillIds.set(s.id, g.group);
    }
  const dupe = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`${what} ${id} is defined twice`);
      seen.add(id);
    }
  };
  dupe(groups.map((g) => g.group), "group");
  dupe(checkpoints.map((c) => c.id), "checkpoint");
  dupe(templates.map((t) => t.template.id), "template");

  // References resolve.
  for (const g of groups)
    for (const s of g.skills)
      for (const p of s.prereqs) {
        if (!skillIds.has(p)) problems.push(`skill ${s.id}: unknown prereq ${p}`);
        if (p === s.id) problems.push(`skill ${s.id}: lists itself as a prereq`);
      }
  for (const c of checkpoints)
    for (const s of c.skills) if (!skillIds.has(s)) problems.push(`checkpoint ${c.id}: unknown skill ${s}`);

  // Courses: unique ids, known skills and course prereqs, acyclic prereqs.
  dupe(courses.map((c) => c.id), "course");
  const courseIds = new Set(courses.map((c) => c.id));
  for (const c of courses) {
    for (const p of c.prereqs) if (!courseIds.has(p) || p === c.id) problems.push(`course ${c.id}: unknown prereq ${p}`);
    for (const u of c.units) for (const s of u.skills) if (!skillIds.has(s)) problems.push(`course ${c.id}: ${u.name}: unknown skill ${s}`);
  }
  const courseCycle = findCycle([{ skills: courses.map((c) => ({ id: c.id, prereqs: c.prereqs })) }]);
  if (courseCycle) problems.push(`course prereq cycle: ${courseCycle.join(" -> ")}`);

  // Prereqs form a DAG.
  const cycle = findCycle(groups);
  if (cycle) problems.push(`prereq cycle: ${cycle.join(" -> ")}`);

  // Templates: skills exist, expressions only use known names, and a spread of seeds generate.
  for (const { template: t, file } of templates) {
    for (const s of templateSkills(t)) if (!skillIds.has(s.id)) problems.push(`${file}: unknown skill ${s.id}`);
    const known = new Set(Object.keys(t.params));
    const check = (expr: string, where: string) => {
      try {
        for (const n of namesIn(expr)) if (!known.has(n)) problems.push(`${file}: ${where}: unknown name '${n}'`);
      } catch (e) {
        problems.push(`${file}: ${where}: ${(e as Error).message}`);
      }
    };
    for (const [name, expr] of Object.entries(t.derived)) {
      check(expr, `derived.${name}`);
      known.add(name);
    }
    t.constraints.forEach((c, i) => check(c, `constraints.${i}`));
    const texts: [string, string][] = [
      ["instruction", t.instruction],
      ["prompt", t.prompt],
      ...(t.answer.latex ? [["answer.latex", t.answer.latex] as [string, string]] : []),
      ...(t.answer.choices ?? []).map((c, i): [string, string] => [`answer.choices.${i}`, c]),
      ...t.hints.map((h, i): [string, string] => [`hints.${i}`, h]),
      ...(t.passage ? [["passage", t.passage] as [string, string]] : []),
      ...(t.code ? [["code", t.code] as [string, string]] : []),
    ];
    const fields = t.variants ? Object.keys(t.variants[0]!) : [];
    t.variants?.forEach((row, i) => {
      const keys = Object.keys(row);
      if (keys.length !== fields.length || !fields.every((f) => f in row))
        problems.push(`${file}: variants.${i}: fields must match the first variant (${fields.join(", ")})`);
    });
    for (const [where, text] of texts) {
      for (const m of text.replaceAll("{{", "").replaceAll("}}", "").matchAll(/\{([^{}]+)\}/g)) check(m[1]!, where);
      for (const m of text.matchAll(/\[\[([a-z][a-z0-9_]*)\]\]/gi))
        if (!fields.includes(m[1]!)) problems.push(`${file}: ${where}: unknown variant field '${m[1]}'`);
    }
    try {
      const n = Math.max(50, (t.variants?.length ?? 0) * 20);
      for (let seed = 1; seed <= n; seed++) generate(t, seed);
    } catch (e) {
      problems.push(`${file}: generation failed: ${(e as Error).message}`);
    }
  }

  return problems;
}

function findCycle(groups: { skills: { id: string; prereqs: string[] }[] }[]): string[] | undefined {
  const prereqs = new Map<string, string[]>();
  for (const g of groups) for (const s of g.skills) prereqs.set(s.id, s.prereqs);
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];
  const visit = (id: string): string[] | undefined => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "visiting") return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, "visiting");
    stack.push(id);
    for (const p of prereqs.get(id) ?? []) {
      const c = visit(p);
      if (c) return c;
    }
    stack.pop();
    state.set(id, "done");
  };
  for (const id of prereqs.keys()) {
    const c = visit(id);
    if (c) return c;
  }
}
