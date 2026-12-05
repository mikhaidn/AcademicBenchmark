import { useEffect, useState } from "react";
import type { Confidence, MasteryRecord, SkillState } from "@academic-benchmark/engine";

/** One served puzzle. template@version + seed regenerates it exactly. */
export interface AttemptRecord {
  templateId: string;
  templateVersion: number;
  seed: number;
  correct: boolean;
  skipped: boolean;
  hintsUsed: number;
  at: number;
  /** Content hash of the template version, so the log can be checked against any bank. */
  templateHash?: string;
  deltas: Record<string, { before: number; after: number }>;
  /** Optional "how sure were you?" tag, for calibration. Never affects ratings. */
  confidence?: Confidence;
  /** A replay from the review queue: recorded, but not rated. */
  review?: boolean;
  /** Answered in a test-out check (no hints, no feedback until the end): the check's key. */
  exam?: string;
}

export interface Progress {
  v: 1;
  skills: Record<string, SkillState>;
  puzzleRatings: Record<string, number>;
  /** Attempts per puzzle, for provisional (imported) puzzles. */
  puzzleAttempts?: Record<string, number>;
  attempts: AttemptRecord[];
  /** Section 0 primers read (and their check passed): course id → time. */
  primers?: Record<string, number>;
  /** Test-out checks: "course/u0" for a unit, "course/final" for the course. */
  mastery?: Record<string, MasteryRecord>;
}

const KEY = "academic-benchmark:progress";
export const emptyProgress = (): Progress => ({ v: 1, skills: {}, puzzleRatings: {}, puzzleAttempts: {}, attempts: [] });
const empty = emptyProgress;

function load(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return p?.v === 1 ? p : empty();
  } catch {
    return empty();
  }
}

/** Progress lives in this browser only (static site, no accounts yet). */
export function useProgress() {
  const [progress, setProgress] = useState<Progress>(load);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(progress)), [progress]);
  return { progress, setProgress, reset: () => setProgress(empty()) };
}

export const fmt = (n: number | undefined) => (n === undefined ? "—" : Math.round(n).toLocaleString("en-US"));

/** Save a JSON file in the browser. */
export function download(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
