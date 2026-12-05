import { motionGraphs, type MotionGraphInstance, type MotionGraphResponse } from "@academic-benchmark/labs";
import { Plot, type Curve } from "./Plot.tsx";
import type { BenchProps, Workbench } from "./workbench.ts";

const { positionAt, velocityAt, corners, initialMGResponse } = motionGraphs;
type Point = [number, number];

/** Polyline through points, NaN outside its time range. */
function polyline(pts: Point[]): (t: number) => number {
  return (t) => {
    for (let i = 1; i < pts.length; i++) {
      const [t0, x0] = pts[i - 1]!;
      const [t1, x1] = pts[i]!;
      if (t >= t0 && t <= t1) return t1 === t0 ? x1 : x0 + ((x1 - x0) * (t - t0)) / (t1 - t0);
    }
    return NaN;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function MotionGraphsView({ instance, response, onChange, feedback }: BenchProps<MotionGraphInstance, MotionGraphResponse>) {
  const done = !!feedback;
  const axes = instance.mode === "displacement" ? { x: "time (s)", y: "velocity (m/s)" } : { x: "time (s)", y: "position (m)" };

  if (instance.mode === "build") {
    const pts = "points" in response ? response.points : [];
    const start: Point = [0, instance.walk.start];
    const sorted = [start, ...[...pts].sort((a, b) => a[0] - b[0])];
    const curves: Curve[] = [{ kind: "student", fn: polyline(sorted) }];
    if (done) curves.push({ kind: "answer", fn: positionAt(instance.walk) });
    return (
      <div className="bench">
        <Plot
          view={instance.view}
          curves={curves}
          points={[start]}
          axes={axes}
          label={`Position-time graph. ${instance.goal}`}
          handles={
            done
              ? []
              : pts.map(([t, x], i) => ({
                  x: t,
                  y: x,
                  label: `Corner ${i + 1}: drag to set time and position`,
                  stepX: 1,
                  stepY: 1,
                  onMove: (nt: number, nx: number) => {
                    const next = pts.map((p) => [...p] as Point);
                    next[i] = [clamp(Math.round(nt), 1, 10), clamp(Math.round(nx), 0, 10)];
                    onChange({ points: next });
                  },
                }))
          }
        />
        <div className="legend small muted">
          <span><i className="sw point" /> Start ({instance.walk.start} m)</span>
          <span><i className="sw student" /> Your graph</span>
          {done && <span><i className="sw answer" /> The walk</span>}
          {!done && <span>Drag the blue corners, or focus one and use arrow keys.</span>}
        </div>
      </div>
    );
  }

  const graph =
    instance.mode === "displacement" ? (
      <Plot
        view={instance.view}
        curves={[{ kind: "base", fn: velocityAt(instance.walk) }]}
        axes={axes}
        label="Velocity-time graph"
        overlay={(sx, sy) => {
          let t = 0;
          return instance.walk.legs.map((l, i) => {
            const x = sx(t);
            t += l.dt;
            return <rect key={i} x={x} width={sx(t) - x} y={Math.min(sy(l.v), sy(0))} height={Math.abs(sy(l.v) - sy(0))} fill={l.v >= 0 ? "#2F5FB8" : "#C77A1A"} opacity={0.12} />;
          });
        }}
      />
    ) : (
      <Plot view={instance.view} curves={[{ kind: "base", fn: positionAt(instance.walk) }]} points={instance.mode === "speed" ? corners(instance.walk).slice(instance.leg, instance.leg + 2) : []} axes={axes} label="Position-time graph" />
    );

  if (instance.mode === "story") {
    const choice = "choice" in response ? response.choice : undefined;
    return (
      <div className="bench">
        {graph}
        <fieldset className="choices" disabled={done}>
          <legend className="sr-only">Stories</legend>
          {instance.choices.map((c, i) => {
            const state = done ? (i === instance.answer ? "right" : i === choice ? "wrong" : "") : choice === i ? "picked" : "";
            return (
              <label key={i} className={`choice ${state}`}>
                <input type="radio" name="story" checked={choice === i} onChange={() => onChange({ choice: i })} />
                <span className="letter">{String.fromCharCode(65 + i)}</span>
                <span>{c}</span>
              </label>
            );
          })}
        </fieldset>
      </div>
    );
  }

  const text = "value" in response ? response.value : "";
  return (
    <div className="bench">
      {graph}
      {instance.mode === "speed" && <div className="legend small muted"><span><i className="sw point" /> Ends of the part asked about</span></div>}
      <div className="controls">
        <label htmlFor="mg-value" className="label">
          Your answer ({instance.mode === "speed" ? "m/s" : "m"})
        </label>
        <input id="mg-value" className="text-input" inputMode="decimal" autoComplete="off" value={text} disabled={done} placeholder="e.g. 2" onChange={(e) => onChange({ value: e.target.value })} />
      </div>
    </div>
  );
}

export const motionGraphsBench: Workbench<MotionGraphInstance, MotionGraphResponse> = {
  initial: initialMGResponse,
  View: MotionGraphsView,
};
