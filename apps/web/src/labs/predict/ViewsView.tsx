import { views } from "@academic-benchmark/labs";
import type { ReactNode } from "react";

type Part = views.Part;
type ViewImage = views.ViewImage;

const S = 22;
const C30 = Math.sqrt(2) / 2;
const SV = 1 / Math.sqrt(6);

/** Isometric drawing seen from front-right-above. Faces hidden by a neighbour are skipped. */
export function Iso({ part, size = 180, label }: { part: Part; size?: number; label: string }) {
  const W = part.length;
  const D = part[0]!.length;
  const solid = (x: number, y: number, z: number) => x >= 0 && y >= 0 && x < W && y < D && z >= 0 && z < part[x]![y]!;
  const P = (x: number, y: number, z: number): [number, number] => [(x + y) * C30 * S, -(-x + y + 2 * z) * SV * S];
  const cubes: [number, number, number][] = [];
  for (let x = 0; x < W; x++) for (let y = 0; y < D; y++) for (let z = 0; z < part[x]![y]!; z++) cubes.push([x, y, z]);
  cubes.sort((a, b) => a[0] - a[1] + a[2] - (b[0] - b[1] + b[2]) || a[2] - b[2]);
  const poly = (pts: [number, number, number][]) => pts.map((p) => P(...p).map((v) => v.toFixed(1)).join(",")).join(" ");
  const H = Math.max(1, ...part.flat());
  const corners = [P(0, 0, 0), P(W, 0, 0), P(0, D, 0), P(W, D, 0), P(0, 0, H), P(W, 0, H), P(0, D, H), P(W, D, H), P(W / 2, -1.6, 0)];
  const minX = Math.min(...corners.map((c) => c[0])) - 8;
  const maxX = Math.max(...corners.map((c) => c[0])) + 8;
  const minY = Math.min(...corners.map((c) => c[1])) - 8;
  const maxY = Math.max(...corners.map((c) => c[1])) + 18;
  const [ax, ay] = P(W / 2, -1.5, 0);
  const [bx, by] = P(W / 2, -0.3, 0);
  return (
    <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} width={size} role="img" aria-label={label} className="iso">
      {cubes.map(([x, y, z]) => (
        <g key={`${x},${y},${z}`} stroke="#45474C" strokeWidth="1" strokeLinejoin="round">
          {!solid(x, y, z + 1) && <polygon points={poly([[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]])} fill="#F3E7CF" />}
          {!solid(x, y - 1, z) && <polygon points={poly([[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]])} fill="#D9C39A" />}
          {!solid(x + 1, y, z) && <polygon points={poly([[x + 1, y, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x + 1, y, z + 1]])} fill="#B89A66" />}
        </g>
      ))}
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#2F5FB8" strokeWidth="2" markerEnd="url(#front-arrow)" />
      <text x={ax} y={ay + 12} textAnchor="middle" className="tick" fill="#2F5FB8">
        front
      </text>
    </svg>
  );
}

/** An orthographic view: filled cells with outline and internal (depth-change) edges. */
export function ViewDrawing({ img, label, size = 22 }: { img: ViewImage; label: string; size?: number }) {
  const cols = img.length;
  let rows = img[0]?.length ?? 0;
  while (rows > 1 && img.every((c) => c[rows - 1] === null)) rows--;
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? null : img[c]![r]!);
  const X = (c: number) => 6 + c * size;
  const Y = (r: number) => 6 + (rows - r) * size;
  const lines: ReactNode[] = [];
  for (let c = 0; c <= cols; c++)
    for (let r = 0; r < rows; r++) {
      const a = at(c - 1, r);
      const b = at(c, r);
      if ((a === null) !== (b === null) || (a !== null && b !== null && a !== b))
        lines.push(<line key={`v${c},${r}`} x1={X(c)} x2={X(c)} y1={Y(r)} y2={Y(r + 1)} />);
    }
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = at(c, r - 1);
      const b = at(c, r);
      if ((a === null) !== (b === null) || (a !== null && b !== null && a !== b))
        lines.push(<line key={`h${c},${r}`} x1={X(c)} x2={X(c + 1)} y1={Y(r)} y2={Y(r)} />);
    }
  return (
    <svg viewBox={`0 0 ${cols * size + 12} ${rows * size + 12}`} width={cols * size + 12} role="img" aria-label={label} className="ortho">
      {img.flatMap((col, c) => col.slice(0, rows).map((v, r) => (v === null ? null : <rect key={`${c},${r}`} x={X(c)} y={Y(r + 1)} width={size} height={size} fill="#EEF2FA" />)))}
      <g stroke="#1C1C1E" strokeWidth="2" strokeLinecap="square">
        {lines}
      </g>
    </svg>
  );
}

function Option({ id, answer, revealed, children }: { id: string; answer: string; revealed: boolean; children: ReactNode }) {
  return (
    <figure className={revealed && id === answer ? "view-opt right" : "view-opt"}>
      {children}
      <figcaption className="part-label-html">{id}</figcaption>
    </figure>
  );
}

const NAME: Record<views.ViewName, string> = { front: "Front", top: "Top", right: "Right side" };

export function ViewsView({ scene, revealed }: { scene: views.ViewsScene; revealed: boolean }) {
  return (
    <div className="views-scene">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <marker id="front-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="#2F5FB8" />
          </marker>
        </defs>
      </svg>
      {scene.mode === "pick-part" ? (
        <div className="third-angle" aria-label="Three views, third-angle layout">
          <figure className="ta-top">
            <ViewDrawing img={scene.views.top} label="Top view" />
            <figcaption className="tiny muted">Top</figcaption>
          </figure>
          <figure className="ta-front">
            <ViewDrawing img={scene.views.front} label="Front view" />
            <figcaption className="tiny muted">Front</figcaption>
          </figure>
          <figure className="ta-right">
            <ViewDrawing img={scene.views.right} label="Right side view" />
            <figcaption className="tiny muted">Right side</figcaption>
          </figure>
        </div>
      ) : scene.mode === "sketch" ? (
        <div className="row">
          <Iso part={scene.part} size={220} label="The part, drawn in 3D" />
          {revealed && (
            <figure className="view-opt right">
              <ViewDrawing img={scene.view} label={`True ${NAME[scene.asked]} view`} />
              <figcaption className="tiny muted">True {NAME[scene.asked].toLowerCase()} view</figcaption>
            </figure>
          )}
        </div>
      ) : (
        <div className="row">
          <Iso part={scene.part} size={220} label="The part, drawn in 3D" />
          {revealed && scene.mode === "pick-view" && (
            <div className="row">
              {(["front", "top", "right"] as const).map((v) => (
                <figure key={v} className="view-opt">
                  <ViewDrawing img={views.project(scene.part, v)} label={`${NAME[v]} view`} size={16} />
                  <figcaption className="tiny muted">{NAME[v]}</figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="view-options">
        {scene.mode === "sketch"
          ? null
          : scene.mode === "pick-view"
          ? scene.options.map((o) => (
              <Option key={o.id} id={o.id} answer={scene.answer} revealed={revealed}>
                <ViewDrawing img={o.view} label={`Option ${o.id}`} />
              </Option>
            ))
          : scene.options.map((o) => (
              <Option key={o.id} id={o.id} answer={scene.answer} revealed={revealed}>
                <Iso part={o.part} size={150} label={`Option ${o.id}`} />
              </Option>
            ))}
      </div>
      <div className="small muted">
        {scene.mode === "sketch"
          ? "Shade squares below; the bottom row is the ground. Click again to clear a square."
          : scene.mode === "pick-part"
          ? "Third-angle layout: the top view sits above the front view, the right side view to its right."
          : scene.mode === "rotate"
            ? "Every picture is drawn from the same viewpoint, and the blue arrow marks the same side of the table in each."
            : "Lines inside a view are edges where the surface steps nearer or farther."}
      </div>
    </div>
  );
}
