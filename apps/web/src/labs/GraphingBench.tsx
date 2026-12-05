import { graphing, type GraphInstance, type GraphResponse } from "@academic-benchmark/labs";
import { previewInput, plotFunction } from "@academic-benchmark/engine";
import { useMemo } from "react";
import { Tex } from "../Tex.tsx";
import { Plot, type Curve } from "./Plot.tsx";
import type { BenchProps, Workbench } from "./workbench.ts";

const { FAMILIES, snap, num, targetFn, targetLatex } = graphing;

function GraphingView({ instance, response, onChange, feedback, preview }: BenchProps<GraphInstance, GraphResponse>) {
  const done = !!feedback;
  const fam = instance.mode === "tangent" ? FAMILIES.linear : FAMILIES[instance.family];
  const params = "params" in response ? response.params : undefined;
  const text = "text" in response ? response.text : "";
  const typed = useMemo(() => (text ? plotFunction(text) : undefined), [text]);
  const typedLatex = text ? previewInput(text.replace(/^\s*(y|f\(x\))\s*=\s*/i, "")) : undefined;

  const curves: Curve[] = [];
  if (instance.base) {
    const b = FAMILIES[instance.base.family];
    curves.push({ kind: "base", fn: (x) => b.f(instance.base!.params, x) });
  }
  if (instance.mode === "match" || instance.mode === "rule") curves.push({ kind: "target", fn: targetFn(instance) });
  else if (done) curves.push({ kind: "answer", fn: targetFn(instance) });
  // Your curve stays hidden until you check (or pay to preview it): read the graph, don't line it up by eye.
  const showMine = done || preview;
  if (params && showMine) curves.push({ kind: "student", fn: (x) => fam.f(params, x) });
  if (typed && showMine) curves.push({ kind: "student", fn: typed });

  const set = (name: string, v: number) => {
    if (!params || done) return;
    const spec = fam.params.find((p) => p.name === name)!;
    onChange({ params: { ...params, [name]: snap(spec, v) } });
  };
  const h = fam.handle && params && !done ? fam.handle : undefined;
  const hx = h && fam.params.find((p) => p.name === h.x)!;
  const hy = h && fam.params.find((p) => p.name === h.y)!;

  return (
    <div className="bench">
      <Plot
        view={instance.view}
        curves={curves}
        points={instance.points}
        label={`Graph. ${instance.goal}`}
        handle={
          h && hx && hy
            ? {
                x: params![h.x]!,
                y: params![h.y]!,
                label: `Drag to set ${h.x} and ${h.y}`,
                stepX: hx.step,
                stepY: hy.step,
                onMove: (x, y) => onChange({ params: { ...params!, [h.x]: snap(hx, x), [h.y]: snap(hy, y) } }),
              }
            : undefined
        }
      />
      <div className="legend small muted">
        <span><i className="sw student" /> Yours{showMine ? "" : " (shown when you check)"}</span>
        {(instance.mode === "match" || instance.mode === "rule") && <span><i className="sw target" /> Target</span>}
        {instance.points.length > 0 && <span><i className="sw point" /> {instance.mode === "tangent" ? "Point of tangency" : "Points to hit"}</span>}
        {instance.base && <span><i className="sw base" /> Curve</span>}
        {done && instance.mode !== "match" && instance.mode !== "rule" && <span><i className="sw answer" /> Answer</span>}
        {h && <span>Drag the blue dot, or focus it and use arrow keys.</span>}
      </div>

      {params ? (
        <div className="controls">
          <div className="equation">
            <Tex latex={fam.latex(params)} />
          </div>
          {fam.params.map((p) => (
            <label key={p.name} className="slider">
              <span className="slider-name">
                <Tex latex={p.symbol} />
              </span>
              <input type="range" min={p.min} max={p.max} step={p.step} value={params[p.name]} disabled={done} onChange={(e) => set(p.name, Number(e.target.value))} />
              <span className="slider-value">{num(params[p.name]!)}</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="controls">
          <label htmlFor="rule" className="label">
            Your equation
          </label>
          <input
            id="rule"
            className="text-input"
            autoComplete="off"
            spellCheck={false}
            value={text}
            disabled={done}
            placeholder="e.g. y = 2(x - 1)^2 + 3 or |x + 2| - 1"
            onChange={(e) => onChange({ text: e.target.value })}
          />
          {typedLatex && !done && (
            <div className="preview muted">
              Reads as <Tex latex={typedLatex} />
            </div>
          )}
        </div>
      )}
      {done && (
        <div className="small muted">
          Target: <Tex latex={targetLatex(instance)} />
        </div>
      )}
    </div>
  );
}

export const graphingBench: Workbench<GraphInstance, GraphResponse> = {
  initial: (i) => (i.mode === "rule" ? { text: "" } : { params: { ...i.start } }),
  previewable: () => true,
  View: GraphingView,
};
