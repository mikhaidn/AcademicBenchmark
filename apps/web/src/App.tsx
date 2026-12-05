import { overall } from "@academic-benchmark/engine";
import type { PracticeMode } from "./Practice.tsx";
import { useState } from "react";
import { skillIdsFor, SUBJECTS, type Subject } from "./content.ts";
import { Credits } from "./Credits.tsx";
import { Labs } from "./labs/Labs.tsx";
import { Practice } from "./Practice.tsx";
import { Skills } from "./Skills.tsx";
import { fmt, useProgress } from "./store.ts";

export type View = "practice" | "labs" | "skills" | "credits";

export function App() {
  const { progress, setProgress, reset } = useProgress();
  const [view, setView] = useState<View>("practice");
  const [subject, setSubject] = useState<Subject>(SUBJECTS[0]?.id ?? "math");
  const [mode, setMode] = useState<PracticeMode>("adaptive");
  const [focusSkill, setFocusSkill] = useState<string>();

  const practise = (skillId: string) => {
    setMode("focus");
    setFocusSkill(skillId);
    setView("practice");
  };

  return (
    <div className="page">
      <header className="topbar">
        <nav className="nav">
          <div className="brand">AcademicBenchmark</div>
          <div className="tabs">
            <button className={view === "practice" ? "tab active" : "tab"} onClick={() => setView("practice")}>
              Puzzles
            </button>
            <button className={view === "labs" ? "tab active" : "tab"} onClick={() => setView("labs")}>
              Labs
            </button>
            <button className={view === "skills" ? "tab active" : "tab"} onClick={() => setView("skills")}>
              Skills
            </button>
          </div>
          <div className="segmented" role="group" aria-label="Subject">
            {SUBJECTS.map((s) => (
              <button
                key={s.id}
                aria-pressed={subject === s.id}
                className={subject === s.id ? "seg on" : "seg"}
                onClick={() => {
                  setSubject(s.id);
                  if (mode === "focus") setMode("adaptive");
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="overall">
            Overall <strong>{fmt(overall(progress.skills, skillIdsFor(subject)))}</strong>
          </div>
        </nav>
      </header>
      <main className="main">
        {view === "practice" ? (
          <Practice
            key={subject}
            subject={subject}
            mode={mode}
            setMode={setMode}
            focusSkill={focusSkill}
            setFocusSkill={setFocusSkill}
            progress={progress}
            setProgress={setProgress}
          />
        ) : view === "credits" ? (
          <Credits />
        ) : view === "labs" ? (
          <Labs key={subject} subject={subject} progress={progress} setProgress={setProgress} />
        ) : (
          <Skills
            subject={subject}
            progress={progress}
            setProgress={setProgress}
            onPractise={practise}
            onReview={() => {
              setMode("review");
              setView("practice");
            }}
            onPlacement={() => {
              setMode("placement");
              setView("practice");
            }}
            onReset={reset}
          />
        )}
      </main>
      <footer className="site-footer small muted">
        <button className="link" onClick={() => setView("credits")}>
          Credits and open-source licenses
        </button>
      </footer>
    </div>
  );
}
