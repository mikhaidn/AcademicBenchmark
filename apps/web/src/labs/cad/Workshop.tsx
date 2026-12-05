import { cad, cadLab, type Model, type RawMesh } from "@academic-benchmark/labs";
import { useEffect, useMemo, useState } from "react";
import { FeatureEditor } from "./FeatureEditor.tsx";
import { featureHandles } from "./handles.ts";
import { ExportBar, Measurements } from "./Panels.tsx";
import { useBuild, useManifold } from "./useBuild.ts";
import { Viewport } from "./Viewport.tsx";

const KEY = "ab.cad.workshop.v1";
const MESH_KEY = "ab.cad.meshes.v1";

interface Saved {
  name: string;
  model: Model;
}

const b64 = (b: ArrayBufferView) => {
  const u = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

function loadMeshes(): Record<string, RawMesh> {
  try {
    const raw = JSON.parse(localStorage.getItem(MESH_KEY) ?? "{}") as Record<string, { pos: string; tri: string }>;
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { pos: new Float32Array(unb64(v.pos)), tri: new Uint32Array(unb64(v.tri)) }]));
  } catch {
    return {};
  }
}

/** Starting points: the lab's own reference parts, to take apart and change. */
const STARTERS: { label: string; model: () => Model }[] = [
  { label: "Empty part", model: () => ({ features: [] }) },
  ...["mounting-plate", "revolve-spool", "l-bracket"].map((id) => {
    const c = cadLab.challenges.find((x) => x.id === id)!;
    return { label: c.title.replace(/^(Model|Revolve|Sketch and extrude) an? /, "").replace(/^./, (x) => x.toUpperCase()), model: () => c.generate(1).targets.reference! };
  }),
];

/** Free modeling with no rating: design your own part and send it to your printer. */
export default function Workshop({ onClose, closeLabel = "Back to challenges" }: { onClose: () => void; closeLabel?: string }) {
  const { w, err } = useManifold();
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
      if (s?.model?.features) return s;
    } catch {
      /* start fresh */
    }
    return { name: "my-part", model: { features: [] } };
  });
  const [meshes, setMeshes] = useState<Record<string, RawMesh>>(loadMeshes);
  const [note, setNote] = useState<string>();
  const [showOverhang, setShowOverhang] = useState(true);
  const meshesKey = useMemo(() => Object.keys(meshes).sort().join(","), [meshes]);
  const built = useBuild(w, saved.model, { meshes, meshesKey });
  const [open, setOpen] = useState<string | undefined>(() => saved.model.features.at(-1)?.id);
  const handles = useMemo(() => {
    const f = saved.model.features.find((x) => x.id === open);
    return f ? featureHandles(f, (nf) => setSaved((s) => ({ ...s, model: { ...s.model, features: s.model.features.map((x) => (x.id === nf.id ? nf : x)) } }))) : [];
  }, [saved.model, open]);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(saved));
  }, [saved]);
  useEffect(() => {
    // Keep only meshes the tree still uses, and only if they fit in storage.
    const used = new Set(saved.model.features.flatMap((f) => (f.shape.kind === "mesh" ? [f.shape.ref] : [])));
    const keep = Object.fromEntries(Object.entries(meshes).filter(([k]) => used.has(k)).map(([k, m]) => [k, { pos: b64(m.pos), tri: b64(m.tri) }]));
    try {
      localStorage.setItem(MESH_KEY, JSON.stringify(keep));
    } catch {
      localStorage.removeItem(MESH_KEY);
      setNote("The imported mesh is too big to keep after you close the page, but you can use it now.");
    }
  }, [meshes, saved.model]);

  const importFile = async (file: File) => {
    setNote(undefined);
    try {
      const raw = cad.parseSTL(new Uint8Array(await file.arrayBuffer()));
      const ref = cad.featureId();
      setMeshes((m) => ({ ...m, [ref]: raw }));
      const name = file.name.replace(/\.stl$/i, "");
      setSaved((s) => ({ ...s, model: { features: [...s.model.features, { id: cad.featureId(), name, op: "add", shape: { kind: "mesh", ref }, at: [0, 0, 0], rot: [0, 0, 0] }] } }));
      setNote(`Imported ${file.name}: ${(raw.tri.length / 3).toLocaleString()} triangles. It's a fixed mesh, so you can move, combine and cut it, but not change its dimensions.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="card puzzle cad-workshop">
      <div className="between wrap">
        <div>
          <h2>CAD workshop</h2>
          <div className="muted small">Model anything, check it's printable, and download it for your slicer. Not rated; your work is saved in this browser.</div>
        </div>
        <button className="link" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
      <div className="row cad-workshop-bar">
        <label className="cad-num">
          <span>Part name</span>
          <input value={saved.name} onChange={(e) => setSaved((s) => ({ ...s, name: e.target.value }))} />
        </label>
        <label className="cad-num">
          <span>Start from</span>
          <select
            value=""
            onChange={(e) => {
              const st = STARTERS[Number(e.target.value)];
              if (!st) return;
              if (saved.model.features.length && !window.confirm("Replace your current part?")) return;
              setSaved((s) => ({ ...s, model: st.model() }));
            }}
          >
            <option value="">Choose…</option>
            {STARTERS.map((s, i) => (
              <option key={s.label} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {err && <div className="warn">The 3D engine couldn't load in this browser ({err}).</div>}
      <Viewport mesh={built.raw} flags={showOverhang ? built.flags : undefined} fitKey={meshesKey + saved.model.features.length} handles={handles} />
      <div className="cad-panels">
        <FeatureEditor model={saved.model} errors={built.errors} onChange={(model) => setSaved((s) => ({ ...s, model }))} open={open} onOpen={setOpen} />
        <div className="cad-side">
          <div className="card-title">Measurements</div>
          <Measurements m={built.measure} showOverhang={showOverhang} setShowOverhang={setShowOverhang} />
          {built.failure && <div className="warn tiny">{built.failure}</div>}
          <ExportBar raw={built.raw} name={saved.name} onImport={importFile} />
          {note && <div className="hint">{note}</div>}
        </div>
      </div>
    </div>
  );
}
