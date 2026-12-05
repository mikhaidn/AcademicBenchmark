import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLock, ContentError, courseSkills, crosswalkReport, curriculumProblems, fill, generate, loadContent, readLock, updateLock } from "../src/index.ts";

describe("repo content", () => {
  const pack = loadContent();

  it("is valid and matches the lockfile", () => {
    expect(pack.templates.length).toBeGreaterThan(0);
    expect(checkLock(pack, readLock())).toEqual([]);
  });

  it("gives every skill an objective, success criteria and known standards frameworks", () => {
    expect(curriculumProblems(pack.groups)).toEqual([]);
    expect(curriculumProblems([{ skills: [{ id: "x", success: [], standards: ["FOO.1"] }] }])).toEqual([
      "skill x: needs an objective",
      "skill x: needs at least 2 success criteria",
      "skill x: unknown standards framework in FOO.1",
    ]);
  });

  it("builds a crosswalk that lists tagged codes and every objective", () => {
    const md = crosswalkReport(pack.groups);
    expect(md).toContain("| HSF.TF.A.2 | Unit circle |");
    expect(md).toContain("**Chain rule:**");
  });

  it("generates deterministically from template@version + seed", () => {
    for (const { template } of pack.templates) {
      expect(generate(template, 42)).toEqual(generate(template, 42));
    }
  });

  it("varies across seeds", () => {
    for (const { template } of pack.templates) {
      if (!Object.keys(template.params).length) continue;
      const shown = (s: number) => {
        const i = generate(template, s);
        return `${i.code ?? ""}\n${i.promptLatex}`;
      };
      const prompts = new Set(Array.from({ length: 20 }, (_, s) => shown(s)));
      expect(prompts.size, template.id).toBeGreaterThan(1);
    }
  });
});

describe("courses", () => {
  const pack = loadContent();

  it("place every skill in the tree in at least one course", () => {
    const covered = new Set(pack.courses.flatMap(courseSkills));
    const missing = pack.groups.flatMap((g) => g.skills.map((s) => s.id)).filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
  });

  it("give every school and first-year course a Section 0 primer with a cited reading", () => {
    const stages = ["elementary", "middle", "high", "college-y1"];
    const missing = pack.courses.filter((c) => stages.includes(c.stage) && !c.primer?.reading.length).map((c) => c.id);
    expect(missing).toEqual([]);
  });

  it("serve pooled concept checks from a pool at least twice as large", () => {
    const thin = pack.courses.filter((c) => c.primer?.serve && c.primer.check.length < 2 * c.primer.serve).map((c) => c.id);
    expect(thin).toEqual([]);
  });

  it("span middle school to a first year of engineering", () => {
    const stages = new Set(pack.courses.map((c) => c.stage));
    for (const s of ["middle", "high", "college-y1"]) expect(stages.has(s as never)).toBe(true);
  });
});

describe("fill", () => {
  it("evaluates placeholders and keeps doubled braces literal", () => {
    expect(fill("x^{{{n-1}}}", { n: 4 })).toBe("x^{3}");
    expect(fill("\\frac{{{a}}}{{{b}}}", { a: 1, b: 2 })).toBe("\\frac{1}{2}");
  });
});

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "content-"));
  for (const d of ["skills", "checkpoints", "templates", "courses"]) mkdirSync(join(root, d));
  for (const [p, body] of Object.entries(files)) writeFileSync(join(root, p), body);
  return root;
}

const group = (skills: string) => `group: g\nname: G\nsubject: math\ngrade_band: hs\norder: 1\nskills:\n${skills}`;

describe("validation", () => {
  const problems = (root: string) => {
    try {
      loadContent(root);
      return [];
    } catch (e) {
      if (e instanceof ContentError) return e.problems;
      throw e;
    }
  };

  it("checks course skills, prereqs and cycles", () => {
    const course = (id: string, prereqs: string, skill: string) =>
      `id: ${id}\nname: ${id}\nstage: high\nequivalent: x\nsummary: x\norder: 1\nprereqs: [${prereqs}]\nunits:\n  - { name: U, skills: [${skill}] }\n`;
    const root = fixture({
      "skills/g.yaml": group("  - { id: a, name: A }\n"),
      "courses/x.yaml": course("x", "y", "a"),
      "courses/y.yaml": course("y", "x", "nope"),
      "courses/z.yaml": course("z", "missing", "a"),
    });
    const p = problems(root);
    expect(p.some((m) => /course y: U: unknown skill nope/.test(m))).toBe(true);
    expect(p.some((m) => /course z: unknown prereq missing/.test(m))).toBe(true);
    expect(p.some((m) => /course prereq cycle/.test(m))).toBe(true);
  });

  it("finds prereq cycles", () => {
    const root = fixture({
      "skills/g.yaml": group("  - { id: a, name: A, prereqs: [c] }\n  - { id: b, name: B, prereqs: [a] }\n  - { id: c, name: C, prereqs: [b] }\n"),
    });
    expect(problems(root).join()).toMatch(/prereq cycle/);
  });

  it("finds unknown references and names", () => {
    const root = fixture({
      "skills/g.yaml": group("  - { id: a, name: A, prereqs: [nope] }\n"),
      "checkpoints/c.yaml": "id: c\nname: C\nthreshold: 1500\nskills: [ghost]\n",
      "templates/t.yaml":
        "id: t\nversion: 1\nskills: [missing]\ninstruction: Do\nparams: { a: { int: [1, 2] } }\nprompt: '{a + zz}'\nanswer: { kind: number, latex: '{a}' }\n",
    });
    const p = problems(root).join("\n");
    expect(p).toMatch(/unknown prereq nope/);
    expect(p).toMatch(/unknown skill ghost/);
    expect(p).toMatch(/unknown skill missing/);
    expect(p).toMatch(/unknown name 'zz'/);
  });

  it("finds unsatisfiable constraints", () => {
    const root = fixture({
      "skills/g.yaml": group("  - { id: a, name: A }\n"),
      "templates/t.yaml":
        "id: t\nversion: 1\nskills: [a]\ninstruction: Do\nparams: { a: { int: [1, 2] } }\nconstraints: ['a > 5']\nprompt: '{a}'\nanswer: { kind: number, latex: '{a}' }\n",
    });
    expect(problems(root).join()).toMatch(/no values satisfy constraints/);
  });
});

describe("lock", () => {
  const root = fixture({
    "skills/g.yaml": group("  - { id: a, name: A }\n"),
    "templates/t.yaml": "id: t\nversion: 1\nskills: [a]\ninstruction: Do\nprompt: '1'\nanswer: { kind: number, latex: '1' }\n",
  });
  const pack = loadContent(root);
  const { lock } = updateLock(pack, {});

  it("requires new versions to be locked", () => {
    expect(checkLock(pack, {}).join()).toMatch(/not in content.lock.json/);
    expect(checkLock(pack, lock)).toEqual([]);
  });

  it("refuses edits to a locked version", () => {
    writeFileSync(join(root, "templates/t.yaml"), "id: t\nversion: 1\nskills: [a]\ninstruction: Do it\nprompt: '1'\nanswer: { kind: number, latex: '1' }\n");
    const edited = loadContent(root);
    expect(checkLock(edited, lock).join()).toMatch(/changed after it was locked/);
    expect(updateLock(edited, lock).conflicts.length).toBe(1);
  });

  it("refuses going back to an older version", () => {
    expect(checkLock(pack, { ...lock, "t@2": "x" }).join()).toMatch(/older than locked version 2/);
  });
});
