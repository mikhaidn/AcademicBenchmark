import { useMemo, useState } from "react";
import { Plot } from "../labs/Plot.tsx";
import { PALETTE, useClock } from "../labs/predict/anim.ts";
import { Readouts, r2, Slider } from "./ui.tsx";

interface Launch {
  speed: number;
  angle: number;
  height: number;
  g: number;
  /** Quadratic drag per unit mass, 1/m (0 = vacuum). */
  drag: number;
}

interface Flight {
  launch: Launch;
  pts: [number, number, number][]; // x, y, t
  range: number;
  peak: number;
  time: number;
  impact: number;
}

/** RK4 with quadratic air drag (a = -k|v|v - g), stopped where it meets the ground. */
export function fly(l: Launch): Flight {
  const rad = (l.angle * Math.PI) / 180;
  let s = [0, l.height, l.speed * Math.cos(rad), l.speed * Math.sin(rad)];
  const f = (u: number[]) => {
    const v = Math.hypot(u[2]!, u[3]!);
    return [u[2]!, u[3]!, -l.drag * v * u[2]!, -l.g - l.drag * v * u[3]!];
  };
  const dt = 0.005;
  const pts: [number, number, number][] = [[0, l.height, 0]];
  let t = 0;
  let peak = l.height;
  for (let i = 0; i < 200000; i++) {
    const k1 = f(s);
    const k2 = f(s.map((v, j) => v + (dt / 2) * k1[j]!));
    const k3 = f(s.map((v, j) => v + (dt / 2) * k2[j]!));
    const k4 = f(s.map((v, j) => v + dt * k3[j]!));
    const next = s.map((v, j) => v + (dt / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
    t += dt;
    if (next[1]! < 0 && next[3]! < 0) {
      // Interpolate the landing point.
      const a = s[1]! / (s[1]! - next[1]!);
      const x = s[0]! + a * (next[0]! - s[0]!);
      const tl = t - dt + a * dt;
      pts.push([x, 0, tl]);
      const vx = s[2]! + a * (next[2]! - s[2]!);
      const vy = s[3]! + a * (next[3]! - s[3]!);
      return { launch: l, pts, range: x, peak, time: tl, impact: Math.hypot(vx, vy) };
    }
    s = next;
    peak = Math.max(peak, s[1]!);
    if (i % 4 === 0) pts.push([s[0]!, s[1]!, t]);
  }
  return { launch: l, pts, range: s[0]!, peak, time: t, impact: Math.hypot(s[2]!, s[3]!) };
}

const WORLDS = [
  { name: "Earth", g: 9.8 },
  { name: "Moon", g: 1.62 },
  { name: "Mars", g: 3.71 },
  { name: "Jupiter", g: 24.8 },
];

const BALLS = [
  { name: "No air", drag: 0 },
  { name: "Baseball", drag: 0.004 },
  { name: "Tennis ball", drag: 0.009 },
  { name: "Ping-pong ball", drag: 0.08 },
];

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-6)));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v)!;
}

export default function MotionPlayground() {
  const [l, setL] = useState<Launch>({ speed: 20, angle: 45, height: 0, g: 9.8, drag: 0 });
  const [runs, setRuns] = useState<Flight[]>([]);
  const [replay, setReplay] = useState(0);
  const cur = useMemo(() => fly(l), [l]);
  const all = [...runs, cur];
  const xMax = niceMax(Math.max(...all.map((r) => r.range)) * 1.08);
  const yMax = niceMax(Math.max(...all.map((r) => r.peak)) * 1.15);
  const span = Math.max(xMax, yMax);
  const step = niceMax(span / 10);
  const t = useClock(replay > 0, cur.time, replay);
  const ball = cur.pts.find((p) => p[2] >= t) ?? cur.pts[cur.pts.length - 1]!;
  const set = (patch: Partial<Launch>) => setL((x) => ({ ...x, ...patch }));
  const line = (r: Flight) => r.pts.map(([x, y]) => [x, y] as [number, number]);

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <Plot
            view={{ xMin: -step, xMax, yMin: -step / 2, yMax, step, stepY: step }}
            curves={[{ kind: "base", fn: (x) => (x <= 0 ? l.height : 0) }]}
            axes={{ x: "distance (m)", y: "height (m)" }}
            label="Projectile flights"
            overlay={(sx, sy) => (
              <g>
                {runs.map((r, i) => (
                  <polyline key={i} fill="none" stroke={PALETTE[(i + 1) % 4]} strokeWidth="2" strokeDasharray="6 5" points={line(r).map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ")} />
                ))}
                <polyline fill="none" stroke={PALETTE[0]} strokeWidth="3" points={line(cur).map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ")} />
                {replay > 0 && <circle cx={sx(ball[0])} cy={sy(ball[1])} r={8} fill="#C77A1A" stroke="#fff" strokeWidth="2" />}
                <line x1={sx(0)} y1={sy(l.height)} x2={sx(0) + 40 * Math.cos((l.angle * Math.PI) / 180)} y2={sy(l.height) - 40 * Math.sin((l.angle * Math.PI) / 180)} stroke="#1C1C1E" strokeWidth="5" strokeLinecap="round" />
              </g>
            )}
          />
          <div className="row">
            <button className="primary" onClick={() => setReplay((n) => n + 1)}>
              Launch
            </button>
            <button className="secondary" onClick={() => setRuns((r) => [...r, cur].slice(-3))}>
              Keep this path
            </button>
            {runs.length > 0 && (
              <button className="link" onClick={() => setRuns([])}>
                Clear kept paths
              </button>
            )}
            {replay > 0 && <span className="muted small">t = {t.toFixed(2)} s</span>}
          </div>
          <Readouts
            rows={[
              ["Range", `${r2(cur.range)} m`],
              ["Peak height", `${r2(cur.peak)} m`],
              ["Time in the air", `${r2(cur.time)} s`],
              ["Landing speed", `${r2(cur.impact)} m/s`],
            ]}
          />
          {runs.length > 0 && (
            <table className="runs">
              <thead>
                <tr>
                  <th>Kept path</th>
                  <th>Speed, angle</th>
                  <th>Range</th>
                  <th>Peak</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r, i) => (
                  <tr key={i}>
                    <th scope="row" style={{ color: PALETTE[(i + 1) % 4] }}>
                      Run {i + 1}
                    </th>
                    <td>
                      {r.launch.speed} m/s, {r.launch.angle}°{r.launch.drag ? ", with drag" : ""}
                      {r.launch.g !== 9.8 ? `, g = ${r.launch.g}` : ""}
                    </td>
                    <td>{r2(r.range)} m</td>
                    <td>{r2(r.peak)} m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      <aside className="col-side">
        <div className="card controls">
          <Slider label="Speed" value={l.speed} min={1} max={60} step={0.5} unit="m/s" onChange={(speed) => set({ speed })} />
          <Slider label="Angle" value={l.angle} min={0} max={90} step={1} unit="°" onChange={(angle) => set({ angle })} />
          <Slider label="Height" value={l.height} min={0} max={50} step={0.5} unit="m" onChange={(height) => set({ height })} />
          <label className="label" htmlFor="mo-world">
            Gravity
          </label>
          <select id="mo-world" className="pg-select" value={l.g} onChange={(e) => set({ g: Number(e.target.value) })}>
            {WORLDS.map((w) => (
              <option key={w.name} value={w.g}>
                {w.name} ({w.g} m/s²)
              </option>
            ))}
          </select>
          <label className="label" htmlFor="mo-ball">
            Air resistance
          </label>
          <select id="mo-ball" className="pg-select" value={l.drag} onChange={(e) => set({ drag: Number(e.target.value) })}>
            {BALLS.map((b) => (
              <option key={b.name} value={b.drag}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="card">
          <div className="card-title">Things to try</div>
          <ul className="notes small">
            <li>Which angle goes farthest with no air? Keep 30°, 45° and 60° and compare.</li>
            <li>Now turn on air resistance. Is 45° still the best angle?</li>
            <li>Launch from a cliff. Does the best angle go up or down?</li>
            <li>On the Moon, how much farther does the same throw go?</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
