import { motion, type MotionInstance, type MotionResponse } from "@academic-benchmark/labs";
import { Plot, type Curve, type Handle } from "./Plot.tsx";
import type { BenchProps, Workbench } from "./workbench.ts";

const { VARIABLES, OPTIONS, range, peak, trajectory, expectedValue, slopeThroughOrigin, initialResponse, n2 } = motion;
type Launch = motion.Launch;

/** The ground, plus a ledge when the launch is from a height. */
function ground(l: Launch): Curve {
  return { kind: "base", fn: (x) => (x <= 0 ? l.height : 0) };
}

function ExperimentView(props: BenchProps<MotionInstance, MotionResponse>) {
  const { instance } = props;
  if (instance.mode === "aim") return <AimView {...props} instance={instance} />;
  if (instance.mode === "fair-test") return <FairTestView {...props} instance={instance} />;
  return <PredictView {...props} instance={instance} />;
}

type Of<M extends MotionInstance["mode"]> = Extract<MotionInstance, { mode: M }>;

function AimView({ instance, response, onChange, feedback }: BenchProps<MotionInstance, MotionResponse> & { instance: Of<"aim"> }) {
  const done = !!feedback;
  const l = "launch" in response ? response.launch : instance.launch;
  const { x, halfWidth } = instance.target;
  const field = instance.view;
  const curves: Curve[] = [ground(l)];
  if (done) curves.push({ kind: feedback.correct ? "answer" : "student", fn: trajectory(l) });
  const spec = instance.solveFor === "angle" ? { name: "angle" as const, label: "Angle", unit: "°", min: 5, max: 85, step: 1 } : { name: "speed" as const, label: "Speed", unit: "m/s", min: 5, max: 30, step: 0.5 };
  return (
    <div className="bench">
      <Plot view={field} curves={curves} points={[[x, 0]]} label={`Launch field. ${instance.goal}`} axes={{ x: "distance (m)", y: "height (m)" }} />
      <div className="legend small muted">
        <span><i className="sw point" /> Target ({n2(x - halfWidth)} to {n2(x + halfWidth)} m)</span>
        <span><i className="sw student" /> Flight (shown after launch)</span>
      </div>
      <div className="controls">
        <div className="small muted">
          {instance.solveFor === "angle" ? `Speed is fixed at ${l.speed} m/s.` : `Angle is fixed at ${l.angle}°.`} Work it out first; the launch is the check.
        </div>
        <label className="slider wide">
          <span className="slider-name">{spec.label}</span>
          <input
            type="range"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={l[spec.name]}
            disabled={done}
            onChange={(e) => onChange({ launch: { ...l, [spec.name]: Number(e.target.value) } })}
          />
          <span className="slider-value">
            {l[spec.name]} {spec.unit}
          </span>
        </label>
      </div>
    </div>
  );
}

function PredictView({ instance, response, onChange, feedback }: BenchProps<MotionInstance, MotionResponse> & { instance: Of<"predict" | "fit"> }) {
  const done = !!feedback;
  const text = "value" in response ? response.value : "";
  const unit = instance.mode === "fit" ? instance.unit : instance.ask === "time" ? "s" : "m";
  // Mark your prediction on the graph by dragging, or type it. Nothing is simulated until you check.
  const guess = text.trim() === "" ? undefined : Number(text);
  const v = instance.view;
  const clampTo = (x: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, x)) * 10) / 10;
  const set = (x: number) => onChange({ value: String(x) });
  const handle: Handle | undefined = done
    ? undefined
    : instance.mode === "fit"
      ? { x: instance.askAt, y: Number.isFinite(guess) ? guess! : (v.yMin + v.yMax) / 2, label: `Drag up or down to predict at ${instance.askAt}`, stepX: 0, stepY: 0.1, onMove: (_x, y) => set(clampTo(y, Math.max(0, v.yMin), v.yMax)) }
      : instance.ask === "range"
        ? { x: Number.isFinite(guess) ? guess! : v.xMax / 2, y: 0, label: "Drag along the ground to where it lands", stepX: 0.1, stepY: 0, onMove: (x) => set(clampTo(x, 0, v.xMax)) }
        : instance.ask === "peak"
          ? { x: 0, y: Number.isFinite(guess) ? guess! : v.yMax / 2, label: "Drag up or down to the highest point", stepX: 0, stepY: 0.1, onMove: (_x, y) => set(clampTo(y, 0, v.yMax)) }
          : undefined;
  let plot;
  if (instance.mode === "fit") {
    const k = slopeThroughOrigin(instance.data);
    const curves: Curve[] = done ? [{ kind: "answer", fn: (x) => (x >= 0 ? k * x : NaN) }] : [];
    const asked: [number, number][] = done ? [[instance.askAt, expectedValue(instance)]] : [];
    plot = (
      <>
        <Plot view={instance.view} curves={curves} dots={instance.data} points={asked} handle={handle} label={`Data plot. ${instance.goal}`} axes={{ x: instance.xLabel, y: instance.yLabel }} />
        <div className="legend small muted">
          <span><i className="sw dot" /> Measurements</span>
          {done ? <span><i className="sw answer" /> Trend and prediction</span> : <span>Drag the blue dot to your prediction, or type it below.</span>}
        </div>
      </>
    );
  } else {
    const l = instance.launch;
    plot = (
      <>
        <Plot
          view={instance.view}
          curves={[ground(l), ...(done ? [{ kind: "answer" as const, fn: trajectory(l) }] : [])]}
          points={done ? [[range(l), 0]] : []}
          handle={handle}
          label={`Launch field. ${instance.goal}`}
          axes={{ x: "distance (m)", y: "height (m)" }}
        />
        <div className="legend small muted">{done ? <span><i className="sw answer" /> What actually happened</span> : <span>Predict first. The run plays when you check.{handle ? " Drag the blue dot to mark your prediction, or type it below." : ""}</span>}</div>
      </>
    );
  }
  return (
    <div className="bench">
      {plot}
      <div className="controls">
        <label htmlFor="prediction" className="label">
          Your prediction ({unit})
        </label>
        <input
          id="prediction"
          className="text-input"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          disabled={done}
          placeholder="e.g. 12.5"
          onChange={(e) => onChange({ value: e.target.value })}
        />
      </div>
    </div>
  );
}

function FairTestView({ instance, response, onChange, feedback }: BenchProps<MotionInstance, MotionResponse> & { instance: Of<"fair-test"> }) {
  const done = !!feedback;
  const runs = "runs" in response ? response.runs : instance.start;
  const set = (i: 0 | 1, v: motion.Variable, value: number) => {
    const next: [Launch, Launch] = [{ ...runs[0] }, { ...runs[1] }];
    next[i] = { ...next[i], [v]: value };
    onChange({ runs: next });
  };
  const curves: Curve[] = [{ kind: "base", fn: (x) => (x <= 0 ? Math.max(runs[0].height, runs[1].height) : 0) }];
  if (done) curves.push({ kind: "student", fn: trajectory(runs[0]) }, { kind: "answer", fn: trajectory(runs[1]) });
  return (
    <div className="bench">
      <table className="runs">
        <thead>
          <tr>
            <th />
            <th>Run A</th>
            <th>Run B</th>
          </tr>
        </thead>
        <tbody>
          {VARIABLES.map((v) => {
            const differs = runs[0][v.id] !== runs[1][v.id];
            return (
              <tr key={v.id} className={v.id === instance.variable ? "tested" : undefined}>
                <th scope="row">
                  {v.label}
                  {v.id === instance.variable && <span className="pill">testing</span>}
                </th>
                {([0, 1] as const).map((i) => (
                  <td key={i}>
                    <select
                      aria-label={`Run ${i ? "B" : "A"} ${v.label}`}
                      value={runs[i][v.id]}
                      disabled={done}
                      className={differs ? "differs" : undefined}
                      onChange={(e) => set(i, v.id, Number(e.target.value))}
                    >
                      {OPTIONS[v.id].map((o) => (
                        <option key={o} value={o}>
                          {o} {v.unit}
                        </option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="small muted">Highlighted settings differ between the runs.</div>
      {done && (
        <>
          <Plot
            view={{
              ...instance.view,
              xMax: Math.max(instance.view.xMax, Math.ceil((Math.max(range(runs[0]), range(runs[1])) * 1.1) / 5) * 5),
              yMax: Math.max(instance.view.yMax, Math.ceil((Math.max(peak(runs[0]), peak(runs[1])) * 1.15) / 5) * 5),
            }} curves={curves} label="Both runs" axes={{ x: "distance (m)", y: "height (m)" }} />
          <div className="legend small muted">
            <span><i className="sw student" /> Run A: {n2(range(runs[0]))} m</span>
            <span><i className="sw answer" /> Run B: {n2(range(runs[1]))} m</span>
          </div>
        </>
      )}
    </div>
  );
}

export const experimentBench: Workbench<MotionInstance, MotionResponse> = {
  initial: initialResponse,
  View: ExperimentView,
  checkLabel: (i) => (i.mode === "aim" ? "Launch" : i.mode === "fair-test" ? "Run both" : "Check prediction"),
};
