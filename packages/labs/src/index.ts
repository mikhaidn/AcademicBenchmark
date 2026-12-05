export * from "./types.ts";
export * as graphing from "./graphing/index.ts";
export * as motion from "./motion/index.ts";
export * as motionGraphs from "./motiongraphs/index.ts";
export * as waves from "./waves/index.ts";
export * as map from "./map/index.ts";
export * as stats from "./stats/index.ts";
export { graphingLab, type GraphInstance, type GraphResponse } from "./graphing/index.ts";
export { motionLab, type MotionInstance, type MotionResponse } from "./motion/index.ts";
export { motionGraphsLab, type MotionGraphInstance, type MotionGraphResponse } from "./motiongraphs/index.ts";
export { wavesLab, type WaveInstance, type WaveResponse } from "./waves/index.ts";
export { mapLab, type MapInstance, type MapResponse } from "./map/index.ts";
export { statsLab, type StatsInstance, type StatsResponse } from "./stats/index.ts";
import { graphingLab } from "./graphing/index.ts";
import { mapLab } from "./map/index.ts";
import { motionLab } from "./motion/index.ts";
import { motionGraphsLab } from "./motiongraphs/index.ts";
import { statsLab } from "./stats/index.ts";
import { wavesLab } from "./waves/index.ts";
import type { Lab } from "./types.ts";

/** Every lab, in display order. */
export const LABS: Lab<any, any>[] = [graphingLab, wavesLab, statsLab, motionGraphsLab, motionLab, mapLab];
