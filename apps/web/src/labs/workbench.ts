import type { Feedback, Reasoning } from "@academic-benchmark/labs";
import type { ComponentType } from "react";
import { graphingBench } from "./GraphingBench.tsx";

export interface BenchProps<I, R> {
  instance: I;
  response: R;
  onChange: (r: R) => void;
  /** Set once the attempt is graded: lock inputs and reveal the answer. */
  feedback?: Feedback;
}

/** The interactive surface for one kind of lab. A physics or code lab adds one here. */
export interface Workbench<I, R> {
  initial: (instance: I) => R;
  View: ComponentType<BenchProps<I, R>>;
}

export const WORKBENCHES: Partial<Record<Reasoning, Workbench<any, any>>> = {
  graphical: graphingBench,
};
