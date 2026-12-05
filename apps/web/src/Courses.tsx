import { courseSkills, templateSkills, type Course, type CourseStage, type Primer } from "@academic-benchmark/content/browser";
import { FINAL_LAB_ITEMS, FINAL_MAX_ITEMS, LAB_ONLY_UNIT_ITEMS, masteryPlan, retakeAt, UNIT_ITEMS_PER_SKILL, UNIT_LAB_ITEMS, UNIT_MAX_ITEMS } from "@academic-benchmark/engine";
import { challengeTags } from "@academic-benchmark/labs";
import { LABS } from "@academic-benchmark/labs";
import { useState, type Dispatch, type SetStateAction } from "react";
import { content, skillById } from "./content.ts";
import { inTime } from "./review.ts";
import { fmt, type Progress } from "./store.ts";
import { benchFor } from "./labs/workbench.ts";
import { TestOut, type LabChoice, type LabSpec } from "./TestOut.tsx";

const STAGES: { id: CourseStage; name: string; note: string }[] = [
  { id: "elementary", name: "Elementary", note: "Grades 3-5" },
  { id: "middle", name: "Middle school", note: "Grades 6-8" },
  { id: "high", name: "High school", note: "Grades 9-12 and AP" },
  { id: "college-y1", name: "First year of engineering", note: "Math, science and engineering core" },
  { id: "test-prep", name: "Test prep", note: "Graduate admissions" },
];

const courses = content.courses;
const courseById = new Map(courses.map((c) => [c.id, c]));
const labById = new Map(LABS.map((l) => [l.id, l]));
const playable = new Set(content.templates.flatMap((t) => templateSkills(t).map((s) => s.id)));
/** Courses that list this one as a prereq. */
const leadsTo = (id: string) => courses.filter((c) => c.prereqs.includes(id));

/** A skill counts once it has a rating (from puzzles, labs or placement) at the course's bar. */
const known = (progress: Progress, id: string) => {
  const st = progress.skills[id];
  return st?.attempted || st?.placed ? st.rating : undefined;
};

/** Puzzle-playable skills, in order, that a test-out check can ask about. */
const testable = (ids: string[]) => [...new Set(ids.filter((id) => playable.has(id)))];
/** Lab challenges from these labs whose primary skill is one of these skills. */
const labChoices = (labIds: string[], skills: string[]): LabChoice[] =>
  [...new Set(labIds)].flatMap((id) => {
    const lab = labById.get(id);
    if (!lab || !benchFor(lab)) return [];
    return lab.challenges.filter((ch) => skills.includes(challengeTags(ch)[0]!.id)).map((challenge) => ({ lab, challenge }));
  });
type CourseUnitT = Course["units"][number];
/** The lab part of a unit check: one challenge next to puzzles, a few when the unit is labs-only. */
function unitLabs(u: CourseUnitT): LabSpec {
  const choices = labChoices(u.labs, u.skills);
  const puzzles = testable(u.skills).length > 0;
  return { choices, count: Math.min(choices.length, puzzles ? UNIT_LAB_ITEMS : LAB_ONLY_UNIT_ITEMS), prefer: u.skills.filter((id) => !playable.has(id)) };
}
/** A unit has a check if it has puzzles or lab challenges to ask. */
const unitCheckable = (u: CourseUnitT) => testable(u.skills).length > 0 || unitLabs(u).count > 0;
const unitKey = (c: Course, i: number) => `${c.id}/u${i}`;
const finalKey = (c: Course) => `${c.id}/final`;
const passed = (progress: Progress, key: string) => !!progress.mastery?.[key]?.passedAt;
/** A unit is mastered by passing its own check or the course final. */
export const unitMastered = (c: Course, i: number, progress: Progress) => passed(progress, unitKey(c, i)) || passed(progress, finalKey(c));
/** A course is mastered by its final, or by passing every unit that has a check. */
export function courseMastered(c: Course, progress: Progress) {
  if (passed(progress, finalKey(c))) return true;
  const units = c.units.map((u, i) => i).filter((i) => unitCheckable(c.units[i]!));
  return units.length > 0 && units.every((i) => unitMastered(c, i, progress));
}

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
  const open = courses.filter((c) => c.stage !== "test-prep" && !courseStatus(c, progress).done && courseStatus(c, progress).total > 0 && c.prereqs.every(ready));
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
      <div className="muted tiny">{c.equivalent}</div>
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
          puzzles and labs anywhere on the site count toward it.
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
  const [exam, setExam] = useState<{ key: string; title: string; plan: string[]; labs: LabSpec }>();
  const s = courseStatus(c, progress);
  const mastered = courseMastered(c, progress);
  const primerLocked = !!c.primer && !progress.primers?.[c.id];
  const finalSkills = testable(courseSkills(c));
  const finalPlan = masteryPlan(finalSkills, 1, FINAL_MAX_ITEMS);
  const finalChoices = labChoices(c.units.flatMap((u) => u.labs), courseSkills(c));
  const finalLabs: LabSpec = { choices: finalChoices, count: Math.min(finalChoices.length, FINAL_LAB_ITEMS), prefer: courseSkills(c).filter((id) => !playable.has(id)) };
  const finalCount = (finalSkills.length ? finalPlan.length : 0) + finalLabs.count;
  if (exam)
    return (
      <TestOut
        key={exam.key}
        examKey={exam.key}
        title={exam.title}
        plan={exam.plan}
        labs={exam.labs}
        bar={c.threshold}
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
        <div className="muted">{c.equivalent}</div>
      </div>
      <section className="card">
        <div>{c.summary}</div>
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
        {c.units.filter(unitCheckable).length > 1 && finalCount > 0 && (
          <TestOutButton
            label={`Test out of the course (${finalCount} questions${finalLabs.count ? `, ${finalLabs.count} in labs` : ""})`}
            examKey={finalKey(c)}
            progress={progress}
            done={passed(progress, finalKey(c))}
            onStart={() => setExam({ key: finalKey(c), title: c.name, plan: finalSkills.length ? finalPlan : [], labs: finalLabs })}
          />
        )}
        <CourseLinks label="Builds on" ids={c.prereqs} progress={progress} setCourseId={setCourseId} />
        <CourseLinks label="Leads to" ids={leadsTo(c.id).map((x) => x.id)} progress={progress} setCourseId={setCourseId} />
      </section>

      {c.primer && <SectionZero key={c.id} primer={c.primer} done={!primerLocked} onDone={unlock} />}

      {c.units.map((u, i) => {
        const unitDone = unitMastered(c, i, progress);
        const locked = primerLocked && !unitDone && !mastered;
        const unitSkills = testable(u.skills);
        const labSpec = unitLabs(u);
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
          {(unitSkills.length > 0 || labSpec.count > 0) && (
            <TestOutButton
              label="Already know this? Test out"
              examKey={unitKey(c, i)}
              progress={progress}
              done={unitDone}
              onStart={() => setExam({ key: unitKey(c, i), title: u.name, plan: unitSkills.length ? masteryPlan(unitSkills, UNIT_ITEMS_PER_SKILL, UNIT_MAX_ITEMS) : [], labs: labSpec })}
            />
          )}
        </section>
        );
      })}
    </div>
  );
}

/** Start a check, or say when a failed one can be retaken. */
function TestOutButton({ label, examKey, progress, done, onStart }: { label: string; examKey: string; progress: Progress; done: boolean; onStart: () => void }) {
  if (done) return null;
  const rec = progress.mastery?.[examKey];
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
          <span className="muted small">Mixed questions, no hints, pass at 80%. {rec ? `Best so far ${Math.round(rec.best * 100)}%.` : "Skips Section 0 for this part."}</span>
        </>
      )}
    </div>
  );
}

/** Stable per-question shuffle, so the right answer isn't always first. */
const order = (n: number, salt: number) => Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 7 + (salt + 1) * 3) % n) - ((b * 7 + (salt + 1) * 3) % n) || a - b);

/** Section 0: required reading, then an optional concept check, before practice unlocks. */
function SectionZero({ primer, done, onDone }: { primer: Primer; done: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(!done);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const allRight = primer.check.every((_, i) => picks[i] === 0);
  const answered = primer.check.every((_, i) => picks[i] !== undefined);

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
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.title}
              </a>{" "}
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
          {primer.check.map((q, qi) => (
            <fieldset key={q.q} className="concept">
              <legend className="strong">{q.q}</legend>
              {order(q.choices.length, qi).map((ci) => (
                <label key={ci} className={`concept-choice${checked && picks[qi] === ci ? (ci === 0 ? " right" : " wrong") : ""}`}>
                  <input
                    type="radio"
                    name={`q${qi}`}
                    checked={picks[qi] === ci}
                    onChange={() => {
                      setPicks((p) => ({ ...p, [qi]: ci }));
                      setChecked(false);
                    }}
                  />
                  {q.choices[ci]}
                </label>
              ))}
              {checked && picks[qi] !== undefined && <div className={`small ${picks[qi] === 0 ? "up" : "muted"}`}>{picks[qi] === 0 ? `Right. ${q.why}` : "Not quite. Reread the core ideas and try again."}</div>}
            </fieldset>
          ))}
          {done ? null : checked && allRight ? (
            <button className="primary" onClick={onDone}>
              Unlock the course
            </button>
          ) : (
            <button className="secondary" disabled={!answered} onClick={() => setChecked(true)}>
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
