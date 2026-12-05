import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hashOf, importPack, loadContent, makePack } from "../src/index.ts";
import { sha256 } from "../src/sha256.ts";
import { createHash } from "node:crypto";

const pack = loadContent();
const bank = { groups: pack.groups, checkpoints: pack.checkpoints, templates: pack.templates.map((t) => t.template), courses: pack.courses };
const sample = JSON.parse(readFileSync(new URL("../../../examples/packs/statistics-starter.questions.json", import.meta.url), "utf8"));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("sha256", () => {
  it("matches node:crypto, so browser and CI hashes agree", () => {
    for (const s of ["", "abc", "x".repeat(55), "x".repeat(64), "∑ é 😀".repeat(40)])
      expect(sha256(s)).toBe(createHash("sha256").update(s).digest("hex"));
  });
});

describe("importPack", () => {
  it("accepts the example pack with its new skills", () => {
    const r = importPack(sample, bank);
    expect(r.problems).toEqual([]);
    expect(r.added).toEqual({ templates: ["stats.median-five", "stats.range"], groups: ["statistics"] });
    expect(r.pack!.templates[0]!.calibration).toEqual({ rating: 1180, attempts: 40 });
  });

  it("round-trips an export of built-in templates as duplicates", () => {
    const out = makePack({ id: "calc", name: "Calc", templates: bank.templates.slice(0, 5) });
    const r = importPack(JSON.parse(JSON.stringify(out)), bank);
    expect(r.problems).toEqual([]);
    expect(r.duplicates.length).toBe(5);
    expect(r.pack!.templates).toEqual([]);
  });

  it("rejects an id that collides with different content", () => {
    const t = clone(bank.templates[0]!);
    t.instruction = "Changed";
    const r = importPack(makePack({ id: "x", name: "X", templates: [t] }), bank);
    expect(r.problems.join()).toMatch(/already in the bank with different content/);
  });

  it("rejects a template edited after export", () => {
    const p = clone(sample);
    p.templates[0].hash = hashOf(p.templates[0].template);
    p.templates[0].template.rating = 1999;
    expect(importPack(p, bank).problems.join()).toMatch(/does not match its hash/);
  });

  it("rejects unknown skills, bad expressions and unsafe names", () => {
    const p = clone(sample);
    p.templates[1].template.skills = ["nope.skill"];
    p.templates[0].template.answer.latex = "{constructor(1)}";
    const problems = importPack(p, bank).problems.join("\n");
    expect(problems).toMatch(/unknown skill nope.skill/);
    expect(problems).toMatch(/Unknown function 'constructor'/);
  });

  it("rejects groups that would clash with built-in skills", () => {
    const p = clone(sample);
    p.groups[0].skills[0].id = "quant.averages";
    expect(importPack(p, bank).problems.join()).toMatch(/already exists/);
  });

  it("rejects non-packs", () => {
    expect(importPack({ hello: 1 }, bank).problems.length).toBeGreaterThan(0);
  });
});
