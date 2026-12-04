// Browser-safe entry: no node:fs, no YAML parser.
export * from "./schema.ts";
export { evaluate, namesIn, type Scope } from "./expr.ts";
export { generate, sampleValues, fill, fillVariant, tidy, rng, type Instance } from "./generate.ts";
