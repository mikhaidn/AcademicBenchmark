import { stats, type StatsInstance, type StatsResponse } from "@academic-benchmark/labs";
import type { ReactNode } from "react";
import { Plot, type Curve } from "./Plot.tsx";
import type { BenchProps, Workbench } from "./workbench.ts";

const { CORRELATIONS, binCounts, fiveNumber, leastSquares, initialStatsResponse } = stats;
type Point = [number, number];
type Scale = (v: number) => number;

/** A horizontal box plot between y0 and y1. */
function boxPlot(sx: Scale, sy: Scale, s: number[], y0: number, y1: number, color: string, dashed = false): ReactNode {
  const [mn, q1, md, q3, mx] = [...s].sort((a, b) => a - b) as [number, number, number, number, number];
  const mid = (y0 + y1) / 2;
  const dash = dashed ? "5 4" : undefined;
  return (
    <g stroke={color} strokeWidth="2.5" fill="none" strokeDasharray={dash}>
      <line x1={sx(mn)} x2={sx(q1)} y1={sy(mid)} y2={sy(mid)} />
      <line x1={sx(q3)} x2={sx(mx)} y1={sy(mid)} y2={sy(mid)} />
      <line x1={sx(mn)} x2={sx(mn)} y1={sy(y0 + 0.2)} y2={sy(y1 - 0.2)} />
      <line x1={sx(mx)} x2={sx(mx)} y1={sy(y0 + 0.2)} y2={sy(y1 - 0.2)} />
      <rect x={sx(q1)} width={Math.max(0, sx(q3) - sx(q1))} y={sy(y1)} height={sy(y0) - sy(y1)} fill={color} fillOpacity={0.08} />
      <line x1={sx(md)} x2={sx(md)} y1={sy(y0)} y2={sy(y1)} strokeWidth="3.5" />
    </g>
  );
}

function StatsView({ instance, response, onChange, feedback }: BenchProps<StatsInstance, StatsResponse>) {
  const done = !!feedback;

  if (instance.mode === "histogram") {
    const heights = "heights" in response ? response.heights : [];
    const want = binCounts(instance.data, instance.lo, instance.width, instance.bins);
    const { lo, width } = instance;
    return (
      <div className="bench">
        <Plot
          view={instance.view}
          curves={[]}
          axes={{ x: instance.context, y: "count" }}
          label={`Histogram builder. ${instance.goal}`}
          overlay={(sx, sy) => (
            <>
              {heights.map((h, i) => (
                <rect key={i} x={sx(lo + i * width) + 2} width={sx(lo + (i + 1) * width) - sx(lo + i * width) - 4} y={sy(h)} height={sy(0) - sy(h)} fill="#2F5FB8" fillOpacity={0.35} stroke="#2F5FB8" strokeWidth="2" />
              ))}
              {done &&
                want.map((h, i) => (
                  <rect key={`a${i}`} x={sx(lo + i * width) + 2} width={sx(lo + (i + 1) * width) - sx(lo + i * width) - 4} y={sy(h)} height={sy(0) - sy(h)} fill="none" stroke="#1E7B45" strokeWidth="2.5" strokeDasharray="6 5" />
                ))}
            </>
          )}
          handles={
            done
              ? []
              : heights.map((h, i) => ({
                  x: lo + (i + 0.5) * width,
                  y: h,
                  label: `Bar ${lo + i * width} to ${lo + (i + 1) * width - 1}: drag to set the count`,
                  stepX: 0,
                  stepY: 1,
                  onMove: (_x: number, y: number) => {
                    const next = [...heights];
                    next[i] = Math.max(0, Math.min(instance.view.yMax, Math.round(y)));
                    onChange({ heights: next });
                  },
                }))
          }
        />
        <div className="legend small muted">
          <span>Bars cover {lo}–{lo + width - 1}, {lo + width}–{lo + 2 * width - 1}, …</span>
          {done ? <span><i className="sw answer" /> Correct counts</span> : <span>Drag each bar's dot up or down; arrow keys work too.</span>}
        </div>
      </div>
    );
  }

  if (instance.mode === "boxplot") {
    const summary = "summary" in response ? response.summary : [];
    return (
      <div className="bench">
        <Plot
          view={instance.view}
          curves={[]}
          axes={{ x: instance.context, y: "" }}
          yLabel={() => ""}
          label={`Box plot builder. ${instance.goal}`}
          overlay={(sx, sy) => (
            <>
              {boxPlot(sx, sy, summary, 0.4, 1.6, "#2F5FB8")}
              {done && boxPlot(sx, sy, fiveNumber(instance.data), -1.6, -0.4, "#1E7B45", true)}
            </>
          )}
          handles={
            done
              ? []
              : summary.map((v, i) => ({
                  x: v,
                  y: 2.4,
                  label: `Marker ${i + 1}: drag along the number line`,
                  stepX: 1,
                  stepY: 0,
                  onMove: (x: number) => {
                    const next = [...summary];
                    next[i] = Math.max(instance.view.xMin, Math.min(instance.view.xMax, Math.round(x)));
                    onChange({ summary: next });
                  },
                }))
          }
        />
        <div className="legend small muted">
          <span>Your markers: {[...summary].sort((a, b) => a - b).join(", ")}</span>
          {done && <span><i className="sw answer" /> Correct box plot</span>}
        </div>
      </div>
    );
  }

  if (instance.mode === "correlation") {
    const choice = "choice" in response ? response.choice : undefined;
    return (
      <div className="bench">
        <Plot view={instance.view} curves={[]} dots={instance.points} axes={instance.axes} label="Scatter plot" xLabel={() => ""} yLabel={() => ""} />
        <fieldset className="choices" disabled={done}>
          <legend className="sr-only">Relationship</legend>
          {CORRELATIONS.map((c, i) => {
            const state = done ? (c === instance.answer ? "right" : c === choice ? "wrong" : "") : choice === c ? "picked" : "";
            return (
              <label key={c} className={`choice ${state}`}>
                <input type="radio" name="corr" checked={choice === c} onChange={() => onChange({ choice: c })} />
                <span className="letter">{String.fromCharCode(65 + i)}</span>
                <span>{c}</span>
              </label>
            );
          })}
        </fieldset>
      </div>
    );
  }

  const line = "line" in response ? response.line : ([[1, 5], [9, 5]] as [Point, Point]);
  const [[x1, y1], [x2, y2]] = line;
  const m = x2 === x1 ? 0 : (y2 - y1) / (x2 - x1);
  const curves: Curve[] = [{ kind: "student", fn: (x) => y1 + m * (x - x1) }];
  if (done) {
    const ls = leastSquares(instance.points);
    curves.push({ kind: "answer", fn: (x) => ls.m * x + ls.b });
  }
  return (
    <div className="bench">
      <Plot
        view={instance.view}
        curves={curves}
        dots={instance.points}
        axes={instance.axes}
        xLabel={() => ""}
        yLabel={() => ""}
        label={`Scatter plot. ${instance.goal}`}
        handles={
          done
            ? []
            : line.map(([x, y], i) => ({
                x,
                y,
                label: `Line end ${i + 1}`,
                stepX: 0.5,
                stepY: 0.1,
                onMove: (nx: number, ny: number) => {
                  const next = line.map((p) => [...p] as Point) as [Point, Point];
                  next[i] = [Math.round(Math.max(0, Math.min(10, nx)) * 2) / 2, Math.round(Math.max(0, Math.min(10, ny)) * 10) / 10];
                  if (next[0][0] === next[1][0]) return;
                  onChange({ line: next });
                },
              }))
        }
      />
      <div className="legend small muted">
        <span><i className="sw dot" /> Data</span>
        <span><i className="sw student" /> Your line</span>
        {done ? <span><i className="sw answer" /> Best-fit line</span> : <span>Drag the two blue dots.</span>}
      </div>
    </div>
  );
}

export const statsBench: Workbench<StatsInstance, StatsResponse> = {
  initial: initialStatsResponse,
  View: StatsView,
};
