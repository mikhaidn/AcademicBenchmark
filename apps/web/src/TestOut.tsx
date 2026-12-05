import { generate, hashOf, templateSkills, type Instance, type Template } from "@academic-benchmark/content/browser";
import { BOOST_MIN_CORRECT, checkAnswer, labPicks, masteryBoost, masteryItems, masteryPassed, MASTERY_PASS, rate, rateTags, recordMastery, retakeAt, START_RATING } from "@academic-benchmark/engine";
import { challengeKey, challengeTags, type Challenge, type Feedback, type Lab } from "@academic-benchmark/labs";
import { Suspense, useState, type Dispatch, type SetStateAction } from "react";
import { benchFor } from "./labs/workbench.ts";
import { content, skillById } from "./content.ts";
import { fmt, type AttemptRecord, type Progress } from "./store.ts";
import { inTime } from "./review.ts";
import { MixedTex, Solution, Tex } from "./Tex.tsx";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

interface PuzzleItem {
  kind: "puzzle";
  template: Template;
  instance: Instance;
  /** What the person entered, for the results list. Undefined while unanswered or when skipped. */
  shown?: string;
  correct?: boolean;
}
interface LabItem {
  kind: "lab";
  lab: Lab;
  challenge: Challenge;
  instance: { seed: number; goal: string };
  response: unknown;
  /** The lab's own verdict, shown only on the results screen. Undefined while unanswered or when skipped. */
  feedback?: Feedback;
  correct?: boolean;
}
type Item = PuzzleItem | LabItem;

/** A lab challenge a check may draw from. */
export interface LabChoice {
  lab: Lab;
  challenge: Challenge;
}
/** Lab part of a check: how many challenges, from which, and which skills to cover first. */
export interface LabSpec {
  choices: LabChoice[];
  count: number;
  /** Skills no puzzle can test. */
  prefer: string[];
}

const keyOf = (c: LabChoice) => challengeKey(c.lab, c.challenge);
const skillOf = (it: Item) => (it.kind === "puzzle" ? templateSkills(it.template)[0]!.id : challengeTags(it.challenge)[0]!.id);
const skipped = (it: Item) => (it.kind === "puzzle" ? it.shown === undefined : it.feedback === undefined);

function build(plan: string[], labs: LabSpec | undefined, bar: number, ratings: Record<string, number>): Item[] {
  const puzzles: Item[] = masteryItems(plan, content.templates, bar).map((template) => ({ kind: "puzzle", template, instance: generate(template, newSeed()) }));
  if (!labs?.count) return puzzles;
  const byKey = new Map(labs.choices.map((c) => [keyOf(c), c]));
  const options = labs.choices.map((c) => ({ id: keyOf(c), skill: challengeTags(c.challenge)[0]!.id, rating: ratings[keyOf(c)] ?? c.challenge.rating }));
  // Lab challenges come last, as a capstone.
  const picked: Item[] = labPicks(options, new Set(labs.prefer), bar, labs.count).map((o) => {
    const { lab, challenge } = byKey.get(o.id)!;
    const instance = challenge.generate(newSeed()) as LabItem["instance"];
    return { kind: "lab", lab, challenge, instance, response: benchFor(lab)!.initial(instance) };
  });
  return [...puzzles, ...picked];
}

interface Props {
  /** Progress key, e.g. "alg1/u0" or "alg1/final". */
  examKey: string;
  title: string;
  /** Planned skill per puzzle item (from masteryPlan). */
  plan: string[];
  labs?: LabSpec;
  bar: number;
  /** Whether a pass of this check certifies "Mastered" (it covers enough of its blueprint). */
  certifies: boolean;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  onClose: () => void;
}

/** A test-out check: fresh items, no hints, no feedback until the end. */
export function TestOut({ examKey, title, plan, labs, bar, certifies, progress, setProgress, onClose }: Props) {
  const [items, setItems] = useState<Item[]>(() => build(plan, labs, bar, progress.puzzleRatings));
  const [warn, setWarn] = useState<string>();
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
        const ok = !!it.correct;
        const outcome = { correct: ok, hintsUsed: 0, skipped: skipped(it) };
        const id = it.kind === "puzzle" ? it.template.id : challengeKey(it.lab, it.challenge);
        const update =
          it.kind === "puzzle"
            ? rate(it.template, puzzleRatings[id] ?? it.template.rating, skills, outcome)
            : rateTags(challengeTags(it.challenge), puzzleRatings[id] ?? it.challenge.rating, skills, outcome);
        for (const [id, d] of Object.entries(update.skills)) {
          const prev = skills[id] ?? { rating: START_RATING, attempted: 0, solved: 0 };
          skills[id] = { rating: d.after, attempted: prev.attempted + 1, solved: prev.solved + (ok ? 1 : 0) };
        }
        puzzleRatings[id] = update.puzzleAfter;
        records.push({
          templateId: id,
          templateVersion: it.kind === "puzzle" ? it.template.version : it.challenge.version,
          seed: it.instance.seed,
          correct: ok,
          skipped: skipped(it),
          hintsUsed: 0,
          at: now,
          ...(it.kind === "puzzle" ? { templateHash: hashOf(it.template) } : {}),
          deltas: update.skills,
          exam: examKey,
        });
      }
      const results = all.map((i) => ({ skill: skillOf(i), correct: !!i.correct }));
      if (passed) Object.assign(skills, masteryBoost(skills, results, bar));
      return {
        ...p,
        skills,
        puzzleRatings,
        attempts: [...p.attempts, ...records].slice(-2000),
        mastery: { ...p.mastery, [examKey]: recordMastery(p.mastery?.[examKey], correct, all.length, now, results.map((r) => r.skill)) },
      };
    });
    setDone(true);
  };

  const answer = (skip: boolean) => {
    const it = items[at]!;
    let next: Item;
    if (it.kind === "lab") {
      if (skip) next = { ...it, feedback: undefined, correct: false };
      else {
        const fb = it.challenge.check(it.instance, it.response);
        if (fb.unreadable) return setWarn(fb.message);
        next = { ...it, feedback: fb, correct: fb.correct };
      }
    } else if (skip) next = { ...it, shown: undefined, correct: false };
    else {
      const kind = it.instance.kind;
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
    setWarn(undefined);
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
              {passed ? (certifies ? "Passed: mastered." : "Passed the partial check.") : "Not this time."} {correct} of {items.length} right ({Math.round((100 * correct) / items.length)}%).
            </div>
            <div className="small">
              {passed
                ? `${certifies ? "" : "This check doesn't cover enough of the material to mark it mastered. "}Topics you answered right at least ${BOOST_MIN_CORRECT} times, with no misses, are now at least ${fmt(bar)}; the rest keep the ratings you earned. They'll still come back in the review queue as they go stale.`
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
            if (it.kind === "lab")
              return (
                <div key={i} className="exam-row">
                  <span className={it.correct ? "up strong" : "down strong"}>{it.correct ? "✓" : "✗"}</span>
                  <div className="grow">
                    <div className="muted small">
                      {it.lab.name} · {skillById.get(skillOf(it))?.name}
                    </div>
                    <div className="strong">{it.challenge.title}</div>
                    <div className="small">{it.feedback ? it.feedback.message : <em>skipped</em>}</div>
                  </div>
                </div>
              );
            const isText = it.instance.format === "text";
            const inChoices = it.instance.kind === "choice" || it.instance.kind === "multi";
            return (
              <div key={i} className="exam-row">
                <span className={it.correct ? "up strong" : "down strong"}>{it.correct ? "✓" : "✗"}</span>
                <div className="grow">
                  <div className="muted small">
                    {skillById.get(skillOf(it))?.name} · {it.instance.instruction}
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
                  {!it.correct && it.shown !== undefined && it.instance.choiceFeedback && it.instance.choices && (
                    <div className="small">
                      <MixedTex text={it.instance.choiceFeedback[it.instance.choices.indexOf(it.shown)] ?? ""} />
                    </div>
                  )}
                  {!it.correct && <Solution steps={it.instance.solution} />}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  const cur = items[at]!;
  const header = (
    <>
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
    </>
  );
  if (cur.kind === "lab") {
    const bench = benchFor(cur.lab)!;
    const View = bench.View;
    return (
      <div className="skills">
        {header}
        <div className="card puzzle">
          <div className="chips">
            <span className="chip">{cur.lab.name}</span>
            <span className="chip">{skillById.get(skillOf(cur))?.name}</span>
          </div>
          <div className="prompt-block">
            <h2>{cur.challenge.title}</h2>
            <div className="muted">{cur.instance.goal}</div>
          </div>
          <Suspense fallback={<div className="muted small">Loading…</div>}>
            <View
              key={at}
              instance={cur.instance}
              response={cur.response}
              preview={false}
              onChange={(r) => {
                setWarn(undefined);
                setItems((all) => all.map((x, i) => (i === at && x.kind === "lab" ? { ...x, response: r } : x)));
              }}
            />
          </Suspense>
          {warn && <div className="warn">{warn}</div>}
          <div className="row">
            <button className="primary" onClick={() => answer(false)}>
              {at + 1 < items.length ? "Submit and continue" : "Submit and finish"}
            </button>
            <button className="link" onClick={() => answer(true)}>
              Skip
            </button>
          </div>
        </div>
      </div>
    );
  }
  const { instance } = cur;
  const isText = instance.format === "text";
  return (
    <div className="skills">
      {header}
      <div className="card puzzle">
        <div className="chips">
          <span className="chip">{skillById.get(skillOf(cur))?.name}</span>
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
