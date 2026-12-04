import { z } from "zod";
import { Id, SkillGroup, Template, type ContentBundle } from "./schema.ts";
import { canonical, hashOf, validateContent } from "./validate.ts";

/**
 * A question pack: templates (and any new skills they need) in a portable
 * JSON file. Packs carry no student data. Calibration is optional metadata,
 * kept outside the content hash because it changes as people practise.
 */
export const PACK_FORMAT = "academic-benchmark/pack";

export const Calibration = z.object({
  /** Puzzle rating learned from attempts. */
  rating: z.number().min(100).max(3500),
  /** How many attempts that rating is based on. */
  attempts: z.number().int().min(0),
});
export type Calibration = z.infer<typeof Calibration>;

const PackEnvelope = z.object({
  format: z.literal(PACK_FORMAT),
  version: z.literal(1),
  id: Id,
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  exported_at: z.string().optional(),
  groups: z.array(z.unknown()).default([]),
  templates: z
    .array(z.object({ hash: z.string().optional(), template: z.unknown(), calibration: z.unknown().optional() }))
    .min(1)
    .max(2000),
});

export interface PackEntry {
  template: Template;
  hash: string;
  calibration?: Calibration;
}

export interface Pack {
  format: typeof PACK_FORMAT;
  version: 1;
  id: string;
  name: string;
  description?: string;
  exported_at?: string;
  groups: SkillGroup[];
  templates: PackEntry[];
}

export interface ImportResult {
  /** Present only when there are no problems. */
  pack?: Pack;
  /** Templates the bank already has, byte for byte (same id and hash). */
  duplicates: string[];
  /** Templates and groups that would be added. */
  added: { templates: string[]; groups: string[] };
  problems: string[];
}

export function makePack(opts: {
  id: string;
  name: string;
  description?: string;
  templates: Template[];
  groups?: SkillGroup[];
  calibration?: Record<string, Calibration | undefined>;
}): Pack {
  return {
    format: PACK_FORMAT,
    version: 1,
    id: opts.id,
    name: opts.name,
    ...(opts.description ? { description: opts.description } : {}),
    exported_at: new Date().toISOString(),
    groups: opts.groups ?? [],
    templates: opts.templates.map((t) => {
      const cal = opts.calibration?.[t.id];
      return { hash: hashOf(t), template: t, ...(cal ? { calibration: cal } : {}) };
    }),
  };
}

/**
 * Parse and fully validate a pack against the bank it would join. Nothing is
 * accepted unless everything checks out: schema, hashes, id collisions, skill
 * references, the prereq DAG, expressions, and 50+ sample generations each.
 */
export function importPack(raw: unknown, bank: ContentBundle): ImportResult {
  const problems: string[] = [];
  const result: ImportResult = { duplicates: [], added: { templates: [], groups: [] }, problems };

  const env = PackEnvelope.safeParse(raw);
  if (!env.success) {
    for (const i of env.error.issues) problems.push(`pack: ${i.path.join(".") || "(root)"}: ${i.message}`);
    return result;
  }
  const label = env.data.id;

  const groups: SkillGroup[] = [];
  env.data.groups.forEach((g, i) => {
    const r = SkillGroup.safeParse(g);
    if (!r.success) for (const issue of r.error.issues) problems.push(`${label}: groups.${i}.${issue.path.join(".")}: ${issue.message}`);
    else groups.push(r.data);
  });

  const bankGroups = new Map(bank.groups.map((g) => [g.group, g]));
  const bankSkills = new Set(bank.groups.flatMap((g) => g.skills.map((s) => s.id)));
  const newGroups: SkillGroup[] = [];
  for (const g of groups) {
    const existing = bankGroups.get(g.group);
    if (existing) {
      if (canonical(existing) !== canonical(g)) problems.push(`${label}: group ${g.group} already exists with different contents`);
      continue;
    }
    for (const s of g.skills) if (bankSkills.has(s.id)) problems.push(`${label}: skill ${s.id} already exists in group ${g.group}'s place`);
    newGroups.push(g);
  }

  const bankTemplates = new Map(bank.templates.map((t) => [t.id, hashOf(t)]));
  const entries: PackEntry[] = [];
  env.data.templates.forEach((e, i) => {
    const r = Template.safeParse(e.template);
    if (!r.success) {
      for (const issue of r.error.issues) problems.push(`${label}: templates.${i}.${issue.path.join(".")}: ${issue.message}`);
      return;
    }
    const t = r.data;
    const hash = hashOf(t);
    if (e.hash && e.hash !== hash) problems.push(`${label}: ${t.id}@${t.version} does not match its hash (edited after export?)`);
    const existing = bankTemplates.get(t.id);
    if (existing === hash) {
      result.duplicates.push(t.id);
      return;
    }
    if (existing) {
      problems.push(`${label}: ${t.id} is already in the bank with different content. Give it a new id.`);
      return;
    }
    let calibration: Calibration | undefined;
    if (e.calibration !== undefined) {
      const c = Calibration.safeParse(e.calibration);
      if (c.success) calibration = c.data;
      else problems.push(`${label}: ${t.id}: invalid calibration`);
    }
    entries.push({ template: t, hash, ...(calibration ? { calibration } : {}) });
  });

  problems.push(
    ...validateContent({
      groups: [...bank.groups, ...newGroups],
      checkpoints: [],
      templates: entries.map((e) => ({ template: e.template, file: `${label}: ${e.template.id}` })),
    }),
  );

  result.added = { templates: entries.map((e) => e.template.id), groups: newGroups.map((g) => g.group) };
  if (!problems.length)
    result.pack = {
      format: PACK_FORMAT,
      version: 1,
      id: env.data.id,
      name: env.data.name,
      ...(env.data.description ? { description: env.data.description } : {}),
      ...(env.data.exported_at ? { exported_at: env.data.exported_at } : {}),
      groups: newGroups,
      templates: entries,
    };
  return result;
}
