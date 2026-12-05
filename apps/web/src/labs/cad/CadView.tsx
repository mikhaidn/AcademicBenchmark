import type { CadInstance, CadResponse, Vec3 } from "@academic-benchmark/labs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Euler, Matrix4, Vector3 } from "three";
import type { BenchProps } from "../workbench.ts";
import { FeatureEditor } from "./FeatureEditor.tsx";
import { featureHandles } from "./handles.ts";
import { ExportBar, Measurements } from "./Panels.tsx";
import { buildKey, useBuild, useManifold, useStatic } from "./useBuild.ts";
import { Viewport, type Ghost } from "./Viewport.tsx";

/**
 * Turn the part 90° about a world axis. Orientation is stored as Manifold's
 * Euler angles (about X, then Y, then Z), which is three.js order "ZYX".
 */
export function turn(o: Vec3, axis: 0 | 1 | 2, deg: number): Vec3 {
  const d = Math.PI / 180;
  const cur = new Matrix4().makeRotationFromEuler(new Euler(o[0] * d, o[1] * d, o[2] * d, "ZYX"));
  const ax = new Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
  const next = new Matrix4().makeRotationAxis(ax, deg * d).multiply(cur);
  const e = new Euler().setFromRotationMatrix(next, "ZYX");
  const norm = (r: number) => ((Math.round(r / d) % 360) + 360) % 360;
  return [norm(e.x), norm(e.y), norm(e.z)];
}

export default function CadView({ instance, response, onChange, feedback }: BenchProps<CadInstance, CadResponse>) {
  const { w, err } = useManifold();
  const locked = !!feedback;
  const orientMode = instance.mode === "orient";
  const built = useBuild(w, response.model, { orient: response.orient, targets: instance.targets });
  const [showOverhang, setShowOverhang] = useState(orientMode);
  const [showTarget, setShowTarget] = useState(false);
  useEffect(() => {
    setShowOverhang(orientMode);
    setShowTarget(false);
  }, [instance, orientMode]);

  // Hand the measurement to the shell, so Check grades exactly what's on screen.
  useEffect(() => {
    if (locked || built.key !== buildKey(response.model, response.orient) || built.measure === response.measure) return;
    onChange({ model: response.model, orient: response.orient, measure: built.measure });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  const check = instance.check;
  const zoneModels = useMemo(() => [...(instance.targets.reference ? [instance.targets.reference] : []), ...(instance.targets.keepOut ?? []), ...(instance.targets.keepIn ?? [])], [instance]);
  const zones = useStatic(w, zoneModels);
  const ghosts = useMemo(() => {
    const g: Ghost[] = [];
    let i = 0;
    if (instance.targets.reference) {
      const ref = zones[i++];
      if (ref && (showTarget || locked)) g.push({ mesh: ref, color: "#1e7b45", label: "Target part" });
    }
    (instance.targets.keepOut ?? []).forEach((_, k) => {
      const z = zones[i++];
      if (z && check.kind === "zones") g.push({ mesh: z, color: "#d9483b", label: `Keep clear: ${check.out[k]}` });
    });
    (instance.targets.keepIn ?? []).forEach((_, k) => {
      const z = zones[i++];
      if (z && locked && check.kind === "zones") g.push({ mesh: z, color: "#1e7b45", label: `Must be solid: ${check.in[k]}` });
    });
    return g;
  }, [zones, showTarget, locked, instance, check]);

  const setModel = (model: CadResponse["model"]) => onChange({ ...response, model, measure: undefined });

  // 3D drag grips for the expanded feature. A drag fires many edits before React
  // re-renders, so read the latest response from a ref.
  const latest = useRef(response);
  latest.current = response;
  const [open, setOpen] = useState<string | undefined>(() => response.model.features.at(-1)?.id);
  useEffect(() => setOpen(latest.current.model.features.at(-1)?.id), [instance]);
  const handles = useMemo(() => {
    const f = !locked && !orientMode ? response.model.features.find((x) => x.id === open) : undefined;
    return f
      ? featureHandles(f, (nf) => {
          const r = latest.current;
          const next = { ...r, model: { ...r.model, features: r.model.features.map((x) => (x.id === nf.id ? nf : x)) }, measure: undefined };
          latest.current = next;
          onChange(next);
        })
      : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response.model, open, locked, orientMode]);
  const setOrient = (orient: Vec3) => onChange({ ...response, orient, measure: undefined });

  return (
    <div className="cad-bench">
      <ul className="cad-spec">
        {instance.spec.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {err && <div className="warn">The 3D engine couldn't load in this browser ({err}). Try a recent Chrome, Edge, Firefox or Safari.</div>}
      <Viewport mesh={built.raw} flags={showOverhang ? built.flags : undefined} ghosts={ghosts} fitKey={`${instance.seed}`} handles={handles} />
      <div className="cad-panels">
        {orientMode ? (
          <div className="cad-tree">
            <div className="card-title">Turn the part</div>
            <div className="tiny muted">Each button turns it 90° about a fixed axis (red X, green Y, blue Z). It always drops onto the bed.</div>
            <div className="cad-turns">
              {(["X", "Y", "Z"] as const).map((a, k) => (
                <div key={a} className="row">
                  <span className="strong">About {a}</span>
                  <button className="cad-chip" disabled={locked} onClick={() => setOrient(turn(response.orient ?? [0, 0, 0], k as 0 | 1 | 2, -90))}>
                    −90°
                  </button>
                  <button className="cad-chip" disabled={locked} onClick={() => setOrient(turn(response.orient ?? [0, 0, 0], k as 0 | 1 | 2, 90))}>
                    +90°
                  </button>
                </div>
              ))}
              <button className="link" disabled={locked} onClick={() => setOrient(instance.startOrient ?? [0, 0, 0])}>
                Back to the start
              </button>
            </div>
          </div>
        ) : (
          <FeatureEditor model={response.model} onChange={setModel} errors={built.errors} disabled={locked} open={open} onOpen={setOpen} />
        )}
        <div className="cad-side">
          <div className="card-title">Measurements</div>
          <Measurements m={built.measure} showOverhang={showOverhang} setShowOverhang={setShowOverhang} />
          {instance.targets.reference && !locked && (
            <label className="cad-check tiny">
              <input type="checkbox" checked={showTarget} onChange={(e) => setShowTarget(e.target.checked)} /> Show the target's outline
            </label>
          )}
          {built.failure && <div className="warn tiny">{built.failure}</div>}
          <ExportBar raw={built.raw} name={`cad-${instance.seed}`} />
        </div>
      </div>
      {feedback && <div className="hint">{instance.takeaway}</div>}
    </div>
  );
}
