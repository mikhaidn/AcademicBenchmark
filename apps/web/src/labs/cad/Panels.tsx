import { cad, type Measure, type RawMesh } from "@academic-benchmark/labs";

const f1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString();
const f2 = (x: number) => String(Math.round(x * 100) / 100);

/** Numbers a designer checks before printing. */
export function Measurements({ m, showOverhang, setShowOverhang }: { m?: Measure; showOverhang: boolean; setShowOverhang: (v: boolean) => void }) {
  if (!m) return <div className="cad-measure muted small">Add a solid to see its size, volume and printability.</div>;
  const size = [0, 1, 2].map((k) => m.bbox.max[k]! - m.bbox.min[k]!);
  const cm3 = m.volume / 1000;
  // 1.75 mm filament; PLA is about 1.24 g/cm³. A slicer's infill makes the real figure lower.
  const metres = m.volume / (Math.PI * 0.875 * 0.875) / 1000;
  return (
    <div className="cad-measure">
      <dl>
        <div>
          <dt>Size</dt>
          <dd>{size.map(f2).join(" × ")} mm</dd>
        </div>
        <div>
          <dt>Volume</dt>
          <dd>{f2(cm3)} cm³</dd>
        </div>
        <div>
          <dt>Solid PLA</dt>
          <dd title="At 100% infill. Your slicer's estimate will be lower.">
            {f1(cm3 * 1.24)} g · {f2(metres)} m
          </dd>
        </div>
        <div>
          <dt>Through-holes</dt>
          <dd>{m.genus}</dd>
        </div>
        <div>
          <dt>Overhang</dt>
          <dd className={m.overhang > 1 ? "down" : undefined}>{m.overhang > 1 ? `${f1(m.overhang)} mm²` : "none"}</dd>
        </div>
        <div>
          <dt>On the bed</dt>
          <dd>{f1(m.bed)} mm²</dd>
        </div>
      </dl>
      <label className="cad-check tiny">
        <input type="checkbox" checked={showOverhang} onChange={(e) => setShowOverhang(e.target.checked)} /> Colour overhangs (red) and bed contact (blue)
      </label>
    </div>
  );
}

function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save the part for a slicer. */
export function ExportBar({ raw, name, onImport }: { raw?: RawMesh; name: string; onImport?: (file: File) => void }) {
  const safe = name.trim().replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "part";
  return (
    <div className="cad-export">
      <button className="secondary" disabled={!raw} onClick={() => raw && download(cad.toSTL(raw, safe), `${safe}.stl`, "model/stl")}>
        Download STL
      </button>
      <button className="secondary" disabled={!raw} onClick={() => raw && download(cad.to3MF(raw, safe), `${safe}.3mf`, "model/3mf")}>
        Download 3MF
      </button>
      {onImport && (
        <label className="secondary cad-file">
          Import STL
          <input
            type="file"
            accept=".stl,model/stl"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              onImport(file);
            }}
          />
        </label>
      )}
      <span className="tiny muted">Units are millimetres. Open the file in Cura, PrusaSlicer, Bambu Studio or OrcaSlicer.</span>
    </div>
  );
}
