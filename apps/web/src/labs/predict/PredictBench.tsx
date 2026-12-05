import { predict, type ChartScene, type PredictInstance, type PredictResponse, type Question } from "@academic-benchmark/labs";
import type { circuits, mechanics, views } from "@academic-benchmark/labs";
import type { ReactNode } from "react";
import type { BenchProps, Workbench } from "../workbench.ts";
import { Chart } from "./Chart.tsx";
import { CircuitView } from "./CircuitView.tsx";
import { BeamView, GearView, TrussView } from "./MechViews.tsx";
import { SketchView } from "./SketchView.tsx";
import { ViewsView } from "./ViewsView.tsx";

type Scene = circuits.CircuitScene | mechanics.MechScene | ChartScene | views.ViewsScene | views.SketchScene;

function SceneView({ scene, revealed, goal }: { scene: Scene; revealed: boolean; goal: string }) {
  switch (scene.kind) {
    case "circuit":
      return <CircuitView scene={scene} revealed={revealed} />;
    case "gears":
      return <GearView scene={scene} revealed={revealed} />;
    case "truss":
      return <TrussView scene={scene} revealed={revealed} />;
    case "beams":
      return <BeamView scene={scene} revealed={revealed} />;
    case "sketch":
      return <SketchView scene={scene} revealed={revealed} />;
    case "views":
      return <ViewsView scene={scene} revealed={revealed} />;
    case "chart":
      return <ChartView scene={scene} revealed={revealed} goal={goal} />;
  }
}

function ChartView({ scene, revealed, goal }: { scene: ChartScene; revealed: boolean; goal: string }) {
  return (
    <>
      <div className="setup-cards">
        {scene.setup.map((c) => (
          <div key={c.title} className="setup-card">
            <div className="strong">{c.title}</div>
            <dl>
              {c.rows.map(([k, v]) => (
                <div key={k}>
                  <dt className="muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {scene.show === "always" && !revealed && <Chart chart={scene.chart} label={goal} sweep={false} revealed={false} />}
      {revealed ? (
        <>
          <Chart chart={scene.chart} label={`What happened. ${goal}`} sweep={scene.show !== "always"} />
          <ul className="notes small">
            {scene.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      ) : scene.show === "always" ? null : (
        <div className="chart-placeholder muted small">Commit to your prediction. The simulation runs when you check.</div>
      )}
    </>
  );
}

function QuestionInput({ q, answers, set, locked, graded }: { q: Question; answers: Record<string, string>; set: (k: string, v: string) => void; locked: boolean; graded?: predict.Graded }) {
  const mark = graded && (
    <span className={graded.correct ? "mark ok" : "mark bad"}>
      {graded.correct ? "✓" : "✗"} {graded.correct ? "" : graded.actual}
    </span>
  );
  if (q.kind === "choice")
    return (
      <fieldset className="q">
        <legend className="label">
          {q.prompt} {mark}
        </legend>
        <div className="options" role="radiogroup" aria-label={q.prompt}>
          {q.options.map((o) => {
            const on = answers[q.id] === o.id;
            const right = locked && o.id === q.answer;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={locked}
                className={["opt", on ? "on" : "", right ? "right" : "", locked && on && !right ? "wrong" : ""].join(" ")}
                onClick={() => set(q.id, o.id)}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  if (q.kind === "number")
    return (
      <div className="q">
        <label className="label" htmlFor={`q-${q.id}`}>
          {q.prompt} {mark}
        </label>
        <div className="row">
          <input
            id={`q-${q.id}`}
            className="text-input short"
            inputMode="decimal"
            autoComplete="off"
            placeholder="your estimate"
            value={answers[q.id] ?? ""}
            disabled={locked}
            onChange={(e) => set(q.id, e.target.value)}
          />
          <span className="muted">{q.unit}</span>
        </div>
      </div>
    );
  if (q.kind === "grid") return <GridInput q={q} value={answers[q.id] ?? ""} set={(v) => set(q.id, v)} locked={locked} mark={mark} />;
  const n = q.items.length;
  return (
    <fieldset className="q">
      <legend className="label">
        {q.prompt} {mark}
      </legend>
      <div className="rank-row">
        {q.items.map((it) => (
          <label key={it.id} className="rank-item">
            <span className="strong">{it.label}</span>
            <select value={answers[`${q.id}.${it.id}`] ?? ""} disabled={locked} onChange={(e) => set(`${q.id}.${it.id}`, e.target.value)} aria-label={`Rank of ${it.label}`}>
              <option value="">–</option>
              {Array.from({ length: n }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function GridInput({ q, value, set, locked, mark }: { q: Extract<Question, { kind: "grid" }>; value: string; set: (v: string) => void; locked: boolean; mark: ReactNode }) {
  const cells = value.length === q.cols * q.rows ? value : "0".repeat(q.cols * q.rows);
  const at = (c: number, r: number) => c * q.rows + r;
  const toggle = (k: number) => set(cells.slice(0, k) + (cells[k] === "1" ? "0" : "1") + cells.slice(k + 1));
  return (
    <fieldset className="q">
      <legend className="label">
        {q.prompt} {mark}
      </legend>
      <div className="sketch-grid" style={{ gridTemplateColumns: `repeat(${q.cols}, 40px)` }} role="group" aria-label={q.prompt}>
        {Array.from({ length: q.rows }, (_, i) => q.rows - 1 - i).flatMap((r) =>
          Array.from({ length: q.cols }, (_, c) => {
            const k = at(c, r);
            const on = cells[k] === "1";
            const want = q.answer[k] === "1";
            const cls = ["cell", !locked ? (on ? "on" : "") : on && want ? "on" : want ? "miss" : on ? "extra" : ""].join(" ");
            return <button key={k} type="button" className={cls} aria-pressed={on} aria-label={`Column ${c + 1}, row ${r + 1}`} disabled={locked} onClick={() => toggle(k)} />;
          }),
        )}
      </div>
      {locked && <div className="tiny muted">Blue: right. Green: squares you missed. Red: squares that shouldn't be shaded.</div>}
    </fieldset>
  );
}

function PredictView({ instance, response, onChange, feedback }: BenchProps<PredictInstance<Scene>, PredictResponse>) {
  const revealed = !!feedback && !feedback.unreadable;
  const graded = revealed ? predict.gradeAll(instance, response).graded : undefined;
  const set = (k: string, v: string) => onChange({ answers: { ...response.answers, [k]: v } });
  return (
    <div className="bench">
      <SceneView scene={instance.scene} revealed={revealed} goal={instance.goal} />
      <div className="controls questions">
        {instance.questions.map((q) => (
          <QuestionInput key={q.id} q={q} answers={response.answers} set={set} locked={revealed} graded={graded?.find((g) => g.id === q.id)} />
        ))}
      </div>
    </div>
  );
}

export const predictBench: Workbench<PredictInstance<Scene>, PredictResponse> = {
  initial: () => ({ answers: {} }),
  View: PredictView,
  checkLabel: () => "Lock in and run",
};
