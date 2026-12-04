import { templateSkills } from "@academic-benchmark/content/browser";
import { overall } from "@academic-benchmark/engine";
import { content, groupsFor, skillById, type Subject } from "./content.ts";
import { DataPanel } from "./DataPanel.tsx";
import { fmt, type Progress } from "./store.ts";
import type { Dispatch, SetStateAction } from "react";

interface Props {
  subject: Subject;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
  onPractise: (skillId: string) => void;
  onReset: () => void;
}

const hasPuzzles = (id: string) => content.templates.some((t) => templateSkills(t).some((s) => s.id === id));

export function Skills({ subject, progress, setProgress, onPractise, onReset }: Props) {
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
                const r = st?.attempted ? st.rating : undefined;
                const pct = r ? Math.max(4, Math.min(100, (r - 1000) / 10)) : 0;
                const playable = hasPuzzles(s.id);
                return (
                  <button key={s.id} className="skill-card" disabled={!playable} onClick={() => onPractise(s.id)} title={playable ? "Practise this topic" : "No puzzles yet"}>
                    <div className="skill-name">{s.name}</div>
                    <div className="between baseline">
                      <span className="rating">{fmt(r)}</span>
                      <span className="muted tiny">{st?.attempted ? `${st.solved} solved` : playable ? "Not started" : "Coming soon"}</span>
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
                      <button className="link strong" onClick={() => onPractise(id)}>
                        {ok ? "Keep sharp" : "Practise"}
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
