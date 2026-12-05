import { circuits } from "@academic-benchmark/labs";
import { useState } from "react";
import { useClock } from "./anim.ts";
import { Chart } from "./Chart.tsx";

type Scene = circuits.CircuitScene;
type Placed = circuits.Placed;
const { FULL } = circuits;

export const U = 96;
export const PAD = 44;

const pct = (p: number) => `${Math.round((100 * p) / FULL)}%`;

function Bulb({ cx, cy, id, power }: { cx: number; cy: number; id: string; power?: number }) {
  const b = power === undefined ? 0 : Math.min(1, Math.sqrt(power / FULL));
  return (
    <g>
      {b > 0.01 && <circle cx={cx} cy={cy} r={20 + 22 * b} fill="url(#glow)" opacity={b} />}
      <circle cx={cx} cy={cy} r={16} fill={b > 0.01 ? `rgb(255, ${Math.round(255 - 40 * b)}, ${Math.round(255 - 190 * b)})` : "#fff"} stroke="#45474C" strokeWidth="2.5" />
      <path d={`M${cx - 11} ${cy - 11}L${cx + 11} ${cy + 11}M${cx + 11} ${cy - 11}L${cx - 11} ${cy + 11}`} stroke="#45474C" strokeWidth="1.5" />
      <text x={cx} y={cy - 26} textAnchor="middle" className="part-label">
        {id}
      </text>
      {power !== undefined && (
        <text x={cx} y={cy + 34} textAnchor="middle" className="tick">
          {pct(power)}
        </text>
      )}
    </g>
  );
}

export function Part({ p, closed, power }: { p: Placed; closed: boolean; power?: number }) {
  const [ax, ay] = [PAD + p.a[0] * U, PAD + p.a[1] * U];
  const [bx, by] = [PAD + p.b[0] * U, PAD + p.b[1] * U];
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2;
  const wire = (x1: number, y1: number, x2: number, y2: number, k?: string) => <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#45474C" strokeWidth="2.5" strokeLinecap="round" />;
  if (p.kind === "wire") return wire(ax, ay, bx, by);
  if (p.kind === "battery")
    return (
      <g>
        {wire(bx, by, cx, cy - 6, "t")}
        {wire(ax, ay, cx, cy + 6, "b")}
        <line x1={cx - 20} x2={cx + 20} y1={cy - 6} y2={cy - 6} stroke="#1C1C1E" strokeWidth="3" />
        <line x1={cx - 10} x2={cx + 10} y1={cy + 6} y2={cy + 6} stroke="#1C1C1E" strokeWidth="6" />
        <text x={cx + 26} y={cy - 10} className="tick">
          +
        </text>
        <text x={cx + 26} y={cy + 22} className="tick">
          {circuits.VOLTS} V
        </text>
      </g>
    );
  if (p.kind === "bulb")
    return (
      <g>
        {wire(ax, ay, cx - 16, cy, "l")}
        {wire(cx + 16, cy, bx, by, "r")}
        <Bulb cx={cx} cy={cy} id={p.id} power={power} />
      </g>
    );
  if (p.kind === "capacitor")
    return (
      <g>
        {wire(ax, ay, cx - 5, cy, "l")}
        {wire(cx + 5, cy, bx, by, "r")}
        <line x1={cx - 5} x2={cx - 5} y1={cy - 16} y2={cy + 16} stroke="#1C1C1E" strokeWidth="3" />
        <line x1={cx + 5} x2={cx + 5} y1={cy - 16} y2={cy + 16} stroke="#1C1C1E" strokeWidth="3" />
      </g>
    );
  return (
    <g>
      {wire(ax, ay, cx - 14, cy, "l")}
      {wire(cx + 14, cy, bx, by, "r")}
      <circle cx={cx - 14} cy={cy} r={3.5} fill="#45474C" />
      <circle cx={cx + 14} cy={cy} r={3.5} fill="#45474C" />
      <line x1={cx - 14} y1={cy} x2={closed ? cx + 14 : cx + 10} y2={closed ? cy : cy - 17} stroke="#45474C" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

function Diagram({ scene, closed, power, label }: { scene: Scene; closed: boolean; power?: Record<string, number>; label: string }) {
  return (
    <svg className="plot scene" viewBox={`0 0 ${scene.width * U + 2 * PAD} ${scene.height * U + 2 * PAD}`} role="img" aria-label={label}>
      <defs>
        <radialGradient id="glow">
          <stop offset="0%" stopColor="#FFD54A" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFD54A" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="#fff" />
      {scene.parts.map((p, i) => (
        <Part key={i} p={p} closed={closed} power={p.kind === "bulb" ? power?.[p.id] : undefined} />
      ))}
    </svg>
  );
}

export function CircuitView({ scene, revealed }: { scene: Scene; revealed: boolean }) {
  if (scene.mode === "rank")
    return (
      <>
        <Diagram scene={scene} closed power={revealed ? scene.power : undefined} label={revealed ? "Circuit, bulbs lit" : "Circuit, not yet connected"} />
        <div className="small muted">{revealed ? "Percentages are brightness compared with one bulb alone on this battery." : "Bulbs light up when you check."}</div>
      </>
    );
  if (scene.mode === "switch") return <SwitchView scene={scene} revealed={revealed} />;
  return <RcView scene={scene} revealed={revealed} />;
}

function SwitchView({ scene, revealed }: { scene: Extract<Scene, { mode: "switch" }>; revealed: boolean }) {
  const [after, setAfter] = useState(true);
  const closed = revealed && after;
  return (
    <>
      <Diagram scene={scene} closed={closed} power={closed ? scene.after : scene.before} label={closed ? "Circuit with the switch closed" : "Circuit with the switch open"} />
      {revealed ? (
        <div className="segmented fit" role="group" aria-label="Switch">
          <button className={!after ? "seg on" : "seg"} aria-pressed={!after} onClick={() => setAfter(false)}>
            Switch open
          </button>
          <button className={after ? "seg on" : "seg"} aria-pressed={after} onClick={() => setAfter(true)}>
            Switch closed
          </button>
        </div>
      ) : (
        <div className="small muted">Brightness is shown as a percent of one bulb alone on this battery. The switch closes when you check.</div>
      )}
    </>
  );
}

function RcView({ scene, revealed }: { scene: Extract<Scene, { mode: "rc" }>; revealed: boolean }) {
  const tEnd = scene.trace.t[scene.trace.t.length - 1]!;
  const [replay, setReplay] = useState(0);
  // Real time: the run plays out over its actual six seconds.
  const t = useClock(revealed, tEnd, replay);
  const i = Math.min(scene.trace.t.length - 1, Math.round((t / tEnd) * (scene.trace.t.length - 1)));
  const power = revealed ? Object.fromEntries(scene.bulbs.map((id) => [id, scene.trace.power[id]![i]!])) : undefined;
  const series = scene.bulbs.flatMap((id, k) => [
    { label: `Bulb ${id}`, color: (k % 3) as 0 | 1 | 2, pts: scene.trace.t.map((tt, j) => [tt, (100 * scene.trace.power[id]![j]!) / FULL] as [number, number]) },
    { label: `Bulb ${id}, capacitor ×2`, color: (k % 3) as 0 | 1 | 2, dashed: true, pts: scene.doubled.t.map((tt, j) => [tt, (100 * scene.doubled.power[id]![j]!) / FULL] as [number, number]) },
  ]);
  return (
    <>
      <Diagram scene={scene} closed={revealed} power={power} label="Circuit with a capacitor" />
      {revealed ? (
        <>
          <div className="row small">
            <span className="muted">t = {t.toFixed(1)} s</span>
            <button className="link" onClick={() => setReplay((n) => n + 1)}>
              Replay
            </button>
          </div>
          <Chart chart={{ x: "time (s)", y: "brightness (% of one bulb alone)", xMax: tEnd, yMin: 0, yMax: 100, series }} label="Bulb brightness over time" />
        </>
      ) : (
        <div className="small muted">The switch closes at t = 0 when you check, and the run plays in real time.</div>
      )}
    </>
  );
}
