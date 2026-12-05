import { waves, type WaveInstance, type WaveResponse } from "@academic-benchmark/labs";
import { Tex } from "../Tex.tsx";
import { Plot, type Curve } from "./Plot.tsx";
import type { BenchProps, Workbench } from "./workbench.ts";

const { value, initialWaveResponse, X_STEP, Y_STEP } = waves;
type Point = [number, number];

const snap = (v: number, s: number) => Math.round(Math.round(v / s) * s * 1e6) / 1e6;
const deg = (x: number) => `${x}°`;

/** The unit circle with the point at `angle` degrees. */
function UnitCircle({ angle, fn, done }: { angle: number; fn: "sin" | "cos"; done: boolean }) {
  const R = 70;
  const a = (angle * Math.PI) / 180;
  const px = 100 + R * Math.cos(a);
  const py = 100 - R * Math.sin(a);
  const arc = `M${100 + 22},100 A22,22 0 ${angle > 180 ? 1 : 0},0 ${100 + 22 * Math.cos(a)},${100 - 22 * Math.sin(a)}`;
  return (
    <svg viewBox="0 0 200 200" className="unit-circle" role="img" aria-label={`Unit circle with a point at ${angle} degrees`}>
      <line x1="15" x2="185" y1="100" y2="100" stroke="#8A8C91" />
      <line y1="15" y2="185" x1="100" x2="100" stroke="#8A8C91" />
      <circle cx="100" cy="100" r={R} fill="none" stroke="#45474C" strokeWidth="2" />
      {angle % 360 !== 0 && <path d={arc} fill="none" stroke="#C77A1A" strokeWidth="2" />}
      <line x1="100" y1="100" x2={px} y2={py} stroke="#C77A1A" strokeWidth="3" />
      {done && (fn === "sin" ? <line x1={px} x2={px} y1="100" y2={py} stroke="#1E7B45" strokeWidth="3" strokeDasharray="4 4" /> : <line x1="100" x2={px} y1={py} y2={py} stroke="#1E7B45" strokeWidth="3" strokeDasharray="4 4" />)}
      <circle cx={px} cy={py} r="6" fill="#C77A1A" />
      <text x="128" y="94" className="tick">{angle}°</text>
      <text x="172" y="116" className="tick">1</text>
    </svg>
  );
}

function WavesView({ instance, response, onChange, feedback }: BenchProps<WaveInstance, WaveResponse>) {
  const done = !!feedback;
  const pts = response.points;
  const { view } = instance;
  const A = instance.mode === "sketch" ? instance.A : 1;
  const B = instance.mode === "sketch" ? instance.B : 1;
  const curves: Curve[] = [];
  const period = 360 / B;
  if (done) curves.push({ kind: "answer", fn: (x) => (x < 0 || x > (instance.mode === "sketch" ? period : 360) ? NaN : value(instance.fn, x, A, B)) });
  if (instance.mode === "sketch" && pts.length > 1) {
    const s = [...pts].sort((a, b) => a[0] - b[0]);
    curves.push({
      kind: "student",
      fn: (x) => {
        for (let i = 1; i < s.length; i++) if (x >= s[i - 1]![0] && x <= s[i]![0]) return s[i - 1]![1] + ((s[i]![1] - s[i - 1]![1]) * (x - s[i - 1]![0])) / (s[i]![0] - s[i - 1]![0] || 1);
        return NaN;
      },
    });
  }
  const plot = (
    <Plot
      view={view}
      curves={curves}
      axes={{ x: "θ", y: `${instance.fn} θ` }}
      xLabel={deg}
      label={`Graph of ${instance.fn}. ${instance.goal}`}
      handles={
        done
          ? []
          : pts.map(([x, y], i) => ({
              x,
              y,
              label: `Point ${i + 1}: drag to set angle and value`,
              stepX: X_STEP,
              stepY: Y_STEP,
              onMove: (nx: number, ny: number) => {
                const next = pts.map((p) => [...p] as Point);
                next[i] = [Math.min(360, Math.max(0, snap(nx, X_STEP))), Math.min(view.yMax, Math.max(view.yMin, snap(ny, Y_STEP)))];
                onChange({ points: next });
              },
            }))
      }
      points={done ? pts : []}
    />
  );
  return (
    <div className="bench">
      {instance.mode === "unwrap" ? (
        <div className="wave-row">
          <UnitCircle angle={instance.angle} fn={instance.fn} done={done} />
          <div className="grow">{plot}</div>
        </div>
      ) : (
        plot
      )}
      <div className="legend small muted">
        <span>
          Your point{pts.length > 1 ? "s" : ""}: {pts.map(([x, y]) => `(${x}°, ${y})`).join("  ")}
        </span>
        {done ? <span><i className="sw answer" /> The wave</span> : <span>The wave appears when you check. Drag the blue dot{pts.length > 1 ? "s" : ""}; arrow keys work too.</span>}
      </div>
      {instance.mode === "sketch" && (
        <div className="small muted">
          Graphing <Tex latex={`y = ${A === 1 ? "" : A}\\${instance.fn}(${B === 1 ? "" : B}\\theta)`} />
        </div>
      )}
    </div>
  );
}

export const wavesBench: Workbench<WaveInstance, WaveResponse> = {
  initial: initialWaveResponse,
  View: WavesView,
};
