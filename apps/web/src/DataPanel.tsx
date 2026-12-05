import { importPack, makePack, type ImportResult } from "@academic-benchmark/content/browser";
import { challengeKey, challengeTags, LABS } from "@academic-benchmark/labs";
import { checkAnswer, masteryBoost, masteryFromAttempts, masteryPassed, mergeMastery, replay, sittings, type MasteryRecord } from "@academic-benchmark/engine";
import { generate } from "@academic-benchmark/content/browser";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { builtin, calibrationOf, content, groupsFor, importedFrom, packs, savePacks, SUBJECTS, templateById, type Subject } from "./content.ts";
import { download, emptyProgress, type AttemptRecord, type Progress } from "./store.ts";
import { primarySkill } from "./mastery.ts";

const courseBar = new Map(content.courses.map((c) => [c.id, c.threshold]));

/** Check records from a progress file, keeping only well-formed ones. */
function readMastery(raw: unknown): Record<string, MasteryRecord> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, MasteryRecord> = {};
  for (const [k, v] of Object.entries(raw as Record<string, Partial<MasteryRecord>>)) {
    if (typeof v?.lastAt !== "number" || typeof v.best !== "number") continue;
    out[k] = {
      lastAt: v.lastAt,
      best: Math.min(1, Math.max(0, v.best)),
      ...(typeof v.passedAt === "number" ? { passedAt: v.passedAt } : {}),
      ...(Array.isArray(v.covered) ? { covered: v.covered.filter((x): x is string => typeof x === "string") } : {}),
    };
  }
  return out;
}

/** Lab challenges by attempt key, so imported lab attempts are re-rated too. */
const labActivity = new Map(LABS.flatMap((l) => l.challenges.map((c) => [challengeKey(l, c), { tags: challengeTags(c), rating: c.rating }] as const)));

const PROGRESS_FORMAT = "academic-benchmark/progress";

interface Props {
  subject: Subject;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pack";
const today = () => new Date().toISOString().slice(0, 10);

async function readJson(file: File): Promise<unknown> {
  return JSON.parse(await file.text());
}

/** Every imported template must also accept its own answer, like CI checks for built-ins. */
function selfCheck(result: ImportResult): string[] {
  const problems: string[] = [];
  for (const e of result.pack?.templates ?? [])
    for (let seed = 1; seed <= 10; seed++) {
      const i = generate(e.template, seed);
      const r = i.kind === "choice" ? i.correctIndex! : i.kind === "multi" ? i.correctIndices! : i.answerLatex;
      if (!checkAnswer(i, r).correct) {
        problems.push(`${e.template.id}: its own answer "${i.answerLatex}" (seed ${seed}) does not check as correct`);
        break;
      }
    }
  return problems;
}

/** Section 0 completions from a progress file: course id → time read. Ignores anything malformed. */
const readPrimers = (v: unknown): Record<string, number> =>
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === "number")) : {};

export function DataPanel({ subject, progress, setProgress }: Props) {
  const [message, setMessage] = useState<{ ok: boolean; text: string; details?: string[] }>();
  const packInput = useRef<HTMLInputElement>(null);
  const progressInput = useRef<HTMLInputElement>(null);
  const subjectName = SUBJECTS.find((s) => s.id === subject)?.name ?? subject;

  const exportQuestions = () => {
    const skillIds = new Set(groupsFor(subject).flatMap((g) => g.skills.map((s) => s.id)));
    const templates = content.templates.filter((t) => {
      const first = typeof t.skills[0] === "string" ? t.skills[0] : t.skills[0]!.id;
      return skillIds.has(first);
    });
    // Ship pack-defined groups so the file stands alone; built-in groups are known to every install.
    const packGroups = groupsFor(subject).filter((g) => !builtin.groups.some((b) => b.group === g.group));
    const calibration = Object.fromEntries(
      templates.map((t) => {
        const local = progress.puzzleAttempts?.[t.id] ?? 0;
        const prior = calibrationOf.get(t.id);
        if (!local && !prior) return [t.id, undefined];
        return [t.id, { rating: Math.round(progress.puzzleRatings[t.id] ?? prior?.rating ?? t.rating), attempts: local + (prior?.attempts ?? 0) }];
      }),
    );
    const pack = makePack({ id: `${slug(subjectName)}-${today()}`, name: `${subjectName} questions`, templates, groups: packGroups, calibration });
    download(`${pack.id}.questions.json`, pack);
    setMessage({ ok: true, text: `Exported ${templates.length} ${subjectName} templates.` });
  };

  const importQuestions = async (file: File) => {
    let raw: unknown;
    try {
      raw = await readJson(file);
    } catch {
      setMessage({ ok: false, text: "That file isn't valid JSON." });
      return;
    }
    if (packs.some((p) => p.id === (raw as { id?: string })?.id)) {
      setMessage({ ok: false, text: "A pack with that id is already installed. Remove it first to re-import." });
      return;
    }
    const result = importPack(raw, content);
    const problems = [...result.problems, ...selfCheck(result)];
    if (problems.length || !result.pack) {
      setMessage({ ok: false, text: `Nothing was imported: ${problems.length} problem(s).`, details: problems.slice(0, 20) });
      return;
    }
    if (!result.pack.templates.length) {
      setMessage({ ok: true, text: `All ${result.duplicates.length} templates are already in your bank. Nothing to add.` });
      return;
    }
    savePacks([...packs, result.pack]);
    location.reload();
  };

  const removePack = (id: string) => {
    if (!confirm("Remove this pack? Your attempts on its puzzles stay in your history but stop counting until it is re-imported.")) return;
    savePacks(packs.filter((p) => p.id !== id));
    location.reload();
  };

  const exportProgress = () => {
    download(`progress-${today()}.json`, {
      format: PROGRESS_FORMAT,
      version: 1,
      exported_at: new Date().toISOString(),
      attempts: progress.attempts.map(({ deltas: _d, ...a }) => a),
      primers: progress.primers ?? {},
      mastery: progress.mastery ?? {},
    });
    setMessage({ ok: true, text: `Exported ${progress.attempts.length} attempts.` });
  };

  const importProgress = async (file: File) => {
    let raw: { format?: string; attempts?: unknown; primers?: unknown; mastery?: unknown };
    try {
      raw = (await readJson(file)) as typeof raw;
    } catch {
      setMessage({ ok: false, text: "That file isn't valid JSON." });
      return;
    }
    if (raw.format !== PROGRESS_FORMAT || !Array.isArray(raw.attempts)) {
      setMessage({ ok: false, text: "That isn't a progress file exported from here." });
      return;
    }
    const incoming = (raw.attempts as Partial<AttemptRecord>[]).filter(
      (a): a is AttemptRecord =>
        typeof a.templateId === "string" && typeof a.seed === "number" && typeof a.at === "number" && typeof a.correct === "boolean",
    );
    const key = (a: AttemptRecord) => `${a.at}|${a.templateId}|${a.seed}`;
    const merged = new Map(progress.attempts.map((a) => [key(a), a]));
    let added = 0;
    for (const a of incoming)
      if (!merged.has(key(a))) {
        merged.set(key(a), { ...a, skipped: !!a.skipped, hintsUsed: a.hintsUsed ?? 0, deltas: {} });
        added++;
      }
    const attempts = [...merged.values()].sort((x, y) => x.at - y.at);
    const r = replay(attempts, templateById, {
      provisional: (id) => importedFrom.has(id),
      calibratedAttempts: (id) => calibrationOf.get(id)?.attempts ?? 0,
      activity: (id) => labActivity.get(id),
    });
    // Check records: the file's, this device's, and any rebuilt from exam-tagged attempts, merged.
    const tagged = attempts.map((a) => ({ ...a, skill: primarySkill(a.templateId) }));
    const mastery: Record<string, MasteryRecord> = {};
    for (const src of [readMastery(raw.mastery), progress.mastery ?? {}, masteryFromAttempts(tagged)])
      for (const [k, rec] of Object.entries(src)) mastery[k] = mergeMastery(mastery[k], rec)!;
    // Replay rates every attempt but not the lift a passed check gives; reapply it.
    for (const sit of sittings(tagged)) {
      const bar = courseBar.get(sit.exam.split("/")[0]!);
      if (bar && masteryPassed(sit.correct, sit.total)) Object.assign(r.skills, masteryBoost(r.skills, sit.results, bar));
    }
    setProgress({
      ...emptyProgress(),
      mastery,
      skills: r.skills,
      puzzleRatings: r.puzzleRatings,
      puzzleAttempts: r.puzzleAttempts,
      attempts: attempts.map((a, i) => ({ ...a, deltas: r.deltas[i] ?? {} })).slice(-2000),
      primers: { ...progress.primers, ...readPrimers(raw.primers) },
    });
    setMessage({
      ok: true,
      text: `Merged ${added} new attempts and recomputed every rating from ${attempts.length} attempts.${r.skipped ? ` ${r.skipped} refer to puzzles not in this bank and were skipped.` : ""}`,
    });
  };

  return (
    <section className="card data-panel">
      <h2>Import & export</h2>
      <div className="muted small">
        Question packs share puzzles (no student data). Imported puzzles start with a provisional rating: they move your ratings less until about 20
        attempts settle them. Progress files hold your attempt history and test-out results; ratings and Mastered badges are recomputed from them.
      </div>
      <div className="row">
        <button className="secondary" onClick={exportQuestions}>
          Export {subjectName} questions
        </button>
        <button className="secondary" onClick={() => packInput.current?.click()}>
          Import questions
        </button>
        <button className="secondary" onClick={exportProgress}>
          Export progress
        </button>
        <button className="secondary" onClick={() => progressInput.current?.click()}>
          Import progress
        </button>
        <input
          ref={packInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importQuestions(f);
          }}
        />
        <input
          ref={progressInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importProgress(f);
          }}
        />
      </div>
      {message && (
        <div className={message.ok ? "note ok" : "note bad"} role="status">
          {message.text}
          {message.details && (
            <ul>
              {message.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {packs.length > 0 && (
        <div>
          <div className="card-title small">Installed packs</div>
          {packs.map((p) => (
            <div key={p.id} className="cp-row">
              <span className="grow strong">{p.name}</span>
              <span className="muted small">{p.templates.length} templates</span>
              <button className="link" onClick={() => removePack(p.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
