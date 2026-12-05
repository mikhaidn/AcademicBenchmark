import { cad, type Measure, type Model, type RawMesh, type Vec3, type Wasm } from "@academic-benchmark/labs";
import { useEffect, useMemo, useState } from "react";
import { loadManifold } from "./wasm.ts";

export interface BuildResult {
  raw?: RawMesh;
  flags?: Uint8Array;
  measure?: Measure;
  errors: Record<string, string>;
  /** Set when the whole build failed, e.g. the geometry engine couldn't load. */
  failure?: string;
  /** Which model and orientation this result is for. */
  key?: string;
}

export function useManifold() {
  const [w, setW] = useState<Wasm>();
  const [err, setErr] = useState<string>();
  useEffect(() => {
    let live = true;
    loadManifold().then((m) => live && setW(m), (e) => live && setErr(String(e)));
    return () => {
      live = false;
    };
  }, []);
  return { w, err };
}

export const buildKey = (model: Model, orient?: Vec3, meshesKey?: string) => JSON.stringify([model, orient, meshesKey]);

/** Rebuild the part shortly after each edit, off the typing path. */
export function useBuild(w: Wasm | undefined, model: Model, opts: { orient?: Vec3; targets?: cad.Targets; meshes?: Record<string, RawMesh>; meshesKey?: string } = {}): BuildResult {
  const key = buildKey(model, opts.orient, opts.meshesKey);
  const [res, setRes] = useState<BuildResult>({ errors: {} });
  useEffect(() => {
    if (!w) return;
    const t = setTimeout(() => {
      try {
        const b = cad.build(w, model, { orient: opts.orient, meshes: opts.meshes });
        if (!b.solid) return setRes({ errors: b.errors, key });
        const raw = cad.toRaw(b.solid);
        const measure = cad.measure(w, b.solid, opts.targets);
        b.solid.delete();
        setRes({ raw, flags: cad.printStats(raw).flags, measure, errors: b.errors, key });
      } catch (e) {
        setRes({ errors: {}, failure: e instanceof Error ? e.message : String(e), key });
      }
    }, 120);
    return () => clearTimeout(t);
    // `key` covers model, orient and meshes; targets are fixed per challenge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, key]);
  return res;
}

/** Build fixed models once (targets, zones) for display as ghosts. */
export function useStatic(w: Wasm | undefined, models: Model[]): (RawMesh | undefined)[] {
  const key = JSON.stringify(models);
  return useMemo(() => {
    if (!w) return [];
    return models.map((m) => {
      const b = cad.build(w, m);
      if (!b.solid) return undefined;
      const raw = cad.toRaw(b.solid);
      b.solid.delete();
      return raw;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, key]);
}
