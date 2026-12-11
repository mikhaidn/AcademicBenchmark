import { courseSkills, rng, type Course, type CourseStage, type Primer } from "@academic-benchmark/content/browser";
import { CERTIFY_COVERAGE, pct, retakeAt } from "@academic-benchmark/engine";
import { LABS } from "@academic-benchmark/labs";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { content, skillById } from "./content.ts";
import { courseBuilt, courseMastered, finalCheck, passed, playable, unitCheck, unitMastered, unitPassed, type CheckSpec } from "./mastery.ts";
import { inTime } from "./review.ts";
import { ExternalLink } from "./ExternalLink.tsx";
import { fmt, type Progress } from "./store.ts";
import { TestOut, type LabSpec } from "./TestOut.tsx";
import { PlaygroundLinks } from "./playground/Playground.tsx";
import { playgroundsForCourse } from "./playground/registry.ts";

const STAGES: { id: CourseStage; name: string; note: string }[] = [
  { id: "elementary", name: "Elementary", note: "Grades 3-5" },
  { id: "middle", name: "Middle school", note: "Grades 6-8" },
  { id: "high", name: "High school", note: "Grades 9-12 and AP" },
  { id: "college-y1", name: "First year of engineering", note: "Math, science and engineering core" },
  { id: "test-prep", name: "Test prep", note: "Graduate admissions" },
  { id: "career", name: "Career prep", note: "Professional interviews" },
];

const courses = content.courses;
const courseById = new Map(courses.map((c) => [c.id, c]));
const labById = new Map(LABS.map((l) => [l.id, l]));
/** Courses that list this one as a prereq. */
const leadsTo = (id: string) => courses.filter((c) => c.prereqs.includes(id));

/** A skill counts once it has a rating (from puzzles, labs or placement) at the course's bar. */
const known = (progress: Progress, id: string) => {
  const st = progress.skills[id];
  return st?.attempted || st?.placed ? st.rating : undefined;
};

export function courseStatus(c: Course, progress: Progress) {
  const skills = courseSkills(c);
  const met = skills.filter((id) => (known(progress, id) ?? 0) >= c.threshold).length;
  const started = skills.some((id) => known(progress, id) !== undefined);
  const planned = c.units.reduce((n, u) => n + u.planned.length, 0);
  return { total: skills.length, met, started, planned, done: skills.length > 0 && met === skills.length };
}

/** Built courses not yet done whose prereqs are mostly there (planned prereqs never block). */
function nextUp(progress: Progress): Course[] {
  const ready = (id: string) => {
    const s = courseStatus(courseById.get(id)!, progress);
    return s.total === 0 || s.met / s.total >= 0.75;
  };
  const open = courses.filter((c) => c.stage !== "test-prep" && c.stage !== "career" && !courseStatus(c, progress).done && courseStatus(c, progress).total > 0 && c.prereqs.every(ready));
  const started = open.filter((c) => courseStatus(c, progress).started);
  return [...started, ...open.filter((c) => !started.includes(c))].slice(0, 3);
}

interface Props {
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  courseId?: string;
  setCourseId: (id?: string) => void;
  onPractice: (skillId: string) => void;
  onLab: (labId: string) => void;
  onPlayground?: (id: string) => void;
  onPlacement: () => void;
}

export function Courses(props: Props) {
  const course = props.courseId ? courseById.get(props.courseId) : undefined;
  return course ? <CoursePage course={course} {...props} /> : <Catalog {...props} />;
}

function Progressbar({ met, total }: { met: number; total: number }) {
  const pct = total ? Math.round((100 * met) / total) : 0;
  return (
    <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${Math.max(met ? 4 : 0, pct)}%`, background: met === total && total ? "#1E7B45" : "#2F5FB8" }} />
    </div>
  );
}

function CourseCard({ c, progress, onOpen }: { c: Course; progress: Progress; onOpen: () => void }) {
  const s = courseStatus(c, progress);
  return (
    <button className="skill-card course-card" onClick={onOpen}>
      <div className="between baseline">
        <span className="skill-name strong">{c.name}</span>
        {s.total === 0 ? (
          <span className="chip tiny">Planned</span>
        ) : courseMastered(c, progress) ? (
          <span className="chip tiny mastered-chip">Mastered</span>
        ) : s.done ? (
          <span className="chip tiny done-chip">Done</span>
        ) : null}
      </div>
      <div className="muted tiny">
        {c.equivalent} · <BuiltNote ratio={courseBuilt(c).ratio} />
      </div>
      {s.total > 0 && (
        <>
          <Progressbar met={s.met} total={s.total} />
          <div className="muted tiny">
            {s.met} of {s.total} topics at {fmt(c.threshold)}+{s.planned ? ` · ${s.planned} coming` : ""}
          </div>
        </>
      )}
    </button>
  );
}

function Catalog({ progress, setCourseId, onPlacement }: Props) {
  const up = nextUp(progress);
  const anyStarted = Object.values(progress.skills).some((s) => s.attempted || s.placed);
  return (
    <div className="skills">
      <div>
        <h1>Courses</h1>
        <div className="muted">
          Course equivalents from middle school through a first year of engineering school. Each course is a set of topics from the skill tree, so
          puzzles and labs anywhere on the site count toward it. "Built" is the share of a course's topics that have puzzles or labs so far; a
          course can only be marked Mastered by a check that covers at least {pct(CERTIFY_COVERAGE)}% of it.
        </div>
      </div>

      {!anyStarted && (
        <section className="card placement-cta">
          <div className="grow">
            <div className="card-title">Not sure where to start?</div>
            <div className="muted small">A quick placement estimates your topics in a few puzzles per subject; the courses below fill in from it.</div>
          </div>
          <button className="primary" onClick={onPlacement}>
            Take quick placement
          </button>
        </section>
      )}

      {up.length > 0 && (
        <section className="group">
          <div className="group-head">
            <h2>Next up</h2>
            <span className="muted small">Prerequisites are mostly in place</span>
          </div>
          <div className="grid">
            {up.map((c) => (
              <CourseCard key={c.id} c={c} progress={progress} onOpen={() => setCourseId(c.id)} />
            ))}
          </div>
        </section>
      )}

      {STAGES.map((st) => {
        const list = courses.filter((c) => c.stage === st.id);
        if (!list.length) return null;
        return (
          <section key={st.id} className="group">
            <div className="group-head">
              <h2>{st.name}</h2>
              <span className="muted small">{st.note}</span>
            </div>
            <div className="grid">
              {list.map((c) => (
                <CourseCard key={c.id} c={c} progress={progress} onOpen={() => setCourseId(c.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Check({ ok }: { ok: boolean }) {
  return ok ? (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E7B45" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Met">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ) : (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8A8C91" strokeWidth="2.2" role="img" aria-label="Not yet">
      <circle cx="12" cy="12" r="8" />
    </svg>
  );
}

function CourseLinks({ label, ids, progress, setCourseId }: { label: string; ids: string[]; progress: Progress; setCourseId: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <div className="chips">
      <span className="muted small">{label}</span>
      {ids.map((id) => {
        const c = courseById.get(id)!;
        const s = courseStatus(c, progress);
        return (
          <button key={id} className="mode" onClick={() => setCourseId(id)}>
            {c.name}
            {s.total ? ` · ${s.met}/${s.total}` : " · planned"}
          </button>
        );
      })}
    </div>
  );
}

function CoursePage(props: Props & { course: Course }) {
  const { course: c, progress, setProgress, setCourseId, onPractice, onLab } = props;
  const [exam, setExam] = useState<{ key: string; title: string; plan: string[]; labs: LabSpec; certifies: boolean }>();
  const built = courseBuilt(c);
  const s = courseStatus(c, progress);
  const mastered = courseMastered(c, progress);
  const primerLocked = !!c.primer && !progress.primers?.[c.id];
  const final = finalCheck(c);
  const start = (k: CheckSpec) => setExam({ key: k.key, title: k.title, plan: k.plan, labs: k.labs, certifies: k.offered.certifies });
  if (exam)
    return (
      <TestOut
        key={exam.key}
        examKey={exam.key}
        title={exam.title}
        plan={exam.plan}
        labs={exam.labs}
        bar={c.threshold}
        certifies={exam.certifies}
        progress={progress}
        setProgress={setProgress}
        onClose={() => {
          setExam(undefined);
          window.scrollTo(0, 0);
        }}
      />
    );
  const unlock = () => setProgress((p) => ({ ...p, primers: { ...p.primers, [c.id]: Date.now() } }));
  return (
    <div className="skills">
      <div>
        <button className="link" onClick={() => setCourseId(undefined)}>
          ← All courses
        </button>
        <h1>
          {c.name} {mastered && <span className="chip mastered-chip">Mastered</span>}
        </h1>
        <div className="muted">
          {c.equivalent} · <BuiltNote ratio={built.ratio} />
        </div>
      </div>
      <section className="card">
        <div>{c.summary}</div>
        {c.notice && <div className="muted small">{c.notice}</div>}
        {s.total > 0 ? (
          <>
            <Progressbar met={s.met} total={s.total} />
            <div className="muted small">
              <strong className="ink">
                {s.met} of {s.total}
              </strong>{" "}
              topics at {fmt(c.threshold)}+. {s.done ? "Course done: keep it sharp with the review queue." : "Hold the bar in every topic to finish the course."}
            </div>
          </>
        ) : (
          <div className="muted small">This course is planned: the topics below aren't on the site yet.</div>
        )}
        {c.units.filter((_, i) => unitCheck(c, i).count > 0).length > 1 && final.count > 0 && (
          <TestOutButton
            label={`${final.offered.certifies ? "Test out of the course" : "Take a partial course check"} (${final.count} questions${final.labs.count ? `, ${final.labs.count} in labs` : ""})`}
            check={final}
            scope="course"
            progress={progress}
            done={mastered}
            onStart={() => start(final)}
          />
        )}
        <CourseLinks label="Builds on" ids={c.prereqs} progress={progress} setCourseId={setCourseId} />
        <CourseLinks label="Leads to" ids={leadsTo(c.id).map((x) => x.id)} progress={progress} setCourseId={setCourseId} />
        {props.onPlayground && <PlaygroundLinks label="Free play" ids={playgroundsForCourse(c.id).map((p) => p.id)} onOpen={props.onPlayground} />}
      </section>

      {c.primer && <SectionZero key={c.id} primer={c.primer} done={!primerLocked} onDone={unlock} />}

      {c.units.map((u, i) => {
        const unitDone = unitMastered(c, i, progress);
        const locked = primerLocked && !unitPassed(c, i, progress) && !mastered;
        const check = unitCheck(c, i);
        return (
        <section key={u.name} className="card checkpoint">
          <div className="between wrap baseline">
            <h2 className="cp-title">
              <span className="muted">Unit {i + 1}.</span> {u.name} {unitDone && <span className="chip tiny mastered-chip">Mastered</span>}
            </h2>
            {u.skills.length > 0 && (
              <span className="muted small">
                {u.skills.filter((id) => (known(progress, id) ?? 0) >= c.threshold).length} of {u.skills.length} at {fmt(c.threshold)}+
              </span>
            )}
          </div>
          {u.skills.length > 0 && (
            <div>
              {u.skills.map((id) => {
                const r = known(progress, id);
                const ok = (r ?? 0) >= c.threshold;
                const lab = u.labs.map((l) => labById.get(l)).find((l) => l?.challenges.some((ch) => ch.skills.some((t) => (typeof t === "string" ? t : t.id) === id)));
                return (
                  <div key={id} className="cp-row">
                    <Check ok={ok} />
                    <span className="grow strong">{skillById.get(id)?.name ?? id}</span>
                    <span className="muted cp-rating">{r === undefined ? "Not started" : `${fmt(r)} / ${fmt(c.threshold)}`}</span>
                    {locked ? (
                      <span className="muted small cp-action">Read Section 0</span>
                    ) : playable.has(id) ? (
                      <button className="link strong cp-action" onClick={() => onPractice(id)}>
                        {ok ? "Keep sharp" : "Practice"}
                      </button>
                    ) : lab ? (
                      <button className="link strong cp-action" onClick={() => onLab(lab.id)}>
                        Open lab
                      </button>
                    ) : (
                      <span className="muted small cp-action">Coming soon</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {u.labs.length > 0 && (
            <div className="chips">
              <span className="muted small">Labs</span>
              {u.labs.map((l) => (
                <button key={l} className="mode" disabled={locked} title={locked ? "Read Section 0 first" : undefined} onClick={() => onLab(l)}>
                  {labById.get(l)?.name ?? l}
                </button>
              ))}
            </div>
          )}
          {u.planned.length > 0 && (
            <div className="muted small">
              <strong>Not on the site yet:</strong> {u.planned.join(", ")}.
            </div>
          )}
          {check.count > 0 && (
            <TestOutButton
              label={check.offered.certifies ? "Already know this? Test out" : "Take a partial unit check"}
              check={check}
              scope="unit"
              progress={progress}
              done={unitDone}
              onStart={() => start(check)}
            />
          )}
        </section>
        );
      })}
    </div>
  );
}

/** "62% built": the share of a course's topics that have anything to practice or assess. */
function BuiltNote({ ratio }: { ratio: number }) {
  return (
    <span title="Share of this course's topics, including ones not on the site yet, that have puzzles or lab challenges">
      {pct(ratio)}% built
    </span>
  );
}

/** What a check would cover, and why a partial check can't award "Mastered". */
function coverageNote(check: CheckSpec, scope: "unit" | "course"): string {
  const o = check.offered;
  const covers = `Covers ${o.covered} of ${o.topics} topic${o.topics === 1 ? "" : "s"}${o.planned ? ` (${o.planned} not on the site yet)` : ""}.`;
  if (o.certifies) return covers;
  return `${covers} A ${scope} check must cover ${pct(CERTIFY_COVERAGE)}%${scope === "course" ? " and every unit" : ""} to award Mastered, so passing this one updates your ratings and skips Section 0, but won't mark the ${scope} mastered.`;
}

/** Start a check, or say when a failed one can be retaken. */
function TestOutButton({ label, check, scope, progress, done, onStart }: { label: string; check: CheckSpec; scope: "unit" | "course"; progress: Progress; done: boolean; onStart: () => void }) {
  if (done) return null;
  const rec = progress.mastery?.[check.key];
  if (rec?.passedAt && !check.offered.certifies)
    return (
      <div className="testout">
        <span className="chip tiny">Partial check passed</span>
        <span className="muted small">{coverageNote(check, scope)}</span>
      </div>
    );
  const wait = retakeAt(rec) - Date.now();
  return (
    <div className="testout">
      {wait > 0 ? (
        <span className="muted small">
          Test out: best so far {Math.round((rec?.best ?? 0) * 100)}%. You can retake {inTime(wait)}.
        </span>
      ) : (
        <>
          <button className="secondary" onClick={onStart}>
            {label}
          </button>
          <span className="muted small">
            Mixed questions, no hints, pass at 80%. {coverageNote(check, scope)} {rec ? `Best so far ${Math.round(rec.best * 100)}%.` : ""}
          </span>
        </>
      )}
    </div>
  );
}

/** Stable per-question shuffle, so the right answer isn't always first. */
const order = (n: number, salt: number) => Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 7 + (salt + 1) * 3) % n) - ((b * 7 + (salt + 1) * 3) % n) || a - b);

/** Seconds to wait after a missed concept check before a fresh set is drawn. */
export const CHECK_PAUSE = 20;

/** Pool indexes served on a given attempt: a fresh shuffle each time, `n` of them. */
export function drawCheck(pool: number, n: number, attempt: number): number[] {
  const r = rng(attempt * 7919 + pool);
  const idx = Array.from({ length: pool }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx.slice(0, n);
}

/** Section 0: required reading, then an optional concept check, before practice unlocks. */
function SectionZero({ primer, done, onDone }: { primer: Primer; done: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(!done);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (waitUntil <= now) return;
    const t = setTimeout(() => setNow(Date.now()), 500);
    return () => clearTimeout(t);
  }, [waitUntil, now]);
  const serve = Math.min(primer.serve ?? 4, primer.check.length);
  const served = drawCheck(primer.check.length, serve, attempt);
  const allRight = served.every((qi) => picks[qi] === 0);
  const answered = served.every((qi) => picks[qi] !== undefined);
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  if (!open)
    return (
      <section className="card primer primer-done">
        <div className="between wrap baseline">
          <h2 className="cp-title">
            <span className="muted">Section 0.</span> Before you start
          </h2>
          <button className="link" onClick={() => setOpen(true)}>
            Reread
          </button>
        </div>
      </section>
    );

  return (
    <section className="card primer">
      <div className="between wrap baseline">
        <h2 className="cp-title">
          <span className="muted">Section 0.</span> Before you start
        </h2>
        {done ? (
          <button className="link" onClick={() => setOpen(false)}>
            Collapse
          </button>
        ) : (
          <span className="muted small">Required reading: practice unlocks after this</span>
        )}
      </div>
      <div>
        <div className="card-title">Core ideas</div>
        <ul className="primer-list">
          {primer.ideas.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      {primer.terms.length > 0 && (
        <div>
          <div className="card-title">Key terms</div>
          <dl className="terms">
            {primer.terms.map((t) => (
              <div key={t.term}>
                <dt>{t.term}</dt>
                <dd>{t.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div>
        <div className="card-title">How to think about it</div>
        <p className="primer-text">{primer.intuition}</p>
      </div>
      <div>
        <div className="card-title">Read</div>
        <ul className="primer-list">
          {primer.reading.map((r) => (
            <li key={r.url + r.title}>
              <ExternalLink href={r.url}>{r.title}</ExternalLink>{" "}
              <span className="muted small">
                ({r.source}, {r.license})
                {r.sections ? `: ${r.sections}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {primer.check.length > 0 ? (
        <div className="primer-check">
          <div className="card-title">Check your understanding</div>
          {primer.check.length > serve && (
            <div className="muted small">
              {serve} questions from a pool of {primer.check.length}. Miss one and you get a fresh set after a short pause.
            </div>
          )}
          {served.map((qi, pos) => {
            const q = primer.check[qi]!;
            return (
              <fieldset key={`${attempt}:${qi}`} className="concept">
                <legend className="strong">
                  {pos + 1}. {q.q}
                </legend>
                {order(q.choices.length, qi + attempt * 5).map((ci) => (
                  <label key={ci} className={`concept-choice${checked && picks[qi] === ci ? (ci === 0 ? " right" : " wrong") : ""}`}>
                    <input
                      type="radio"
                      name={`q${attempt}-${qi}`}
                      disabled={checked}
                      checked={picks[qi] === ci}
                      onChange={() => setPicks((p) => ({ ...p, [qi]: ci }))}
                    />
                    {q.choices[ci]}
                  </label>
                ))}
                {checked && picks[qi] !== undefined && (
                  <div className={`small ${picks[qi] === 0 ? "up" : "muted"}`}>
                    {picks[qi] === 0 ? "Right. " : `Not quite: the answer is "${q.choices[0]}". `}
                    {q.why}
                  </div>
                )}
              </fieldset>
            );
          })}
          {done && checked && allRight ? null : checked && allRight ? (
            <button className="primary" onClick={onDone}>
              Unlock the course
            </button>
          ) : checked ? (
            <button
              className="secondary"
              disabled={wait > 0}
              onClick={() => {
                setAttempt((a) => a + 1);
                setPicks({});
                setChecked(false);
              }}
            >
              {wait > 0 ? `Reread the core ideas. New questions in ${wait}s` : "Try a new set"}
            </button>
          ) : (
            <button
              className="secondary"
              disabled={!answered}
              onClick={() => {
                setChecked(true);
                if (!allRight) {
                  setWaitUntil(Date.now() + CHECK_PAUSE * 1000);
                  setNow(Date.now());
                }
              }}
            >
              Check answers
            </button>
          )}
        </div>
      ) : (
        !done && (
          <button className="primary" onClick={onDone}>
            I've read it: unlock the course
          </button>
        )
      )}
    </section>
  );
}
