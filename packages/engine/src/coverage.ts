/**
 * Blueprint coverage: how much of a course (or unit) a check actually tests.
 *
 * A course is its units' skills plus the `planned` topics a real course
 * covers that the site has no skills for yet. A check certifies "Mastered"
 * only when the skills it tested make up at least CERTIFY_COVERAGE of those
 * topics and touch every unit; anything less is a partial check. The same
 * measure, with "skills that have any item or lab challenge" as the tested
 * set, is the "x% built" figure shown beside each course.
 */

export const CERTIFY_COVERAGE = 0.8;

export interface BlueprintUnit {
  skills: string[];
  planned: string[];
}

export interface Coverage {
  /** Distinct skills plus planned topics. */
  topics: number;
  /** Distinct blueprint skills in the covered set. */
  covered: number;
  /** covered / topics, 0..1 (0 for an empty blueprint). */
  ratio: number;
  /** Indexes of units with no covered skill. */
  uncoveredUnits: number[];
  /** Blueprint skills not covered. */
  missing: string[];
  /** Planned topics, which no check can cover yet. */
  planned: number;
  certifies: boolean;
}

export function coverage(units: BlueprintUnit[], covered: Iterable<string>): Coverage {
  const have = new Set(covered);
  const skills = [...new Set(units.flatMap((u) => u.skills))];
  const planned = units.reduce((n, u) => n + u.planned.length, 0);
  const topics = skills.length + planned;
  const hit = skills.filter((id) => have.has(id));
  const uncoveredUnits = units.flatMap((u, i) => (u.skills.some((id) => have.has(id)) ? [] : [i]));
  const ratio = topics ? hit.length / topics : 0;
  return {
    topics,
    covered: hit.length,
    ratio,
    uncoveredUnits,
    missing: skills.filter((id) => !have.has(id)),
    planned,
    certifies: topics > 0 && ratio >= CERTIFY_COVERAGE - 1e-9 && uncoveredUnits.length === 0,
  };
}

export const pct = (ratio: number) => Math.round(100 * ratio);
