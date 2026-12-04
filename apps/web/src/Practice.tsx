import { generate, hashOf, templateSkills, type Instance, type Template } from "@academic-benchmark/content/browser";
import { checkAnswer, previewInput, puzzleConfidence, rate, selectNext, START_RATING, type Mode } from "@academic-benchmark/engine";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { calibrationOf, content, groupsFor, importedFrom, skillById, templateById, type Subject } from "./content.ts";
import { fmt, type AttemptRecord, type Progress } from "./store.ts";
import { Tex } from "./Tex.tsx";

interface Props {
  subject: Subject;
  mode: Mode;
  setMode: (m: Mode) => void;
  focusSkill?: string;
  setFocusSkill: (s: string) => void;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
}

interface Current {
  template: Template;
  instance: Instance;
  puzzleRating: number;
}

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

function pick(subject: Subject, mode: Mode, focusSkill: string | undefined, progress: Progress): Current | undefined {
  const template = selectNext({
    templates: content.templates,
    groups: content.groups,
    subject,
    mode,
    focusSkill,
    skills: progress.skills,
    puzzleRatings: progress.puzzleRatings,
    recent: progress.attempts.slice(-5).reverse().map((a) => a.templateId),
  });
  if (!template) return undefined;
  const start = progress.puzzleRatings[template.id] ?? calibrationOf.get(template.id)?.rating ?? template.rating;
  return { template, instance: generate(template, newSeed()), puzzleRating: start };
}

export function Practice({ subject, mode, setMode, focusSkill, setFocusSkill, progress, setProgress }: Props) {
  const [current, setCurrent] = useState(() => pick(subject, mode, focusSkill, progress));
  const [input, setInput] = useState("");
  const [choice, setChoice] = useState<number>();
  const [picked, setPicked] = useState<number[]>([]);
  const [hintsShown, setHintsShown] = useState(0);
  const [result, setResult] = useState<AttemptRecord>();
  const answerRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<() => void>(() => {});
  const [unreadable, setUnreadable] = useState(false);

  const subjectSkills = useMemo(() => groupsFor(subject).flatMap((g) => g.skills), [subject]);

  const next = (m = mode, f = focusSkill) => {
    setCurrent(pick(subject, m, f, progress));
    setInput("");
    setChoice(undefined);
    setPicked([]);
    setHintsShown(0);
    setResult(undefined);
    setUnreadable(false);
  };

  const finish = (correct: boolean, skipped: boolean) => {
    if (!current) return;
    const { template, instance, puzzleRating } = current;
    const confidence = puzzleConfidence({
      provisional: importedFrom.has(template.id),
      attempts: progress.puzzleAttempts?.[template.id] ?? 0,
      calibratedAttempts: calibrationOf.get(template.id)?.attempts,
    });
    const update = rate(template, puzzleRating, progress.skills, { correct, hintsUsed: hintsShown, skipped }, confidence);
    const record: AttemptRecord = {
      templateId: template.id,
      templateVersion: template.version,
      seed: instance.seed,
      correct,
      skipped,
      hintsUsed: hintsShown,
      at: Date.now(),
      templateHash: hashOf(template),
      deltas: update.skills,
    };
    setProgress((p) => {
      const skills = { ...p.skills };
      for (const [id, d] of Object.entries(update.skills)) {
        const prev = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
        skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (correct ? 1 : 0) };
      }
      return {
        ...p,
        skills,
        puzzleRatings: { ...p.puzzleRatings, [template.id]: update.puzzleAfter },
        puzzleAttempts: { ...p.puzzleAttempts, [template.id]: (p.puzzleAttempts?.[template.id] ?? 0) + 1 },
        attempts: [...p.attempts, record].slice(-2000),
      };
    });
    setResult(record);
  };

  const submit = () => {
    if (!current || result) return;
    const kind = current.instance.kind;
    const response = kind === "choice" ? choice : kind === "multi" ? picked : input;
    if (response === undefined || response === "") return;
    const r = checkAnswer(current.instance, response);
    if (r.unreadable) {
      setUnreadable(true);
      return;
    }
    finish(r.correct, false);
  };

  const changeMode = (m: Mode, f?: string) => {
    setMode(m);
    if (f) setFocusSkill(f);
    if (!result) next(m, f ?? focusSkill);
  };

  submitRef.current = submit;

  // Keyboard: typing anywhere goes to the answer box; on choice items,
  // A–F or 1–6 pick an option and Enter checks it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || result || !current) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      const kind = current.instance.kind;
      if (kind === "choice" || kind === "multi") {
        const n = current.instance.choices!.length;
        const k = e.key.toLowerCase();
        const idx = /^[a-f]$/.test(k) ? k.charCodeAt(0) - 97 : /^[1-6]$/.test(k) ? Number(k) - 1 : -1;
        if (idx >= 0 && idx < n) {
          e.preventDefault();
          if (kind === "choice") setChoice(idx);
          else setPicked((p) => (p.includes(idx) ? p.filter((x) => x !== idx) : [...p, idx]));
          setUnreadable(false);
        } else if (e.key === "Enter" && el?.tagName !== "BUTTON") {
          e.preventDefault();
          submitRef.current();
        }
        return;
      }
      if (e.key.length === 1 && answerRef.current) answerRef.current.focus(); // the keystroke lands in the box
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, result]);

  if (!current)
    return (
      <div className="card">
        <p>No puzzles match this mode yet.</p>
        <button className="primary" onClick={() => changeMode("adaptive")}>
          Back to adaptive mix
        </button>
      </div>
    );

  const { template, instance, puzzleRating } = current;
  const tags = templateSkills(template);
  const primary = tags[0]!.id;
  const isText = instance.format === "text";
  const preview = instance.kind !== "choice" && instance.kind !== "multi" && !isText && input ? previewInput(input) : undefined;
  const sessionAttempts = progress.attempts.filter((a) => templateById.get(a.templateId) && groupsFor(subject).some((g) => g.skills.some((s) => s.id === templateSkills(templateById.get(a.templateId)!)[0]!.id)));

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card puzzle">
          <div className="chips">
            <span className="chip">{skillById.get(primary)?.group.name}</span>
            {tags.map((t) => (
              <span key={t.id} className="chip">
                {skillById.get(t.id)?.name}
              </span>
            ))}
            {importedFrom.has(template.id) && (
              <span className="chip provisional" title={`From the "${importedFrom.get(template.id)}" pack. Its rating is still settling, so it moves your rating less.`}>
                Imported · provisional
              </span>
            )}
            <span className="grow" />
            <span className="muted small">
              Puzzle rating <strong className="ink">{fmt(puzzleRating)}</strong>
            </span>
          </div>

          <div className="prompt-block">
            <div className="muted">{instance.instruction}</div>
            {instance.passage && <p className="passage">{instance.passage}</p>}
            <div className={isText ? "prompt text" : "prompt"}>
              <Tex latex={instance.promptLatex} display={!isText} text={isText} />
            </div>
          </div>

          <form
            className="answer"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {instance.kind === "multi" ? (
              <fieldset className="choices" disabled={!!result}>
                <legend className="small muted">
                  Select exactly {instance.correctIndices!.length}
                </legend>
                {instance.choices!.map((c, i) => {
                  const on = picked.includes(i);
                  const right = instance.correctIndices!.includes(i);
                  const state = result ? (right ? "right" : on ? "wrong" : "") : on ? "picked" : "";
                  return (
                    <label key={i} className={`choice ${state}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => { setUnreadable(false); setPicked((p) => (on ? p.filter((x) => x !== i) : [...p, i])); }}
                      />
                      <span className="letter">{String.fromCharCode(65 + i)}</span>
                      <Tex latex={c} text={isText} />
                    </label>
                  );
                })}
                {unreadable && <div className="warn">Pick exactly {instance.correctIndices!.length} answers.</div>}
              </fieldset>
            ) : instance.kind === "choice" ? (
              <fieldset className="choices" disabled={!!result}>
                <legend className="sr-only">Choices</legend>
                {instance.choices!.map((c, i) => {
                  const state = result ? (i === instance.correctIndex ? "right" : i === choice ? "wrong" : "") : choice === i ? "picked" : "";
                  return (
                    <label key={i} className={`choice ${state}`}>
                      <input type="radio" name="choice" checked={choice === i} onChange={() => setChoice(i)} />
                      <span className="letter">{String.fromCharCode(65 + i)}</span>
                      <Tex latex={c} text={isText} />
                    </label>
                  );
                })}
              </fieldset>
            ) : (
              <>
                <label htmlFor="answer" className="label">
                  Your answer
                  {instance.kind === "set" && <span className="muted"> (separate with commas)</span>}
                </label>
                <input
                  id="answer"
                  ref={answerRef}
                  className="text-input"
                  autoComplete="off"
                  spellCheck={false}
                  value={input}
                  disabled={!!result}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setUnreadable(false);
                  }}
                  placeholder={instance.kind === "expression" ? "e.g. 6x cos(3x^2 + 1)" : instance.kind === "number" ? "e.g. 3/4 or 0.75" : ""}
                />
                {preview && !result && (
                  <div className="preview muted">
                    Reads as <Tex latex={preview} />
                  </div>
                )}
                {unreadable && <div className="warn">That couldn't be read as math. Try something like 3x^2 + 1 or 7/8.</div>}
              </>
            )}
            {!result && (
              <div className="row">
                <button type="submit" className="primary">
                  Check
                </button>
                <button
                  type="button"
                  className="link"
                  disabled={hintsShown >= instance.hints.length}
                  onClick={() => setHintsShown((h) => h + 1)}
                >
                  {instance.hints.length ? `Hint (costs rating)` : "No hints"}
                </button>
                <button type="button" className="link" onClick={() => finish(false, true)}>
                  Skip
                </button>
              </div>
            )}
            {instance.hints.slice(0, hintsShown).map((h, i) => (
              <div key={i} className="hint">
                <Tex latex={h} text />
              </div>
            ))}
          </form>
        </div>

        {result && (
          <div className={result.correct ? "banner ok" : "banner bad"} role="status">
            <div className="grow">
              <div className="banner-title">
                {result.correct ? "Correct." : result.skipped ? "Skipped." : "Not quite."}{" "}
                {!result.correct && (
                  <>
                    Answer: <Tex latex={instance.answerLatex} text={instance.kind === "choice" || instance.kind === "multi" ? isText : false} />
                  </>
                )}
              </div>
              <div className="small">
                {Object.entries(result.deltas).map(([id, d]) => {
                  const diff = Math.round(d.after) - Math.round(d.before);
                  return (
                    <span key={id} className="delta">
                      {skillById.get(id)?.name} {fmt(d.before)} → {fmt(d.after)} ({diff >= 0 ? "+" : "−"}
                      {Math.abs(diff)})
                    </span>
                  );
                })}
              </div>
            </div>
            <button className="secondary" onClick={() => next()} autoFocus>
              Next puzzle
            </button>
          </div>
        )}

        <div className="modes">
          <span className="muted">Mode:</span>
          {(["adaptive", "weakest", "focus"] as const).map((m) => (
            <button key={m} className={mode === m ? "mode on" : "mode"} onClick={() => changeMode(m, m === "focus" ? focusSkill ?? primary : undefined)}>
              {m === "adaptive" ? "Adaptive mix" : m === "weakest" ? "Weakest first" : "Focus one topic"}
            </button>
          ))}
          {mode === "focus" && (
            <select aria-label="Focus topic" value={focusSkill ?? primary} onChange={(e) => changeMode("focus", e.target.value)}>
              {subjectSkills
                .filter((s) => content.templates.some((t) => templateSkills(t).some((x) => x.id === s.id)))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          )}
        </div>
      </section>

      <aside className="col-side">
        <TrendCard skillId={primary} progress={progress} />
        <div className="card">
          <div className="card-title">Recent</div>
          {sessionAttempts.length === 0 && <div className="muted small">Your solved puzzles show up here.</div>}
          {sessionAttempts
            .slice(-6)
            .reverse()
            .map((a, i) => {
              const id = templateSkills(templateById.get(a.templateId)!)[0]!.id;
              const d = a.deltas[id];
              const diff = d ? Math.round(d.after) - Math.round(d.before) : 0;
              return (
                <div key={i} className="recent-row">
                  <span className="grow">{skillById.get(id)?.name}</span>
                  <span className="muted">{fmt(d?.after)}</span>
                  <span className={diff >= 0 ? "up" : "down"}>
                    {diff >= 0 ? "+" : "−"}
                    {Math.abs(diff)}
                  </span>
                </div>
              );
            })}
        </div>
      </aside>
    </div>
  );
}

function TrendCard({ skillId, progress }: { skillId: string; progress: Progress }) {
  const since = Date.now() - 30 * 24 * 3600 * 1000;
  const points = progress.attempts.filter((a) => a.at >= since && a.deltas[skillId]).map((a) => a.deltas[skillId]!.after);
  const current = progress.skills[skillId]?.rating;
  const bar = content.checkpoints.find((c) => c.skills.includes(skillId))?.threshold;
  const all = [...points, ...(bar ? [bar] : []), START_RATING];
  const lo = Math.min(...all) - 20;
  const hi = Math.max(...all) + 20;
  const y = (v: number) => 60 - ((v - lo) / (hi - lo)) * 56;
  const series = points.length > 1 ? points : current !== undefined ? [current, current] : [];
  const path = series.map((v, i) => `${(i / Math.max(1, series.length - 1)) * 260},${y(v).toFixed(1)}`).join(" ");
  return (
    <div className="card">
      <div className="between">
        <div className="card-title">{skillById.get(skillId)?.name}</div>
        <div className="muted small">last 30 days</div>
      </div>
      <div className="big">{current === undefined ? "Not started" : fmt(current)}</div>
      {series.length > 0 && (
        <svg viewBox="0 0 260 64" width="100%" height="64" role="img" aria-label={`Rating trend, now ${fmt(current)}`}>
          {bar && <line x1="0" x2="260" y1={y(bar)} y2={y(bar)} stroke="#C9C9C4" strokeDasharray="4 4" />}
          <polyline points={path} fill="none" stroke="#2F5FB8" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
      {bar && <div className="muted small">Dashed line: {fmt(bar)}, the checkpoint bar</div>}
    </div>
  );
}
