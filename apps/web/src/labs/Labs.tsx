import { challengeKey, challengeTags, LABS, type Challenge, type Feedback, type Lab } from "@academic-benchmark/labs";
import { rateTags, START_RATING, unlockedSkills } from "@academic-benchmark/engine";
import { Suspense, useState, type Dispatch, type SetStateAction } from "react";
import { content, skillById, type Subject } from "../content.ts";
import { fmt, type AttemptRecord, type Progress } from "../store.ts";
import { benchFor } from "./workbench.ts";
import { playgroundForLab } from "../playground/registry.ts";

interface Props {
  subject: Subject;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  /** Lab to open first, e.g. when coming from a course page. */
  initialLab?: string;
  /** Open a playground (free play for a lab). */
  onPlayground?: (id: string) => void;
}

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const primary = (c: Challenge) => challengeTags(c)[0]!.id;

/** Same idea as puzzle selection: aim a little above the student's rating, prefer unlocked skills. */
function recommend(lab: Lab, progress: Progress, avoid?: string): Challenge {
  const unlocked = unlockedSkills(content.groups, progress.skills, lab.subject);
  const score = (c: Challenge) => {
    const gap = Math.abs((progress.puzzleRatings[challengeKey(lab, c)] ?? c.rating) - ((progress.skills[primary(c)]?.rating ?? START_RATING) + 50));
    return gap + (unlocked.has(primary(c)) ? 0 : 150) + (c.id === avoid ? 1000 : 0);
  };
  return [...lab.challenges].sort((a, b) => score(a) - score(b))[0]!;
}

export function Labs({ subject, progress, setProgress, initialLab, onPlayground }: Props) {
  const labs = LABS.filter((l) => l.subject === subject && benchFor(l));
  if (!labs.length)
    return (
      <div className="card">
        <h2>No labs for this subject yet</h2>
        <p className="muted">Labs are hands-on sandboxes that feed your skill ratings. Math &amp; quant, Science and History &amp; geography each have labs.</p>
      </div>
    );
  return <LabPicker labs={labs} progress={progress} setProgress={setProgress} initialLab={initialLab} onPlayground={onPlayground} />;
}

function LabPicker({ labs, progress, setProgress, initialLab, onPlayground }: { labs: Lab[]; progress: Progress; setProgress: Dispatch<SetStateAction<Progress>>; initialLab?: string; onPlayground?: (id: string) => void }) {
  const [id, setId] = useState(labs.find((l) => l.id === initialLab)?.id ?? labs[0]!.id);
  const lab = labs.find((l) => l.id === id) ?? labs[0]!;
  return (
    <>
      {labs.length > 1 && (
        <div className="segmented lab-picker" role="group" aria-label="Lab">
          {labs.map((l) => (
            <button key={l.id} aria-pressed={l.id === lab.id} className={l.id === lab.id ? "seg on" : "seg"} onClick={() => setId(l.id)}>
              {l.name}
            </button>
          ))}
        </div>
      )}
      <LabRunner key={lab.id} lab={lab} progress={progress} setProgress={setProgress} onPlayground={onPlayground} />
    </>
  );
}

function LabRunner({ lab, progress, setProgress, onPlayground }: { lab: Lab; progress: Progress; setProgress: Dispatch<SetStateAction<Progress>>; onPlayground?: (id: string) => void }) {
  const free = playgroundForLab(lab.id);
  const bench = benchFor(lab)!;
  const start = (c: Challenge) => {
    const instance = c.generate(newSeed());
    return { challenge: c, instance, response: bench.initial(instance) };
  };
  const [cur, setCur] = useState(() => start(recommend(lab, progress)));
  const [hints, setHints] = useState(0);
  const [preview, setPreview] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [warn, setWarn] = useState<string>();
  const [result, setResult] = useState<AttemptRecord>();
  const [sandbox, setSandbox] = useState(false);

  const key = challengeKey(lab, cur.challenge);
  const rating = progress.puzzleRatings[key] ?? cur.challenge.rating;
  const allHints = cur.challenge.hints(cur.instance);

  const go = (c: Challenge) => {
    setCur(start(c));
    setHints(0);
    setPreview(false);
    setFeedback(undefined);
    setWarn(undefined);
    setResult(undefined);
  };

  const finish = (fb: Feedback, skipped: boolean) => {
    const correct = fb.correct && !skipped;
    // Previewing your own result before committing costs the same as a hint.
    const hintsUsed = hints + (preview ? 1 : 0);
    const update = rateTags(challengeTags(cur.challenge), rating, progress.skills, { correct, hintsUsed, skipped });
    const record: AttemptRecord = {
      templateId: key,
      templateVersion: cur.challenge.version,
      seed: (cur.instance as { seed: number }).seed,
      correct,
      skipped,
      hintsUsed,
      at: Date.now(),
      deltas: update.skills,
    };
    setProgress((p) => {
      const skills = { ...p.skills };
      for (const [id, d] of Object.entries(update.skills)) {
        const prev = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
        skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (correct ? 1 : 0) };
      }
      return { ...p, skills, puzzleRatings: { ...p.puzzleRatings, [key]: update.puzzleAfter }, attempts: [...p.attempts, record].slice(-2000) };
    });
    setFeedback(fb);
    setResult(record);
  };

  const submit = () => {
    if (result) return;
    const fb = cur.challenge.check(cur.instance, cur.response);
    if (fb.unreadable) return setWarn(fb.message);
    finish(fb, false);
  };

  const solvedCount = (c: Challenge) => progress.attempts.filter((a) => a.templateId === challengeKey(lab, c) && a.correct).length;
  const recommended = recommend(lab, progress, result ? cur.challenge.id : undefined);
  const View = bench.View;
  const Sandbox = bench.Sandbox;
  const loading = <div className="muted small">Loading…</div>;

  if (sandbox && Sandbox)
    return (
      <Suspense fallback={loading}>
        <Sandbox onClose={() => setSandbox(false)} />
      </Suspense>
    );

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card puzzle">
          <div className="chips">
            <span className="chip">{lab.name}</span>
            {challengeTags(cur.challenge).map((t) => (
              <span key={t.id} className="chip">
                {skillById.get(t.id)?.name}
              </span>
            ))}
            <span className="grow" />
            <span className="muted small">
              Challenge rating <strong className="ink">{fmt(rating)}</strong>
            </span>
          </div>
          <div className="prompt-block">
            <h2>{cur.challenge.title}</h2>
            <div className="muted">{(cur.instance as { goal: string }).goal}</div>
          </div>

          <Suspense fallback={loading}>
            <View instance={cur.instance} response={cur.response} feedback={feedback} preview={preview} onChange={(r) => { setWarn(undefined); setCur((c) => ({ ...c, response: r })); }} />
          </Suspense>
          {warn && <div className="warn">{warn}</div>}

          {!result && (
            <div className="row">
              <button className="primary" onClick={submit}>
                {bench.checkLabel?.(cur.instance) ?? "Check"}
              </button>
              {bench.previewable?.(cur.instance) && !preview && (
                <button className="link" onClick={() => setPreview(true)}>
                  Show my curve (costs like a hint)
                </button>
              )}
              <button className="link" disabled={hints >= allHints.length} onClick={() => setHints((h) => h + 1)}>
                Hint (costs rating)
              </button>
              <button className="link" onClick={() => finish({ correct: false, message: "" }, true)}>
                Skip
              </button>
            </div>
          )}
          {allHints.slice(0, hints).map((h, i) => (
            <div key={i} className="hint">
              {h}
            </div>
          ))}
        </div>

        {result && feedback && (
          <div className={result.correct ? "banner ok" : "banner bad"} role="status">
            <div className="grow">
              <div className="banner-title">
                {result.correct ? "Nailed it." : result.skipped ? "Skipped." : "Not quite."} {feedback.message}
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
            <div className="row">
              <button className="link" onClick={() => go(cur.challenge)}>
                Another like this
              </button>
              <button className="secondary" onClick={() => go(recommended)} autoFocus>
                Next challenge
              </button>
            </div>
          </div>
        )}
      </section>

      <aside className="col-side">
        <div className="card">
          <div className="card-title">{lab.name}</div>
          <div className="muted small">{lab.summary} Pick any challenge; results move the same skill ratings as puzzles.</div>
          {Sandbox ? (
            <button className="secondary" onClick={() => setSandbox(true)}>
              Open the free workshop
            </button>
          ) : (
            free &&
            onPlayground && (
              <button className="secondary" onClick={() => onPlayground(free.id)}>
                Free play: {free.name} playground
              </button>
            )
          )}
          <div className="challenge-list">
            {lab.challenges.map((c) => {
              const st = progress.skills[primary(c)];
              const solved = solvedCount(c);
              const on = c.id === cur.challenge.id;
              return (
                <button key={c.id} className={on ? "challenge on" : "challenge"} aria-current={on} onClick={() => !on && go(c)}>
                  <span className="grow">
                    <span className="strong">{c.title}</span>
                    <span className="muted tiny block">
                      {skillById.get(primary(c))?.name} · {st?.attempted ? fmt(st.rating) : "not started"}
                      {solved ? ` · ${solved} solved` : ""}
                    </span>
                  </span>
                  {c.id === recommended.id && !on && <span className="pill">Suggested</span>}
                  <span className="muted small">{fmt(progress.puzzleRatings[challengeKey(lab, c)] ?? c.rating)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
