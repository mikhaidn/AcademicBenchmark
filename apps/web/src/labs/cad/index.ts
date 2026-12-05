import type { CadInstance, CadResponse } from "@academic-benchmark/labs";
import { lazy } from "react";
import type { Workbench } from "../workbench.ts";

// three.js and the Manifold WebAssembly load only when the CAD lab opens.
export const cadBench: Workbench<CadInstance, CadResponse> = {
  initial: (i) => ({ model: i.start, orient: i.startOrient }),
  View: lazy(() => import("./CadView.tsx")),
  Sandbox: lazy(() => import("./Workshop.tsx")),
  checkLabel: (i) => (i.mode === "orient" ? "Check orientation" : "Check my part"),
};
