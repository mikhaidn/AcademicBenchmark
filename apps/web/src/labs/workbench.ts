import type { Feedback, Lab } from "@academic-benchmark/labs";
import type { ComponentType } from "react";
import { experimentBench } from "./ExperimentBench.tsx";
import { graphingBench } from "./GraphingBench.tsx";
import { mapBench } from "./MapBench.tsx";
import { motionGraphsBench } from "./MotionGraphsBench.tsx";
import { statsBench } from "./StatsBench.tsx";
import { predictBench } from "./predict/PredictBench.tsx";
import { wavesBench } from "./WavesBench.tsx";
import { cadBench } from "./cad/index.ts";

export interface BenchProps<I, R> {
  instance: I;
  response: R;
  onChange: (r: R) => void;
  /** Set once the attempt is graded: lock inputs and reveal the answer. */
  feedback?: Feedback;
  /** The student paid (like a hint) to see their own result before committing. */
  preview: boolean;
}

/** The interactive surface for one kind of lab. A code or verbal lab adds one here. */
export interface Workbench<I, R> {
  initial: (instance: I) => R;
  View: ComponentType<BenchProps<I, R>>;
  /** Label for the commit button, e.g. "Launch". */
  checkLabel?: (instance: I) => string;
  /**
   * Rated challenges hide the student's result until they commit, so a rating
   * can't be earned by nudging a slider until it lines up. When this returns
   * true the shell offers "show mine", charged like a hint.
   */
  previewable?: (instance: I) => boolean;
  /** An unrated free-play space for the lab, e.g. the CAD workshop. */
  Sandbox?: ComponentType<{ onClose: () => void }>;
}

/** Keyed by a lab's `bench`, or else its reasoning kind. */
export const WORKBENCHES: Record<string, Workbench<any, any> | undefined> = {
  graphical: graphingBench,
  experimental: experimentBench,
  "motion-graphs": motionGraphsBench,
  waves: wavesBench,
  map: mapBench,
  stats: statsBench,
  predict: predictBench,
  cad: cadBench,
};

export const benchFor = (lab: Pick<Lab, "bench" | "reasoning">) => WORKBENCHES[lab.bench ?? lab.reasoning];
