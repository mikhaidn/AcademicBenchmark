/**
 * Standards frameworks that skills can be tagged with. A skill's `standards`
 * codes start with one of these prefixes. Tags say a skill practises part of a
 * standard; they are not a claim that the standard is fully covered.
 */
export interface Framework {
  /** Code prefix, including the trailing dot. */
  prefix: string;
  name: string;
  /** Who it's for, in a few words. */
  scope: string;
  url: string;
}

export const FRAMEWORKS: Framework[] = [
  { prefix: "CCSS.MATH.CONTENT.", name: "Common Core State Standards for Mathematics", scope: "Grades 6-12 math", url: "https://www.thecorestandards.org/Math/" },
  { prefix: "CCSS.ELA-LITERACY.", name: "Common Core State Standards for English Language Arts", scope: "Grades 6-12 reading and language", url: "https://www.thecorestandards.org/ELA-Literacy/" },
  { prefix: "NGSS.", name: "Next Generation Science Standards", scope: "Middle and high school science; SEP = science and engineering practice", url: "https://www.nextgenscience.org/" },
  { prefix: "C3.", name: "C3 Framework for Social Studies", scope: "History, civics, economics and geography", url: "https://www.socialstudies.org/standards/c3" },
  { prefix: "CSTA.", name: "CSTA K-12 Computer Science Standards", scope: "Programming (levels 2 and 3A)", url: "https://csteachers.org/k12standards/" },
  { prefix: "ABET.", name: "ABET engineering student outcomes", scope: "College engineering (SO-1 problem solving, SO-2 design)", url: "https://www.abet.org/accreditation/accreditation-criteria/" },
];

export const frameworkOf = (code: string) => FRAMEWORKS.find((f) => code.startsWith(f.prefix));

/** The code without its framework prefix, for display: `HSF.TF.A.2`. */
export const shortCode = (code: string) => {
  const f = frameworkOf(code);
  return f ? code.slice(f.prefix.length) : code;
};

/**
 * Curriculum completeness for the built-in content: every skill states an
 * objective and success criteria, and tags only known frameworks. Packs from
 * elsewhere aren't held to this, so it isn't part of validateContent.
 */
export function curriculumProblems(groups: { skills: { id: string; objective?: string; success: string[]; standards: string[] }[] }[]): string[] {
  const problems: string[] = [];
  for (const g of groups)
    for (const s of g.skills) {
      if (!s.objective) problems.push(`skill ${s.id}: needs an objective`);
      if (s.success.length < 2) problems.push(`skill ${s.id}: needs at least 2 success criteria`);
      for (const code of s.standards) if (!frameworkOf(code)) problems.push(`skill ${s.id}: unknown standards framework in ${code}`);
    }
  return problems;
}
