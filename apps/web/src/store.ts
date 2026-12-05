import { useEffect, useState } from "react";
import type { Confidence, SkillState } from "@academic-benchmark/engine";

/** One served puzzle. template@version + seed regenerates it exactly. */
export interface AttemptRecord {
  templateId: string;
  templateVersion: number;
  seed: number;
  correct: boolean;
  skipped: boolean;
  hintsUsed: number;
  at: number;
  deltas: Record<string, { before: number; after: number }>;
  /** Optional "how sure were you?" tag, for calibration. Never affects ratings. */
  confidence?: Confidence;
  /** A replay from the review queue: recorded, but not rated. */
  review?: boolean;
}

export interface Progress {
  v: 1;
  skills: Record<string, SkillState>;
  puzzleRatings: Record<string, number>;
  attempts: AttemptRecord[];
}

const KEY = "academic-benchmark:progress";
const empty = (): Progress => ({ v: 1, skills: {}, puzzleRatings: {}, attempts: [] });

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
