import { views } from "@academic-benchmark/labs";
import { PALETTE } from "./anim.ts";

const W = 640;
const H = 340;

export function SketchView({ scene, revealed }: { scene: views.SketchScene; revealed: boolean }) {
  const { sketch, motions } = scene;
  const xs = sketch.points.map((p) => p[0]);
  const ys = sketch.points.map((p) => p[1]);
  const pad = 70;
  const s = Math.min((W - 2 * pad) / (Math.max(...xs) - Math.min(...xs)), (H - 2 * pad) / (Math.max(...ys) - Math.min(...ys)));
  const ox = (W - s * (Math.max(...xs) - Math.min(...xs))) / 2 - s * Math.min(...xs);
  const oy = (H + s * (Math.max(...ys) - Math.min(...ys))) / 2 + s * Math.min(...ys);
  const X = (x: number) => ox + s * x;
  const Y = (y: number) => oy - s * y;
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const badges = new Map<number, string[]>();
  const add = (l: number, t: string) => badges.set(l, [...(badges.get(l) ?? []), t]);
  for (const c of sketch.constraints) {
    if (c.type === "horizontal") add(c.line, "H");
    if (c.type === "vertical") add(c.line, "V");
    if (c.type === "length") add(c.line, `${c.value}`);
    if (c.type === "parallel" || c.type === "perpendicular" || c.type === "equal") {
      const sym = c.type === "parallel" ? "∥" : c.type === "perpendicular" ? "⊥" : "=";
      const tag = `${sym}${String.fromCharCode(97 + (c.type === "equal" ? c.b : c.b))}`;
      add(c.a, tag);
      add(c.b, `${sym}${String.fromCharCode(97 + c.a)}`);
    }
  }
  const fixed = sketch.constraints.filter((c): c is Extract<views.Constraint, { type: "fix" }> => c.type === "fix").map((c) => c.p);
  return (
    <>
      <svg className="plot scene" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Constrained CAD sketch">
        <defs>
          {PALETTE.map((col, i) => (
            <marker key={i} id={`mot${i}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L10 5L0 10z" fill={col} />
            </marker>
          ))}
        </defs>
        <rect width={W} height={H} fill="#fff" />
        {sketch.lines.map(([a, b], l) => {
          const [xa, ya] = sketch.points[a]!;
          const [xb, yb] = sketch.points[b]!;
          const mx = (xa + xb) / 2;
          const my = (ya + yb) / 2;
          // Put the line's label on the outside of the shape.
          const nx = mx - cx;
          const ny = my - cy;
          const nn = Math.hypot(nx, ny) || 1;
          const lx = X(mx) + (nx / nn) * 22;
          const ly = Y(my) - (ny / nn) * 22;
          return (
            <g key={l}>
              <line x1={X(xa)} y1={Y(ya)} x2={X(xb)} y2={Y(yb)} stroke="#1C1C1E" strokeWidth="2.5" />
              <text x={lx} y={ly + 4} textAnchor="middle" className="part-label halo">
                {String.fromCharCode(97 + l)}
              </text>
              {(badges.get(l) ?? []).length > 0 && (
                <text x={X(mx) - (nx / nn) * 16} y={Y(my) + (ny / nn) * 16 + 4} textAnchor="middle" className="tick halo" fill="#2F5FB8">
                  {badges.get(l)!.join(" ")}
                </text>
              )}
            </g>
          );
        })}
        {sketch.points.map(([x, y], i) => (
          <g key={i}>
            {fixed.includes(i) && <path d={`M${X(x)} ${Y(y)}l-10 16h20z`} fill="#D8D8D3" stroke="#45474C" />}
            <circle cx={X(x)} cy={Y(y)} r={4.5} fill="#fff" stroke="#1C1C1E" strokeWidth="2" />
            <text x={X(x) + (x - cx > 0 ? 10 : -10)} y={Y(y) + (y - cy > 0 ? -8 : 16)} textAnchor={x - cx > 0 ? "start" : "end"} className="tiny-label">
              {i + 1}
            </text>
          </g>
        ))}
        {revealed &&
          motions.slice(0, 4).map((v, m) =>
            sketch.points.map(([x, y], i) => {
              const dx = v[2 * i]!;
              const dy = v[2 * i + 1]!;
              if (Math.hypot(dx, dy) < 0.05) return null;
              const k = 60;
              return <line key={`${m}-${i}`} x1={X(x)} y1={Y(y)} x2={X(x) + dx * k} y2={Y(y) - dy * k} stroke={PALETTE[m % 4]} strokeWidth="2.5" markerEnd={`url(#mot${m % 4})`} opacity="0.85" />;
            }),
          )}
      </svg>
      <ul className="notes small">
        {sketch.constraints.map((c, i) => (
          <li key={i}>{views.describe(c, sketch)}</li>
        ))}
      </ul>
      <div className="small muted">
        {revealed
          ? motions.length
            ? `The solver found ${motions.length} independent way${motions.length === 1 ? "" : "s"} the sketch can still move; each colour of arrows is one.`
            : "Fully defined: nothing can move."
          : "Blue tags: H horizontal, V vertical, numbers are lengths in mm, ∥ ⊥ = relate two lines. The grey triangle marks a fixed point."}
      </div>
    </>
  );
}
