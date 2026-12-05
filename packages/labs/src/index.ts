export * from "./types.ts";
export * as graphing from "./graphing/index.ts";
export { graphingLab, type GraphInstance, type GraphResponse } from "./graphing/index.ts";
import { graphingLab } from "./graphing/index.ts";
import type { Lab } from "./types.ts";

/** Every lab, in display order. Add physics, verbal or code labs here. */
export const LABS: Lab<any, any>[] = [graphingLab];
