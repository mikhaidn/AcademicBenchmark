// Browser-safe entry: no node:fs, no YAML parser.
export * from "./schema.ts";
export { evaluate, namesIn, type Scope } from "./expr.ts";
export { generate, sampleValues, fill, fillVariant, tidy, rng, type Instance } from "./generate.ts";
export { canonical, hashOf, validateContent, ContentError, type ValidationInput } from "./validate.ts";
export { sha256 } from "./sha256.ts";
export { importPack, makePack, PACK_FORMAT, Calibration, type Pack, type PackEntry, type ImportResult } from "./pack.ts";
export { bankDepth, depthReport, distinctInstances, MIN_TEMPLATES, MIN_INSTANCES, type SkillDepth } from "./depth.ts";
export { FRAMEWORKS, frameworkOf, shortCode, curriculumProblems, type Framework } from "./standards.ts";
export { crosswalkReport } from "./crosswalk.ts";
