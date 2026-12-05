import { templateSkills } from "@academic-benchmark/content/browser";
import { calibration, CALIBRATION_MIN, overall, type Confidence } from "@academic-benchmark/engine";
import { dueFor, primaryOf, upcomingFor, inTime } from "./review.ts";
import { content, groupsFor, skillById, type Subject } from "./content.ts";
import { DataPanel } from "./DataPanel.tsx";
import { fmt, type Progress } from "./store.ts";
import type { Dispatch, SetStateAction } from "react";

interface Props {
  subject: Subject;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  onPractice: (skillId: string) => void;
  onReview: () => void;
  onPlacement: () => void;
  onReset: () => void;
  onStandards: () => void;
}

const hasPuzzles = (id: string) => content.templates.some((t) => templateSkills(t).some((s) => s.id === id));

export function Skills({ subject, progress, setProgress, onPractice, onReview, onPlacement, onReset, onStandards }: Props) {
  const groups = groupsFor(subject);
  const started = groups.flatMap((g) => g.skills).filter((s) => progress.skills[s.id]?.attempted);
  const sorted = [...started].sort((a, b) => progress.skills[a.id]!.rating - progress.skills[b.id]!.rating);
  const ids = new Set(groups.flatMap((g) => g.skills.map((s) => s.id)));
  const checkpoints = content.checkpoints.filter((c) => c.skills.every((s) => ids.has(s)));

  return (
    <div className="skills">
      <div className="between wrap">
        <div>
          <h1>Your skills</h1>
          <div className="muted">Every topic has its own rating. Solve puzzles and they move.</div>
        </div>
        {sorted.length > 1 && (
          <div className="small muted row">
            <span>
              <strong className="up">Strongest</strong> {sorted[sorted.length - 1]!.name}
            </span>
            <span>
              <strong className="down">Weakest</strong> {sorted[0]!.name}
            </span>
          </div>
        )}
      </div>

      <SelfCheck subject={subject} progress={progress} onReview={onReview} />
      {!started.length && (
        <section className="card placement-cta">
          <div className="grow">
            <div className="card-title">Coming back to brush up?</div>
            <div className="muted small">A quick placement (at most 8 puzzles) finds where you are, so practice starts near your frontier instead of at the beginning.</div>
          </div>
          <button className="primary" onClick={onPlacement}>
            Take quick placement
          </button>
        </section>
      )}

      {groups.map((g) => {
        const avg = overall(progress.skills, g.skills.map((s) => s.id));
        return (
          <section key={g.group} className="group">
            <div className="group-head">
              <h2>{g.name}</h2>
              <span className="muted small">{avg === undefined ? "not started" : `avg ${fmt(avg)}`}</span>
            </div>
            <div className="grid">
              {g.skills.map((s) => {
                const st = progress.skills[s.id];
                const r = st?.attempted || st?.placed ? st.rating : undefined;
                const pct = r ? Math.max(4, Math.min(100, (r - 1000) / 10)) : 0;
                const playable = hasPuzzles(s.id);
                return (
                  <button
                    key={s.id}
                    className="skill-card"
                    disabled={!playable}
                    onClick={() => onPractice(s.id)}
                    title={[s.objective, ...s.success.map((c) => `• ${c}`), playable ? "" : "No puzzles yet"].filter(Boolean).join("\n")}
                  >
                    <div className="skill-name">{s.name}</div>
                    {s.objective && <div className="skill-obj">{s.objective}</div>}
                    <div className="between baseline">
                      <span className="rating">{fmt(r)}</span>
                      <span className="muted tiny">{st?.attempted ? `${st.solved} solved` : st?.placed ? "Placed (estimate)" : playable ? "Not started" : "Coming soon"}</span>
                    </div>
                    <div className="bar">
                      <div style={{ width: `${pct}%`, background: r && r < 1450 ? "#C77A1A" : "#2F5FB8" }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {checkpoints.map((c) => {
        const met = c.skills.filter((s) => (progress.skills[s]?.rating ?? 0) >= c.threshold && progress.skills[s]?.attempted).length;
        return (
          <section key={c.id} className="card checkpoint">
            <div className="between wrap baseline">
              <h2 className="cp-title">{c.name}</h2>
              <span className="muted">
                <strong className="ink">
                  {met} of {c.skills.length}
                </strong>{" "}
                topics at {fmt(c.threshold)}+
              </span>
            </div>
            {c.description && <div className="muted small">{c.description}</div>}
            <div>
              {c.skills.map((id) => {
                const st = progress.skills[id];
                const ok = !!st?.attempted && st.rating >= c.threshold;
                return (
                  <div key={id} className="cp-row">
                    {ok ? (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E7B45" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Met">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    ) : (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8A8C91" strokeWidth="2.2" role="img" aria-label="Not yet">
                        <circle cx="12" cy="12" r="8" />
                      </svg>
                    )}
                    <span className="grow strong">{skillById.get(id)?.name}</span>
                    <span className="muted cp-rating">{st?.attempted ? `${fmt(st.rating)} / ${fmt(c.threshold)}` : "Not started"}</span>
                    {hasPuzzles(id) ? (
                      <button className="link strong" onClick={() => onPractice(id)}>
                        {ok ? "Keep sharp" : "Practice"}
                      </button>
                    ) : (
                      <span className="muted small cp-action">Coming soon</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <DataPanel subject={subject} progress={progress} setProgress={setProgress} />

      <div className="footer muted small">
        <button className="link" onClick={onStandards}>
          What each skill means, and the standards it maps to
        </button>
        {" · "}
        Progress is saved in this browser only.{" "}
        <button
          className="link"
          onClick={() => {
            if (confirm("Reset all ratings and history in this browser?")) onReset();
          }}
        >
          Reset progress
        </button>
      </div>
    </div>
  );
}

const LEVELS: { id: Confidence; label: string }[] = [
  { id: "sure", label: "When you said sure" },
  { id: "think", label: "When you said think so" },
  { id: "guess", label: "When you said guessing" },
];

const pct = (a: number, b: number) => `${Math.round((100 * a) / b)}%`;

/** Review queue status and confidence calibration for this subject. */
function SelfCheck({ subject, progress, onReview }: { subject: Subject; progress: Progress; onReview: () => void }) {
  const ids = new Set(groupsFor(subject).flatMap((g) => g.skills.map((s) => s.id)));
  const due = dueFor(progress, subject);
  const next = upcomingFor(progress, subject)[0];
  const replays = due.filter((d) => d.kind === "replay").length;
  const stale = due.length - replays;
  const cal = calibration(progress.attempts, primaryOf, ids);
  const ready = cal.tagged >= CALIBRATION_MIN;
  return (
    <div className="selfcheck">
      <section className="card">
        <div className="card-title">Due for review</div>
        {due.length ? (
          <>
            <div className="big">{due.length}</div>
            <div className="muted small">
              {[replays && `${replays} puzzle${replays === 1 ? "" : "s"} to retry`, stale && `${stale} topic${stale === 1 ? "" : "s"} not practiced for a week`].filter(Boolean).join(", ")}. Mixed across topics; retries aren't rated.
            </div>
            <button className="primary" onClick={onReview}>
              Start review
            </button>
          </>
        ) : (
          <div className="muted small">
            Nothing due. Missed, skipped, hinted and guessed puzzles come back here, spaced out as you get them right.
            {next ? ` Next one ${inTime(next.dueAt - Date.now())}.` : ""}
          </div>
        )}
      </section>
      <section className="card">
        <div className="card-title">Do you know what you know?</div>
        {!ready ? (
          <div className="muted small">
            Tap "How sure are you?" before checking a puzzle. After {CALIBRATION_MIN} tagged answers ({cal.tagged} so far) this shows how often each kind of confidence turns out right.
          </div>
        ) : (
          <>
            {LEVELS.map(({ id, label }) => {
              const l = cal.levels[id];
              return (
                <div key={id} className="cal-row">
                  <span className="grow">{label}</span>
                  <span className="cal-bar" aria-hidden>
                    <span style={{ width: l.n ? pct(l.correct, l.n) : "0%" }} />
                  </span>
                  <span className="cal-num">{l.n ? `${pct(l.correct, l.n)} right` : "—"}</span>
                  <span className="muted tiny">{l.n}</span>
                </div>
              );
            })}
            <div className="muted small">
              {cal.levels.sure.n >= 5 && cal.levels.sure.correct / cal.levels.sure.n < 0.8
                ? "Your \"sure\" answers are wrong more often than they should be. Slow down on those."
                : cal.levels.guess.n >= 5 && cal.levels.guess.correct / cal.levels.guess.n > 0.6
                  ? "Your guesses are usually right. You know more than you think."
                  : "Well calibrated: your confidence tracks how often you're right."}
              {cal.sureWrong[0] && ` Most confident misses: ${cal.sureWrong.slice(0, 2).map((w) => skillById.get(w.skill)?.name).join(", ")}.`}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
