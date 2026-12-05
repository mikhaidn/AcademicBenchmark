import { overall } from "@academic-benchmark/engine";
import type { PracticeMode } from "./Practice.tsx";
import { useState } from "react";
import { skillById, skillIdsFor, SUBJECTS, type Subject } from "./content.ts";
import { Courses } from "./Courses.tsx";
import { Privacy, Terms } from "./Legal.tsx";
import { OfflineBadge, PwaToast } from "./PwaStatus.tsx";
import { Credits } from "./Credits.tsx";
import { LABS } from "@academic-benchmark/labs";
import { Labs } from "./labs/Labs.tsx";
import { Playground } from "./playground/Playground.tsx";
import { hasSharedHash } from "./playground/python/share.ts";
import { Practice } from "./Practice.tsx";
import { Skills } from "./Skills.tsx";
import { Standards } from "./Standards.tsx";
import { fmt, useProgress } from "./store.ts";

export type View = "practice" | "labs" | "playground" | "skills" | "courses" | "credits" | "privacy" | "terms" | "standards";

export function App() {
  const { progress, setProgress, reset } = useProgress();
  // A shared Python link (#py=…) opens straight into the Python playground.
  const [view, setView] = useState<View>(() => (hasSharedHash() ? "playground" : "practice"));
  const [subject, setSubject] = useState<Subject>(SUBJECTS[0]?.id ?? "math");
  const [mode, setMode] = useState<PracticeMode>("adaptive");
  const [focusSkill, setFocusSkill] = useState<string>();
  const [courseId, setCourseId] = useState<string>();
  const [labId, setLabId] = useState<string>();
  const [playgroundId, setPlaygroundId] = useState<string | undefined>(() => (hasSharedHash() ? "python" : undefined));

  const practice = (skillId: string) => {
    // Courses mix subjects, so jump to the skill's own subject.
    const own = skillById.get(skillId)?.group.subject;
    if (own) setSubject(own);
    setMode("focus");
    setFocusSkill(skillId);
    setView("practice");
  };

  const openLab = (id: string) => {
    const lab = LABS.find((l) => l.id === id);
    if (lab) setSubject(lab.subject);
    setLabId(id);
    setView("labs");
  };
  const openPlayground = (id?: string) => {
    setPlaygroundId(id);
    setView("playground");
    window.scrollTo(0, 0);
  };
  const placement = () => {
    setMode("placement");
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
            <button
              className={view === "playground" ? "tab active" : "tab"}
              onClick={() => {
                if (view === "playground") setPlaygroundId(undefined);
                setView("playground");
              }}
            >
              Playground
            </button>
            <button className={view === "skills" ? "tab active" : "tab"} onClick={() => setView("skills")}>
              Skills
            </button>
            <button
              className={view === "courses" ? "tab active" : "tab"}
              onClick={() => {
                if (view === "courses") setCourseId(undefined);
                setView("courses");
              }}
            >
              Courses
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
          <OfflineBadge />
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
        ) : view === "standards" ? (
          <Standards onPractice={practice} />
        ) : view === "privacy" ? (
          <Privacy />
        ) : view === "terms" ? (
          <Terms />
        ) : view === "courses" ? (
          <Courses progress={progress} setProgress={setProgress} courseId={courseId} setCourseId={setCourseId} onPractice={practice} onLab={openLab} onPlayground={openPlayground} onPlacement={placement} />
        ) : view === "labs" ? (
          <Labs key={`${subject}:${labId ?? ""}`} subject={subject} progress={progress} setProgress={setProgress} initialLab={labId} onPlayground={openPlayground} />
        ) : view === "playground" ? (
          <Playground id={playgroundId} setId={setPlaygroundId} />
        ) : (
          <Skills
            subject={subject}
            progress={progress}
            setProgress={setProgress}
            onPractice={practice}
            onReview={() => {
              setMode("review");
              setView("practice");
            }}
            onPlacement={placement}
            onReset={reset}
            onStandards={() => setView("standards")}
          />
        )}
      </main>
      <footer className="site-footer small muted">
        <button className="link" onClick={() => setView("standards")}>
          Objectives and standards
        </button>
        {" · "}
        <button className="link" onClick={() => setView("privacy")}>
          Privacy
        </button>
        {" · "}
        <button className="link" onClick={() => setView("terms")}>
          Terms
        </button>
        {" · "}
        <button className="link" onClick={() => setView("credits")}>
          Credits and open-source licenses
        </button>
      </footer>
      <PwaToast />
    </div>
  );
}
