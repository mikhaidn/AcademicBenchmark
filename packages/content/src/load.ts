import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { namesIn } from "./expr.ts";
import { generate } from "./generate.ts";
import { Checkpoint, SkillGroup, Template, templateSkills } from "./schema.ts";

export const CONTENT_ROOT = fileURLToPath(new URL("..", import.meta.url));

export interface LoadedTemplate {
  template: Template;
  file: string;
  /** sha256 of the canonical JSON of the parsed template. */
  hash: string;
}

export interface ContentPack {
  groups: SkillGroup[];
  checkpoints: Checkpoint[];
  templates: LoadedTemplate[];
}

export class ContentError extends Error {
  constructor(public problems: string[]) {
    super(`${problems.length} content problem(s):\n- ${problems.join("\n- ")}`);
  }
}

function yamlFiles(dir: string): string[] {
  let out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(yamlFiles(p));
    else if (/\.ya?ml$/.test(name)) out.push(p);
  }
  return out;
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

export const hashOf = (v: unknown) => createHash("sha256").update(canonical(v)).digest("hex");


function parseFile<T>(schema: z.ZodType<T>, file: string, root: string, problems: string[]): T | undefined {
  const rel = relative(root, file);
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (e) {
    problems.push(`${rel}: invalid YAML: ${(e as Error).message}`);
    return undefined;
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    for (const issue of r.error.issues) problems.push(`${rel}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    return undefined;
  }
  return r.data;
}

/** Load and fully validate every content file. Throws ContentError listing all problems. */
export function loadContent(root = CONTENT_ROOT): ContentPack {
  const problems: string[] = [];
  const groups = yamlFiles(join(root, "skills"))
    .map((f) => parseFile(SkillGroup, f, root, problems))
    .filter((g): g is SkillGroup => !!g);
  const checkpoints = yamlFiles(join(root, "checkpoints"))
    .map((f) => parseFile(Checkpoint, f, root, problems))
    .filter((c): c is Checkpoint => !!c);
  const templates: LoadedTemplate[] = [];
  for (const file of yamlFiles(join(root, "templates"))) {
    const t = parseFile(Template, file, root, problems);
    if (t) templates.push({ template: t, file: relative(root, file), hash: hashOf(t) });
  }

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

  if (problems.length) throw new ContentError(problems);
  return { groups, checkpoints, templates };
}

function findCycle(groups: SkillGroup[]): string[] | undefined {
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
