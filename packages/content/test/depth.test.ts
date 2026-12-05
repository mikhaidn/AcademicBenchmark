import { describe, expect, it } from "vitest";
import { bankDepth, distinctInstances, generate, Template } from "../src/index.ts";

const t = Template.parse({
  id: "t.add",
  version: 1,
  skills: ["s.add"],
  instruction: "Add",
  params: { a: { int: [1, 3] }, b: { int: [1, 2] } },
  prompt: "{a} + {b}",
  answer: { kind: "number", latex: "{a+b}" },
  solution: ["Add $\\,{a}$ and ${b}$ to get ${a+b}$."],
});

const mc = Template.parse({
  id: "t.mc",
  version: 1,
  skills: ["s.add"],
  instruction: "Pick",
  prompt: "2 + 2",
  answer: { kind: "choice", choices: ["4", "22", "5"], feedback: ["Right.", "That joins the digits.", "Off by one."] },
});

describe("worked solutions and choice feedback", () => {
  it("fills solution steps and keeps feedback aligned with shuffled choices", () => {
    expect(generate(t, 1).solution![0]).toMatch(/to get \$\d\$/);
    for (let seed = 1; seed < 20; seed++) {
      const i = generate(mc, seed);
      expect(i.choiceFeedback![i.choices!.indexOf("22")]).toBe("That joins the digits.");
      expect(i.choiceFeedback![i.correctIndex!]).toBe("Right.");
    }
  });

  it("rejects feedback that doesn't match the choices", () => {
    expect(() => Template.parse({ ...mc, answer: { ...mc.answer, feedback: ["only one"] } })).toThrow();
  });
});

describe("bank depth", () => {
  it("counts distinct instances and templates per skill", () => {
    expect(distinctInstances(t)).toBe(6);
    const [row] = bankDepth([t, mc], ["s.add"]);
    expect(row).toMatchObject({ templates: 2, instances: 7, solved: 1, deep: false });
  });
});
