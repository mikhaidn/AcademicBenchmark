export * from "./types.ts";
export * as graphing from "./graphing/index.ts";
export * as motion from "./motion/index.ts";
export { graphingLab, type GraphInstance, type GraphResponse } from "./graphing/index.ts";
export { motionLab, type MotionInstance, type MotionResponse } from "./motion/index.ts";
import { graphingLab } from "./graphing/index.ts";
import { motionLab } from "./motion/index.ts";
import type { Lab } from "./types.ts";

/** Every lab, in display order. Add verbal or code labs here. */
export const LABS: Lab<any, any>[] = [graphingLab, motionLab];
