import { generate, hashOf, templateSkills, type Instance, type Template } from "@academic-benchmark/content/browser";
import { checkAnswer, INTERVALS, placementDone, placementFrontier, placementOrder, placementSeeds, placementSkill, placementStep, PLACED_RATING, PLACEMENT_MAX_STEPS, startPlacement, type PlacementState, previewInput, puzzleConfidence, rate, selectNext, START_RATING, type Confidence, type Mode, type ReviewItem } from "@academic-benchmark/engine";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { calibrationOf, content, groupsFor, importedFrom, skillById, templateById, type Subject } from "./content.ts";
import { fmt, type AttemptRecord, type Progress } from "./store.ts";
import { dueFor, inTime, upcomingFor } from "./review.ts";
import { MixedTex, Solution, Tex } from "./Tex.tsx";

/** Puzzle modes, plus the review queue and quick placement. */
export type PracticeMode = Mode | "review" | "placement";

const playable = new Set(content.templates.flatMap((t) => templateSkills(t).map((s) => s.id)));
const newPlacement = (subject: Subject) => startPlacement(placementOrder(content.groups, subject, (id) => playable.has(id)));

const CONFIDENCE: { id: Confidence; label: string }[] = [
  { id: "sure", label: "Sure" },
  { id: "think", label: "Think so" },
  { id: "guess", label: "Guessing" },
];

interface Props {
  subject: Subject;
  mode: PracticeMode;
  setMode: (m: PracticeMode) => void;
  focusSkill?: string;
  setFocusSkill: (s: string) => void;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
}

interface Current {
  template: Template;
  instance: Instance;
  puzzleRating: number;
  /** Set when this came from the review queue. Replays are unrated. */
  review?: ReviewItem;
}

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

function pick(subject: Subject, mode: PracticeMode, focusSkill: string | undefined, progress: Progress, placement?: PlacementState): Current | undefined {
  if (mode === "placement") {
    if (!placement || placementDone(placement)) return undefined;
    return pick(subject, "focus", placementSkill(placement), progress);
  }
  if (mode === "review") {
    const item = dueFor(progress, subject)[0];
    if (!item) return undefined;
    if (item.kind === "replay") {
      const template = templateById.get(item.templateId)!;
      return { template, instance: generate(template, item.seed), puzzleRating: progress.puzzleRatings[template.id] ?? template.rating, review: item };
    }
    const fresh = pick(subject, "focus", item.skill, progress);
    return fresh && { ...fresh, review: item };
  }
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
  const [placement, setPlacement] = useState<PlacementState | undefined>(() => (mode === "placement" ? newPlacement(subject) : undefined));
  const [current, setCurrent] = useState(() => pick(subject, mode, focusSkill, progress, placement));
  const [input, setInput] = useState("");
  const [choice, setChoice] = useState<number>();
  const [picked, setPicked] = useState<number[]>([]);
  const [hintsShown, setHintsShown] = useState(0);
  const [result, setResult] = useState<AttemptRecord>();
  const answerRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<() => void>(() => {});
  const [unreadable, setUnreadable] = useState(false);
  const [confidence, setConfidence] = useState<Confidence>();

  const subjectSkills = useMemo(() => groupsFor(subject).flatMap((g) => g.skills), [subject]);

  const next = (m = mode, f = focusSkill, pl = placement) => {
    setCurrent(pick(subject, m, f, progress, pl));
    setInput("");
    setChoice(undefined);
    setPicked([]);
    setHintsShown(0);
    setResult(undefined);
    setUnreadable(false);
    setConfidence(undefined);
  };

  const finish = (correct: boolean, skipped: boolean) => {
    if (!current) return;
    const { template, instance, puzzleRating } = current;
    const trust = puzzleConfidence({
      provisional: importedFrom.has(template.id),
      attempts: progress.puzzleAttempts?.[template.id] ?? 0,
      calibratedAttempts: calibrationOf.get(template.id)?.attempts,
    });
    // A replay shows a puzzle you've already seen the answer to, so it isn't rated.
    const replay = current.review?.kind === "replay";
    const update = replay
      ? { skills: {}, puzzleAfter: puzzleRating }
      : rate(template, puzzleRating, progress.skills, { correct, hintsUsed: hintsShown, skipped }, trust);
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
      ...(confidence ? { confidence } : {}),
      ...(replay ? { review: true } : {}),
    };
    // Quick placement: a clean solve moves the search later in the curriculum, anything else earlier.
    const placed = mode === "placement" && placement && !placementDone(placement) ? placementStep(placement, correct && !skipped && hintsShown === 0) : undefined;
    if (placed) setPlacement(placed);
    setProgress((p) => {
      const skills = { ...p.skills };
      for (const [id, d] of Object.entries(update.skills)) {
        const prev = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
        skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (correct ? 1 : 0) };
      }
      if (placed && placementDone(placed)) Object.assign(skills, placementSeeds(placed, skills));
      return {
        ...p,
        skills,
        puzzleRatings: { ...p.puzzleRatings, [template.id]: update.puzzleAfter },
        puzzleAttempts: replay ? p.puzzleAttempts : { ...p.puzzleAttempts, [template.id]: (p.puzzleAttempts?.[template.id] ?? 0) + 1 },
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

  const changeMode = (m: PracticeMode, f?: string) => {
    setMode(m);
    if (f) setFocusSkill(f);
    const pl = m === "placement" ? newPlacement(subject) : placement;
    if (m === "placement") setPlacement(pl);
    if (!result || m === "placement") next(m, f ?? focusSkill, pl);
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

  if (!current && mode === "placement" && placement) {
    const frontier = placementFrontier(placement);
    const at = placement.order[frontier];
    const seeded = placement.order.slice(0, frontier).filter((id) => progress.skills[id]?.placed).length;
    return (
      <div className="card placement-done">
        <h2>Placement done</h2>
        <p>
          {at ? (
            <>
              Your frontier looks like <strong>{skillById.get(at)?.name}</strong> ({skillById.get(at)?.group.name}).
            </>
          ) : (
            "You cleared every topic we tested. Nice."
          )}{" "}
          {seeded ? `${seeded} earlier topic${seeded === 1 ? " is" : "s are"} marked as likely known (${fmt(PLACED_RATING)}), so practice starts near your frontier.` : ""}
        </p>
        <ul className="placement-log small">
          {placement.log.map((l, i) => (
            <li key={i} className={l.passed ? "up" : "down"}>
              {l.passed ? "Solved" : "Missed"}: {skillById.get(l.skill)?.name}
            </li>
          ))}
        </ul>
        <p className="muted small">Placed ratings are estimates. They're replaced by real ones as soon as you practice those topics.</p>
        <div className="row">
          <button className="primary" onClick={() => changeMode("adaptive")}>
            Start practicing
          </button>
          <button className="link" onClick={() => changeMode("placement")}>
            Retake placement
          </button>
        </div>
      </div>
    );
  }

  if (!current && mode === "review") {
    const next = upcomingFor(progress, subject)[0];
    return (
      <div className="card">
        <h2>Nothing due for review</h2>
        <p className="muted">
          Puzzles you miss, skip, need hints on or guess come back here later, spaced further apart each time you get them right. Topics you haven't practiced for a week show up too.
          {next ? ` Next one is due ${inTime(next.dueAt - Date.now())}.` : ""}
        </p>
        <button className="primary" onClick={() => changeMode("adaptive")}>
          Back to adaptive mix
        </button>
      </div>
    );
  }

  if (!current)
    return (
      <div className="card">
        <p>No puzzles match this mode yet. Some topics are labs-only for now: open the Labs tab.</p>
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
  const dueCount = dueFor(progress, subject).length;
  const sessionAttempts = progress.attempts.filter((a) => !a.review && templateById.get(a.templateId) && groupsFor(subject).some((g) => g.skills.some((s) => s.id === templateSkills(templateById.get(a.templateId)!)[0]!.id)));

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card puzzle">
          {mode === "placement" && placement && (
            <div className="review-note small">
              Quick placement: question {Math.min(placement.steps + (result ? 0 : 1), PLACEMENT_MAX_STEPS)} of at most {PLACEMENT_MAX_STEPS}. Answer without hints; skip anything you don't know.
            </div>
          )}
          {current.review && (
            <div className="review-note small">
              {current.review.kind === "replay"
                ? `Review: ${REASON[current.review.reason]} Not rated; get it right cleanly and it comes back later, then retires.`
                : `Review: you haven't practiced ${skillById.get(current.review.skill)?.name} for a while. This one is rated as usual.`}
            </div>
          )}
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
            {instance.code && (
              <pre className="code-block" aria-label="Code">
                <code>{instance.code}</code>
              </pre>
            )}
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
              <div className="confidence" role="group" aria-label="How sure are you? (optional)">
                <span className="muted small">How sure are you?</span>
                {CONFIDENCE.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={confidence === c.id ? "mode on" : "mode"}
                    aria-pressed={confidence === c.id}
                    onClick={() => setConfidence((x) => (x === c.id ? undefined : c.id))}
                  >
                    {c.label}
                  </button>
                ))}
                <span className="muted tiny">optional, never affects your rating</span>
              </div>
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
              {instance.choiceFeedback && choice !== undefined && !result.skipped && (
                <div className="small">
                  <MixedTex text={instance.choiceFeedback[choice]!} />
                </div>
              )}
              <Solution steps={instance.solution} open={!result.correct} />
              {result.confidence === "sure" && !result.correct && !result.skipped && (
                <div className="small strong">You were sure, so this is worth a second look. It's in your review queue, near the top.</div>
              )}
              {result.confidence === "guess" && result.correct && <div className="small">A lucky guess counts for the rating, but it'll come back for review.</div>}
              {result.review && (
                <div className="small">
                  {result.correct && !result.hintsUsed && result.confidence !== "guess"
                    ? (current.review as { box: number }).box + 1 >= INTERVALS.length
                      ? "Retired from review."
                      : `Not rated. Next review ${inTime(INTERVALS[(current.review as { box: number }).box + 1]!)}.`
                    : `Not rated. It'll come back ${inTime(INTERVALS[0]!)}.`}
                </div>
              )}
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
              {mode === "placement" ? (placement && placementDone(placement) ? "See placement" : "Next question") : mode === "review" ? (dueCount ? `Next review (${dueCount} left)` : "Finish review") : "Next puzzle"}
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
          <button className={mode === "placement" ? "mode on" : "mode"} onClick={() => changeMode("placement")}>
            Quick placement
          </button>
          <button className={mode === "review" ? "mode on" : "mode"} onClick={() => changeMode("review")}>
            Due for review{dueCount ? ` (${dueCount})` : ""}
          </button>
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

const REASON = {
  "sure-wrong": "you were sure, but missed this one.",
  missed: "you missed this one before.",
  skipped: "you skipped this one before.",
  hinted: "you needed a hint last time.",
  guessed: "you guessed last time.",
} as const;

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
