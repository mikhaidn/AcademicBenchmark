import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { Checkpoint, Course, CourseStage, SkillGroup, Template } from "./schema.ts";
import { ContentError, hashOf, validateContent } from "./validate.ts";

export { canonical, ContentError, hashOf } from "./validate.ts";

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
  courses: Course[];
}

function yamlFiles(dir: string): string[] {
  let out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(yamlFiles(p));
    else if (/\.ya?ml$/.test(name)) out.push(p);
  }
  return out;
}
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
  const courses = yamlFiles(join(root, "courses"))
    .map((f) => parseFile(Course, f, root, problems))
    .filter((c): c is Course => !!c)
    .sort((a, b) => CourseStage.options.indexOf(a.stage) - CourseStage.options.indexOf(b.stage) || a.order - b.order);
  const templates: LoadedTemplate[] = [];
  for (const file of yamlFiles(join(root, "templates"))) {
    const t = parseFile(Template, file, root, problems);
    if (t) templates.push({ template: t, file: relative(root, file), hash: hashOf(t) });
  }

  problems.push(...validateContent({ groups, checkpoints, templates, courses }));
  if (problems.length) throw new ContentError(problems);
  return { groups, checkpoints, templates, courses };
}
