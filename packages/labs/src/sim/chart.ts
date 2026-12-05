/**
 * A generic "setup cards, then a chart of what happened" scene, shared by the
 * thermo and kinetics labs. Setup is visible before the commit; the chart and
 * notes are only drawn after it.
 */
export interface Series {
  label: string;
  /** Palette slot: 0 blue, 1 orange, 2 green, 3 gray. */
  color: 0 | 1 | 2 | 3;
  pts: [number, number][];
  dashed?: boolean;
  /** Hidden until the run, when the chart itself is visible beforehand. */
  afterOnly?: boolean;
}

export interface ChartScene {
  kind: "chart";
  setup: { title: string; rows: [string, string][] }[];
  chart: { x: string; y: string; xMax: number; yMin: number; yMax: number; series: Series[]; /** Horizontal reference lines, e.g. a target temperature. */
    marks?: { y: number; label: string }[];
    /** Direction arrows (unit-free dx, dy in data units) and text labels drawn on the plot. */
    arrows?: { x: number; y: number; dx: number; dy: number }[];
    labels?: { x: number; y: number; text: string }[];
    xMin?: number;
  };
  /** "always" shows the chart before the run too (e.g. a given PV cycle); default is after only. */
  show?: "always" | "after";
  /** Measurements shown after the run, e.g. "Forward reactions in the last 10 s: 212". */
  notes: string[];
}

/** Thin a long trace to at most `n` points for drawing. */
export function thin(pts: [number, number][], n = 200): [number, number][] {
  if (pts.length <= n) return pts;
  const step = (pts.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => pts[Math.round(i * step)]!);
}

/** A round upper bound for an axis. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
