import { views } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { SketchView } from "../../labs/predict/SketchView.tsx";
import { Readouts } from "../ui.tsx";

type Pt = views.Pt;

/** Shapes to constrain, in mm. Dimensions are deliberately unequal so equal/parallel only hold where intended. */
const SHAPES: { name: string; points: Pt[] }[] = [
  { name: "Rectangle", points: [[0, 0], [50, 0], [50, 30], [0, 30]] },
  { name: "Square", points: [[0, 0], [40, 0], [40, 40], [0, 40]] },
  { name: "L-shape", points: [[0, 0], [60, 0], [60, 15], [27, 15], [27, 35], [0, 35]] },
  { name: "Triangle", points: [[0, 0], [50, 0], [15, 30]] },
  { name: "Right triangle", points: [[0, 0], [50, 0], [0, 30]] },
  { name: "Trapezoid", points: [[0, 0], [60, 0], [45, 30], [12, 30]] },
  { name: "Parallelogram", points: [[0, 0], [50, 0], [65, 25], [15, 25]] },
];

const key = (c: views.Constraint) => JSON.stringify(c);

/** Toggle constraints on a sketch and watch the degrees of freedom and free motions change. */
export function SketchSandbox() {
  const [shape, setShape] = useState(0);
  const [on, setOn] = useState<Set<string>>(new Set());
  const base: views.Sketch = useMemo(() => {
    const points = SHAPES[shape]!.points;
    return { points, lines: points.map((_, i) => [i, (i + 1) % points.length] as [number, number]), constraints: [] };
  }, [shape]);
  const options = useMemo(() => views.candidates(base), [base]);
  const chosen = options.filter((c) => on.has(key(c)));
  const sketch = { ...base, constraints: chosen };
  const free = views.dof(sketch);
  const motions = views.freeMotions(sketch);
  // Walk the constraints in the order listed: one that removes no freedom beyond those before it is redundant,
  // which CAD tools flag as over-constraining.
  const redundant = new Set<string>();
  chosen.reduce((prevDof, c, i) => {
    const d = views.dof(sketch, chosen.slice(0, i + 1));
    if (d === prevDof) redundant.add(key(c));
    return d;
  }, 2 * base.points.length);
  const toggle = (c: views.Constraint) =>
    setOn((s) => {
      const n = new Set(s);
      if (n.has(key(c))) n.delete(key(c));
      else n.add(key(c));
      return n;
    });

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <SketchView scene={{ kind: "sketch", sketch, proposal: { type: "fix", p: 0 }, motions }} revealed />
          <Readouts
            rows={[
              ["Degrees of freedom", String(free)],
              ["Status", free === 0 ? "Fully defined" : `${free} way${free === 1 ? "" : "s"} left to move`],
              ["Redundant constraints", redundant.size ? String(redundant.size) : "none"],
            ]}
          />
          <div className="muted small">Each point starts with 2 degrees of freedom (x and y). Each useful constraint removes one or two; a redundant one removes nothing, and a real CAD tool would warn that the sketch is over-constrained.</div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card controls">
          <label className="label" htmlFor="sk-shape">
            Sketch
          </label>
          <select
            id="sk-shape"
            className="pg-select"
            value={shape}
            onChange={(e) => {
              setShape(Number(e.target.value));
              setOn(new Set());
            }}
          >
            {SHAPES.map((s, i) => (
              <option key={s.name} value={i}>
                {s.name}
              </option>
            ))}
          </select>
          <div className="label">Constraints (each already true of the drawing)</div>
          <div className="pg-constraints">
            {options.map((c) => (
              <label key={key(c)} className="small">
                <input type="checkbox" checked={on.has(key(c))} onChange={() => toggle(c)} /> {views.describe(c, base)}
                {redundant.has(key(c)) && <span className="pill warn-pill">redundant</span>}
              </label>
            ))}
          </div>
          <div className="row">
            <button className="link" onClick={() => setOn(new Set(options.map(key)))}>
              Add all
            </button>
            <button className="link" onClick={() => setOn(new Set())}>
              Clear
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
