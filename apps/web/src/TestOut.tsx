import { generate, hashOf, templateSkills, type Instance, type Template } from "@academic-benchmark/content/browser";
import { checkAnswer, masteryBoost, masteryItems, masteryPassed, MASTERY_PASS, rate, recordMastery, retakeAt, START_RATING } from "@academic-benchmark/engine";
import { useState, type Dispatch, type SetStateAction } from "react";
import { content, skillById } from "./content.ts";
import { fmt, type AttemptRecord, type Progress } from "./store.ts";
import { inTime } from "./review.ts";
import { Tex } from "./Tex.tsx";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

interface Item {
  template: Template;
  instance: Instance;
  /** What the person entered, for the results list. Undefined while unanswered or when skipped. */
  shown?: string;
  correct?: boolean;
}

interface Props {
  /** Progress key, e.g. "alg1/u0" or "alg1/final". */
  examKey: string;
  title: string;
  /** Planned skill per item (from masteryPlan). */
  plan: string[];
  bar: number;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  onClose: () => void;
}

/** A test-out check: fresh items, no hints, no feedback until the end. */
export function TestOut({ examKey, title, plan, bar, progress, setProgress, onClose }: Props) {
  const [items, setItems] = useState<Item[]>(() =>
    masteryItems(plan, content.templates, bar).map((template) => ({ template, instance: generate(template, newSeed()) })),
  );
  const [at, setAt] = useState(0);
  const [input, setInput] = useState("");
  const [choice, setChoice] = useState<number>();
  const [picked, setPicked] = useState<number[]>([]);
  const [unreadable, setUnreadable] = useState(false);
  const [done, setDone] = useState(false);

  const finish = (all: Item[]) => {
    const now = Date.now();
    const correct = all.filter((i) => i.correct).length;
    const passed = masteryPassed(correct, all.length);
    setProgress((p) => {
      const skills = { ...p.skills };
      const puzzleRatings = { ...p.puzzleRatings };
      const records: AttemptRecord[] = [];
      for (const it of all) {
        const t = it.template;
        const ok = !!it.correct;
        const update = rate(t, puzzleRatings[t.id] ?? t.rating, skills, { correct: ok, hintsUsed: 0, skipped: it.shown === undefined });
        for (const [id, d] of Object.entries(update.skills)) {
          const prev = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
          skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (ok ? 1 : 0) };
        }
        puzzleRatings[t.id] = update.puzzleAfter;
        records.push({
          templateId: t.id,
          templateVersion: t.version,
          seed: it.instance.seed,
          correct: ok,
          skipped: it.shown === undefined,
          hintsUsed: 0,
          at: now,
          templateHash: hashOf(t),
          deltas: update.skills,
          exam: examKey,
        });
      }
      if (passed) Object.assign(skills, masteryBoost(skills, all.filter((i) => i.correct).map((i) => templateSkills(i.template)[0]!.id), bar));
      return {
        ...p,
        skills,
        puzzleRatings,
        attempts: [...p.attempts, ...records].slice(-2000),
        mastery: { ...p.mastery, [examKey]: recordMastery(p.mastery?.[examKey], correct, all.length, now) },
      };
    });
    setDone(true);
  };

  const answer = (skip: boolean) => {
    const it = items[at]!;
    const kind = it.instance.kind;
    let next: Item;
    if (skip) next = { ...it, shown: undefined, correct: false };
    else {
      const response = kind === "choice" ? choice : kind === "multi" ? picked : input;
      if (response === undefined || response === "" || (Array.isArray(response) && !response.length)) return;
      const r = checkAnswer(it.instance, response);
      if (r.unreadable) return setUnreadable(true);
      const shown =
        kind === "choice" ? it.instance.choices![choice!]! : kind === "multi" ? picked.map((i) => it.instance.choices![i]!).join("; ") : input;
      next = { ...it, shown, correct: r.correct };
    }
    const all = items.map((x, i) => (i === at ? next : x));
    setItems(all);
    setInput("");
    setChoice(undefined);
    setPicked([]);
    setUnreadable(false);
    if (at + 1 < all.length) setAt(at + 1);
    else finish(all);
  };

  if (!items.length)
    return (
      <div className="card">
        <p>There are no puzzles for these topics yet, so there's nothing to test out of here.</p>
        <button className="primary" onClick={onClose}>
          Back to the course
        </button>
      </div>
    );

  if (done) {
    const correct = items.filter((i) => i.correct).length;
    const passed = masteryPassed(correct, items.length);
    const rec = progress.mastery?.[examKey];
    const reopen = retakeAt(rec);
    return (
      <div className="skills">
        <div className={passed ? "banner ok" : "banner bad"} role="status">
          <div className="grow">
            <div className="banner-title">
              {passed ? "Passed: mastered." : "Not this time."} {correct} of {items.length} right ({Math.round((100 * correct) / items.length)}%).
            </div>
            <div className="small">
              {passed
                ? `Topics you got right are now at least ${fmt(bar)}. They'll still come back in the review queue as they go stale.`
                : `You need ${Math.round(MASTERY_PASS * 100)}% to pass. Your answers still counted toward your ratings. You can retake ${reopen > Date.now() ? inTime(reopen - Date.now()) : "now"}.`}
            </div>
          </div>
          <button className="secondary" onClick={onClose} autoFocus>
            Back to the course
          </button>
        </div>
        <section className="card">
          <div className="card-title">Your answers</div>
          {items.map((it, i) => {
            const isText = it.instance.format === "text";
            const inChoices = it.instance.kind === "choice" || it.instance.kind === "multi";
            return (
              <div key={i} className="exam-row">
                <span className={it.correct ? "up strong" : "down strong"}>{it.correct ? "✓" : "✗"}</span>
                <div className="grow">
                  <div className="muted small">
                    {skillById.get(templateSkills(it.template)[0]!.id)?.name} · {it.instance.instruction}
                  </div>
                  <Tex latex={it.instance.promptLatex} text={isText} />
                  <div className="small">
                    You: {it.shown === undefined ? <em>skipped</em> : inChoices ? <Tex latex={it.shown} text={isText} /> : it.shown}
                    {!it.correct && (
                      <>
                        {" · "}Answer: <Tex latex={it.instance.answerLatex} text={inChoices ? isText : false} />
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  const { instance } = items[at]!;
  const isText = instance.format === "text";
  return (
    <div className="skills">
      <div className="between wrap baseline">
        <div>
          <h1>Test out: {title}</h1>
          <div className="muted small">
            Question {at + 1} of {items.length}. No hints, and no answers until the end. Pass at {Math.round(MASTERY_PASS * 100)}%.
          </div>
        </div>
        <button className="link" onClick={() => confirm("Leave this check? Nothing is saved and it won't count as an attempt.") && onClose()}>
          Leave
        </button>
      </div>
      <div className="bar" role="progressbar" aria-valuenow={at} aria-valuemin={0} aria-valuemax={items.length}>
        <div style={{ width: `${(100 * at) / items.length}%`, background: "#2F5FB8" }} />
      </div>
      <div className="card puzzle">
        <div className="chips">
          <span className="chip">{skillById.get(templateSkills(items[at]!.template)[0]!.id)?.name}</span>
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
            answer(false);
          }}
        >
          {instance.kind === "choice" || instance.kind === "multi" ? (
            <fieldset className="choices">
              <legend className={instance.kind === "multi" ? "small muted" : "sr-only"}>
                {instance.kind === "multi" ? `Select exactly ${instance.correctIndices!.length}` : "Choices"}
              </legend>
              {instance.choices!.map((c, i) => {
                const on = instance.kind === "multi" ? picked.includes(i) : choice === i;
                return (
                  <label key={`${at}-${i}`} className={`choice ${on ? "picked" : ""}`}>
                    <input
                      type={instance.kind === "multi" ? "checkbox" : "radio"}
                      name="choice"
                      checked={on}
                      onChange={() => {
                        setUnreadable(false);
                        if (instance.kind === "multi") setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
                        else setChoice(i);
                      }}
                    />
                    <span className="letter">{String.fromCharCode(65 + i)}</span>
                    <Tex latex={c} text={isText} />
                  </label>
                );
              })}
              {unreadable && <div className="warn">Pick exactly {instance.correctIndices?.length} answers.</div>}
            </fieldset>
          ) : (
            <>
              <label htmlFor="exam-answer" className="label">
                Your answer
                {instance.kind === "set" && <span className="muted"> (separate with commas)</span>}
              </label>
              <input
                id="exam-answer"
                key={at}
                className="text-input"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setUnreadable(false);
                }}
              />
              {unreadable && <div className="warn">That couldn't be read as math. Try something like 3x^2 + 1 or 7/8.</div>}
            </>
          )}
          <div className="row">
            <button type="submit" className="primary">
              {at + 1 < items.length ? "Next" : "Finish"}
            </button>
            <button type="button" className="link" onClick={() => answer(true)}>
              Skip
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
