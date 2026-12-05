import type { Wasm } from "@academic-benchmark/labs";
import Module from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";

let ready: Promise<Wasm> | undefined;

/** Load Manifold's WebAssembly once, on first use of the CAD lab. */
export function loadManifold(): Promise<Wasm> {
  ready ??= Module({ locateFile: () => wasmUrl }).then((w) => {
    w.setup();
    return w;
  });
  return ready;
}
