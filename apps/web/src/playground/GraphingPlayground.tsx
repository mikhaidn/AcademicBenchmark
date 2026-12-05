import { plotFunction, previewInput } from "@academic-benchmark/engine";
import { graphing } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { Plot, type Curve } from "../labs/Plot.tsx";
import { Tex } from "../Tex.tsx";
import { r3, Slider } from "./ui.tsx";

type Viewport = graphing.Viewport;

const COLORS = ["#2F5FB8", "#C77A1A", "#1E7B45", "#B3261E", "#7B4FB3", "#45474C"];
const PARAMS = ["a", "b", "c"] as const;
const KEY = "ab.playground.graphing.v1";
const HOME: Viewport = { xMin: -10, xMax: 10, yMin: -7, yMax: 7 };

/** Replace a, b, c with their slider values, leaving names like abs or cos alone. */
const PARAM_RE = /(?<![A-Za-z\\])([abc])(?![A-Za-wyz])/g;
export const substitute = (src: string, vals: Record<string, number>) => src.replace(PARAM_RE, (_, p: string) => `(${vals[p]})`);

function niceStep(span: number) {
  const raw = span / 12;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
}

interface Saved {
  exprs: { text: string; on: boolean }[];
  vals: Record<string, number>;
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s?.exprs?.length) return s;
  } catch {
    /* fresh */
  }
  return { exprs: [{ text: "a(x - b)^2 + c", on: true }, { text: "sin(x)", on: true }, { text: "", on: true }], vals: { a: 1, b: 0, c: 0 } };
}

const EXAMPLES = ["a(x - b)^2 + c", "ax + b", "a sin(bx) + c", "a e^(bx)", "a/(x - b) + c", "|x - a| + b", "sqrt(x)", "ln(x)", "x^3 - 3x", "floor(x)"];

/** A multi-function graphing calculator with parameter sliders and a trace point. */
export default function GraphingPlayground() {
  const [saved, setSaved] = useState<Saved>(load);
  const [view, setView] = useState<Viewport>(HOME);
  const [traceX, setTraceX] = useState(1);
  const { exprs, vals } = saved;
  const save = (s: Saved) => {
    setSaved(s);
    localStorage.setItem(KEY, JSON.stringify(s));
  };
  const setExpr = (i: number, patch: Partial<Saved["exprs"][number]>) => save({ ...saved, exprs: exprs.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  const fns = useMemo(() => exprs.map((e) => (e.text.trim() ? plotFunction(substitute(e.text, vals)) : undefined)), [exprs, vals]);
  const used = PARAMS.filter((p) => exprs.some((e) => e.on && [...e.text.matchAll(PARAM_RE)].some((m) => m[1] === p)));
  const curves: Curve[] = fns.flatMap((f, i) => (f && exprs[i]!.on ? [{ kind: "student" as const, fn: f, color: COLORS[i % COLORS.length] }] : []));
  const first = fns.findIndex((f, i) => f && exprs[i]!.on);
  const traceY = first >= 0 ? fns[first]!(traceX) : NaN;

  const step = niceStep(view.xMax - view.xMin);
  const stepY = niceStep(view.yMax - view.yMin);
  const zoom = (k: number) => {
    const cx = (view.xMin + view.xMax) / 2;
    const cy = (view.yMin + view.yMax) / 2;
    setView({ xMin: cx - ((cx - view.xMin) * k), xMax: cx + (view.xMax - cx) * k, yMin: cy - (cy - view.yMin) * k, yMax: cy + (view.yMax - cy) * k });
  };
  const pan = (dx: number, dy: number) => {
    const w = (view.xMax - view.xMin) * dx;
    const h = (view.yMax - view.yMin) * dy;
    setView({ xMin: view.xMin + w, xMax: view.xMax + w, yMin: view.yMin + h, yMax: view.yMax + h });
  };

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <Plot
            view={{ ...view, step, stepY }}
            curves={curves}
            label="Graphing calculator"
            xLabel={(x) => r3(x)}
            yLabel={(y) => r3(y)}
            handle={
              first >= 0 && Number.isFinite(traceY)
                ? { x: traceX, y: Math.max(view.yMin, Math.min(view.yMax, traceY)), label: "Trace point: drag along the first curve", stepX: step / 4, stepY: 0, onMove: (x) => setTraceX(Math.round(x / (step / 20)) * (step / 20)) }
                : undefined
            }
          />
          <div className="row">
            <button className="secondary" onClick={() => zoom(0.5)} aria-label="Zoom in">
              +
            </button>
            <button className="secondary" onClick={() => zoom(2)} aria-label="Zoom out">
              −
            </button>
            <button className="secondary" onClick={() => pan(-0.25, 0)} aria-label="Pan left">
              ←
            </button>
            <button className="secondary" onClick={() => pan(0.25, 0)} aria-label="Pan right">
              →
            </button>
            <button className="secondary" onClick={() => pan(0, 0.25)} aria-label="Pan up">
              ↑
            </button>
            <button className="secondary" onClick={() => pan(0, -0.25)} aria-label="Pan down">
              ↓
            </button>
            <button className="link" onClick={() => setView(HOME)}>
              Reset view
            </button>
          </div>
          <div className="small">
            <strong>Trace</strong> x = {r3(traceX)}
            {fns.map((f, i) =>
              f && exprs[i]!.on ? (
                <span key={i} className="pg-trace" style={{ color: COLORS[i % COLORS.length] }}>
                  {" "}
                  · y{i + 1} = {r3(f(traceX))}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card controls">
          <div className="card-title">Functions of x</div>
          {exprs.map((e, i) => {
            const bad = e.text.trim() && !fns[i];
            const tex = e.text.trim() ? previewInput(e.text.replace(/^\s*(y|f\(x\))\s*=\s*/i, "")) : undefined;
            return (
              <div key={i} className="pg-expr">
                <div className="row">
                  <input type="checkbox" aria-label={`Show function ${i + 1}`} checked={e.on} onChange={(ev) => setExpr(i, { on: ev.target.checked })} style={{ accentColor: COLORS[i % COLORS.length] }} />
                  <span className="strong" style={{ color: COLORS[i % COLORS.length] }}>
                    y{i + 1} =
                  </span>
                  <input className="text-input pg-expr-input" aria-label={`Function ${i + 1}`} spellCheck={false} autoComplete="off" value={e.text} onChange={(ev) => setExpr(i, { text: ev.target.value })} placeholder="e.g. x^2 - 3" />
                </div>
                {bad ? <div className="warn tiny">Can't graph that yet. Use x as the variable, and a, b, c for sliders.</div> : tex && <div className="muted tiny"><Tex latex={tex} /></div>}
              </div>
            );
          })}
          <div className="row">
            {exprs.length < 6 && (
              <button className="link" onClick={() => save({ ...saved, exprs: [...exprs, { text: "", on: true }] })}>
                Add a function
              </button>
            )}
            {exprs.length > 1 && (
              <button className="link" onClick={() => save({ ...saved, exprs: exprs.slice(0, -1) })}>
                Remove last
              </button>
            )}
          </div>
          {used.length > 0 && <div className="label">Sliders</div>}
          {used.map((p) => (
            <Slider key={p} label={p} value={vals[p] ?? 0} min={-10} max={10} step={0.1} onChange={(v) => save({ ...saved, vals: { ...vals, [p]: Math.round(v * 10) / 10 } })} />
          ))}
        </div>
        <div className="card">
          <div className="card-title">Try</div>
          <div className="pg-chips">
            {EXAMPLES.map((x) => (
              <button
                key={x}
                className="chip pg-chip"
                onClick={() => {
                  const i = exprs.findIndex((e) => !e.text.trim());
                  save({ ...saved, exprs: i >= 0 ? exprs.map((e, j) => (j === i ? { text: x, on: true } : e)) : [...exprs.slice(0, 5), { text: x, on: true }] });
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <div className="muted small">Use a, b and c anywhere to get a slider for each. Functions: sin, cos, tan, sqrt, ln, log, e^x, |x|, floor.</div>
        </div>
      </aside>
    </div>
  );
}
