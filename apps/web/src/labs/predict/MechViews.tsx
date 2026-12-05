import { mechanics } from "@academic-benchmark/labs";
import { COMPRESSION, TENSION, useClock } from "./anim.ts";

const { radius, sense } = mechanics;

// ---------------------------------------------------------------------------
// Gears

function gearPath(teeth: number): string {
  const R = radius(teeth);
  const a = 3.6; // addendum/dedendum
  const p = (2 * Math.PI) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const c = i * p;
    for (const [rr, f] of [
      [R - a, -0.5],
      [R - a, -0.3],
      [R + a, -0.17],
      [R + a, 0.17],
      [R - a, 0.3],
    ] as const)
      pts.push(`${(rr * Math.cos(c + f * p)).toFixed(2)},${(rr * Math.sin(c + f * p)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Starting angles so neighbouring teeth interlock (tooth of one gear in a gap of the next). */
function phases(gears: mechanics.Gear[]): number[] {
  const out: number[] = [];
  gears.forEach((g, i) => {
    const prev = gears[i - 1];
    if (!prev || prev.shaft === g.shaft) return out.push(0);
    const pPrev = (2 * Math.PI) / prev.teeth;
    const pG = (2 * Math.PI) / g.teeth;
    const off = ((out[i - 1]! % pPrev) + pPrev) % pPrev;
    out.push(Math.PI - (off * prev.teeth) / g.teeth + pG / 2);
  });
  return out;
}

export function GearView({ scene, revealed }: { scene: mechanics.GearScene; revealed: boolean }) {
  const t = useClock(revealed);
  const gs = scene.gears;
  const maxR = Math.max(...gs.map((g) => radius(g.teeth))) + 6;
  const x0 = Math.min(...gs.map((g) => g.x - radius(g.teeth))) - 10;
  const x1 = Math.max(...gs.map((g) => g.x + radius(g.teeth))) + 10;
  const h = 2 * maxR + 70;
  const ph = phases(gs);
  // Quarter speed, so fast gears stay readable.
  const angle = (g: mechanics.Gear, i: number) => ph[i]! + (revealed ? (g.rpm / 60) * 2 * Math.PI * t * 0.25 : 0);
  const order = gs.map((g, i) => ({ g, i })).sort((a, b) => a.g.shaft - b.g.shaft || b.g.teeth - a.g.teeth);
  const fill = (g: mechanics.Gear) => (g.id === scene.input ? "#DCE6F7" : g.id === scene.output ? "#FBE8CF" : "#ECECE8");
  const stroke = (g: mechanics.Gear) => (g.id === scene.input ? "#2F5FB8" : g.id === scene.output ? "#C77A1A" : "#6E7177");
  const sharesShaft = (g: mechanics.Gear) => gs.some((o) => o !== g && o.shaft === g.shaft);
  return (
    <>
      <svg className="plot scene" viewBox={`${x0} ${-maxR - 40} ${x1 - x0} ${h}`} role="img" aria-label={`Gear train, gears ${gs.map((g) => `${g.id} with ${g.teeth} teeth`).join(", ")}`}>
        <rect x={x0} y={-maxR - 40} width={x1 - x0} height={h} fill="#fff" />
        {order.map(({ g, i }) => {
          const small = sharesShaft(g) && gs.some((o) => o.shaft === g.shaft && o.teeth > g.teeth);
          return (
            <g key={g.id} transform={`translate(${g.x} ${g.y}) rotate(${(angle(g, i) * 180) / Math.PI})`}>
              <path d={gearPath(g.teeth)} fill={fill(g)} stroke={stroke(g)} strokeWidth="1.5" opacity={sharesShaft(g) && !small ? 0.75 : 1} />
              <line x1={0} y1={0} x2={radius(g.teeth) - 8} y2={0} stroke={stroke(g)} strokeWidth="2" />
              <circle r={4} fill={stroke(g)} />
            </g>
          );
        })}
        {gs.map((g) => {
          const small = sharesShaft(g) && gs.some((o) => o.shaft === g.shaft && o.teeth > g.teeth);
          const big = sharesShaft(g) && !small;
          const y = big ? -radius(g.teeth) - 12 : small ? radius(g.teeth) + 22 : -radius(g.teeth) - 12;
          return (
            <text key={`l${g.id}`} x={g.x} y={y} textAnchor="middle" className="part-label">
              {g.id} · {g.teeth}T
            </text>
          );
        })}
        {gs.map((g) => {
          const show = g.id === scene.input || revealed;
          if (!show || (sharesShaft(g) && gs.some((o) => o.shaft === g.shaft && o.teeth > g.teeth))) return null;
          return (
            <text key={`r${g.id}`} x={g.x} y={radius(g.teeth) + 22} textAnchor="middle" className="tick">
              {Math.round(Math.abs(g.rpm) * 10) / 10} rpm {g.rpm > 0 ? "↻" : "↺"}
            </text>
          );
        })}
      </svg>
      <div className="small muted">{revealed ? "Animation runs at ¼ speed. Gear A is blue; the output is orange." : "Gear A (blue) drives the train. The gears turn when you check."}</div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Trusses

export function TrussView({ scene, revealed }: { scene: mechanics.TrussScene; revealed: boolean }) {
  const { truss, result, asked } = scene;
  const xs = truss.nodes.map((n) => n[0]);
  const ys = truss.nodes.map((n) => n[1]);
  const W = 640;
  const H = 360;
  const pad = 60;
  const s = Math.min((W - 2 * pad) / (Math.max(...xs) - Math.min(...xs) || 1), (H - 2 * pad - 40) / (Math.max(...ys) - Math.min(...ys) || 1));
  const ox = (W - s * (Math.max(...xs) - Math.min(...xs))) / 2 - s * Math.min(...xs);
  const oy = pad + s * Math.max(...ys);
  const X = (x: number) => ox + s * x;
  const Y = (y: number) => oy - s * y;
  const max = Math.max(...result.force.map(Math.abs));
  const maxD = Math.max(...result.disp.map(([dx, dy]) => Math.hypot(dx, dy)));
  const span = Math.max(...xs) - Math.min(...xs);
  const ex = (0.07 * span) / maxD;
  const askedBy = new Map(asked.map((a) => [a.member, a.label]));
  const load = truss.nodes[truss.load.node]!;
  return (
    <>
      <svg className="plot scene" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={revealed ? "Truss, members coloured by force" : "Truss with a hanging load"}>
        <rect width={W} height={H} fill="#fff" />
        {truss.supports.map((sp) => {
          const [x, y] = truss.nodes[sp.node]!;
          const wall = truss.supports.every((o) => truss.nodes[o.node]![0] === x) && truss.supports.length > 1;
          if (wall)
            return (
              <g key={sp.node}>
                <rect x={X(x) - 18} y={Y(y) - 14} width={10} height={28} fill="#D8D8D3" />
                <line x1={X(x) - 8} x2={X(x)} y1={Y(y)} y2={Y(y)} stroke="#45474C" strokeWidth="2" />
              </g>
            );
          return (
            <g key={sp.node}>
              <path d={`M${X(x)} ${Y(y)}l-14 22h28z`} fill="#D8D8D3" stroke="#45474C" strokeWidth="1.5" />
              {sp.type === "roller" && (
                <>
                  <circle cx={X(x) - 7} cy={Y(y) + 27} r={4} fill="#fff" stroke="#45474C" />
                  <circle cx={X(x) + 7} cy={Y(y) + 27} r={4} fill="#fff" stroke="#45474C" />
                </>
              )}
              <line x1={X(x) - 20} x2={X(x) + 20} y1={Y(y) + (sp.type === "roller" ? 32 : 23)} y2={Y(y) + (sp.type === "roller" ? 32 : 23)} stroke="#45474C" strokeWidth="2" />
            </g>
          );
        })}
        {revealed &&
          truss.members.map(([a, b], i) => {
            const [xa, ya] = truss.nodes[a]!;
            const [xb, yb] = truss.nodes[b]!;
            const [dxa, dya] = result.disp[a]!;
            const [dxb, dyb] = result.disp[b]!;
            return <line key={`d${i}`} x1={X(xa + ex * dxa)} y1={Y(ya + ex * dya)} x2={X(xb + ex * dxb)} y2={Y(yb + ex * dyb)} stroke="#8A8C91" strokeWidth="1.5" strokeDasharray="4 4" />;
          })}
        {truss.members.map(([a, b], i) => {
          const [xa, ya] = truss.nodes[a]!;
          const [xb, yb] = truss.nodes[b]!;
          const f = result.force[i]!;
          const sn = sense(f, max);
          const color = !revealed ? "#45474C" : sn === "T" ? TENSION : sn === "C" ? COMPRESSION : "#B8B8B2";
          const width = revealed ? 2 + 8 * (Math.abs(f) / max) : 4;
          return <line key={i} x1={X(xa)} y1={Y(ya)} x2={X(xb)} y2={Y(yb)} stroke={color} strokeWidth={width} strokeLinecap="round" />;
        })}
        {truss.nodes.map(([x, y], i) => (
          <circle key={`n${i}`} cx={X(x)} cy={Y(y)} r={5} fill="#fff" stroke="#45474C" strokeWidth="2" />
        ))}
        {truss.members.map(([a, b], i) => {
          const label = askedBy.get(i);
          if (!label) return null;
          const [xa, ya] = truss.nodes[a]!;
          const [xb, yb] = truss.nodes[b]!;
          const mx = X((xa + xb) / 2);
          const my = Y((ya + yb) / 2);
          const f = result.force[i]!;
          return (
            <g key={`l${i}`}>
              <circle cx={mx} cy={my} r={11} fill="#fff" stroke="#1C1C1E" strokeWidth="1.5" />
              <text x={mx} y={my + 4} textAnchor="middle" className="part-label">
                {label}
              </text>
              {revealed && (
                <text x={mx} y={my + 28} textAnchor="middle" className="tick halo">
                  {sense(f, max) === "0" ? "0" : `${Math.abs(f).toFixed(1)} kN ${f > 0 ? "T" : "C"}`}
                </text>
              )}
            </g>
          );
        })}
        <g>
          <line x1={X(load[0])} x2={X(load[0])} y1={Y(load[1]) + 8} y2={Y(load[1]) + 44} stroke="#1C1C1E" strokeWidth="2.5" />
          <path d={`M${X(load[0])} ${Y(load[1]) + 52}l-6 -10h12z`} fill="#1C1C1E" />
          <text x={X(load[0])} y={Y(load[1]) + 68} textAnchor="middle" className="tick halo">
            {Math.abs(truss.load.fy)} kN
          </text>
        </g>
      </svg>
      {revealed ? (
        <div className="legend small muted">
          <span>
            <i className="sw" style={{ borderColor: TENSION }} /> Tension
          </span>
          <span>
            <i className="sw" style={{ borderColor: COMPRESSION }} /> Compression
          </span>
          <span>
            <i className="sw" style={{ borderColor: "#B8B8B2" }} /> No force
          </span>
          <span>
            <i className="sw" style={{ borderColor: "#8A8C91", borderTopStyle: "dashed" }} /> Sagged shape, exaggerated
          </span>
        </div>
      ) : (
        <div className="small muted">Thicker lines will mean bigger forces once the solver runs.</div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Beams

export function BeamView({ scene, revealed }: { scene: mechanics.BeamScene; revealed: boolean }) {
  const W = 640;
  const rowH = 150;
  const wall = 40;
  const maxL = Math.max(scene.a.length, scene.b.length);
  const pxPerM = 400 / maxL;
  const tipA = Math.abs(scene.curveA.w[scene.curveA.w.length - 1]!);
  const tipB = Math.abs(scene.curveB.w[scene.curveB.w.length - 1]!);
  const ex = 60 / Math.max(tipA, tipB);
  const row = (name: string, b: mechanics.Beam, c: { x: number[]; w: number[] }, tip: number, k: number) => {
    const y0 = k * rowH + 40;
    const len = b.length * pxPerM;
    const th = Math.max(4, b.depth * 2.2);
    const pts = c.x.map((x, i) => `${wall + x * pxPerM},${y0 - c.w[i]! * ex}`).join(" ");
    return (
      <g key={name}>
        <text x={8} y={y0 - 22} className="part-label">
          {name}
        </text>
        <rect x={wall - 16} y={y0 - 34} width={16} height={68} fill="#D8D8D3" />
        <rect x={wall} y={y0 - th / 2} width={len} height={th} fill={revealed ? "none" : "#E8D9BF"} stroke={revealed ? "#B8B8B2" : "#8C6D3F"} strokeDasharray={revealed ? "4 4" : undefined} />
        {revealed && <polyline points={pts} fill="none" stroke="#8C6D3F" strokeWidth={th} strokeLinejoin="round" opacity="0.85" />}
        {(() => {
          const tx = wall + len;
          const ty = revealed ? y0 + tip * ex : y0;
          return (
            <g>
              <line x1={tx} x2={tx} y1={ty - th / 2 - 34} y2={ty - th / 2 - 6} stroke="#1C1C1E" strokeWidth="2" />
              <path d={`M${tx} ${ty - th / 2 - 2}l-5 -9h10z`} fill="#1C1C1E" />
              <text x={tx + 8} y={ty - th / 2 - 22} className="tick">
                {b.load} N
              </text>
              {revealed && (
                <text x={tx + 8} y={ty + 16} className="tick">
                  sags {(tip * 1000).toFixed(tip * 1000 < 10 ? 1 : 0)} mm
                </text>
              )}
            </g>
          );
        })()}
        <g transform={`translate(${W - 70} ${y0})`}>
          <rect x={-b.width * 2.2} y={-b.depth * 1.1} width={b.width * 2.2} height={b.depth * 2.2} fill="#E8D9BF" stroke="#8C6D3F" />
          <text x={-b.width * 1.1} y={b.depth * 1.1 + 16} textAnchor="middle" className="tick">
            {b.width}×{b.depth} cm
          </text>
        </g>
        <text x={wall + len / 2} y={y0 + 46} textAnchor="middle" className="tick">
          {b.length} m
        </text>
      </g>
    );
  };
  return (
    <>
      <svg className="plot scene" viewBox={`0 0 ${W} ${2 * rowH + 20}`} role="img" aria-label="Two cantilever beams">
        <rect width={W} height={2 * rowH + 20} fill="#fff" />
        {row("A", scene.a, scene.curveA, tipA, 0)}
        {row("B", scene.b, scene.curveB, tipB, 1)}
      </svg>
      <div className="small muted">
        {revealed ? "Sag is exaggerated by the same factor for both beams. Cross-sections on the right: width × depth." : "Cross-sections on the right are width × depth. The beams sag when you check."}
      </div>
    </>
  );
}
