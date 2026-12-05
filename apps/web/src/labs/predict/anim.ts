import { useEffect, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Seconds since `running` became true, ticking every frame, and frozen at
 * `stopAt` (if given). Users who prefer reduced motion jump straight to the end.
 */
export function useClock(running: boolean, stopAt = Infinity, restartKey: unknown = 0): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) {
      setT(0);
      return;
    }
    if (reduced()) {
      setT(Number.isFinite(stopAt) ? stopAt : 0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const s = (now - start) / 1000;
      setT(Math.min(s, stopAt));
      if (s < stopAt) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, stopAt, restartKey]);
  return t;
}

export const PALETTE = ["#2F5FB8", "#C77A1A", "#1E7B45", "#8A8C91"] as const;
export const TENSION = "#2F5FB8";
export const COMPRESSION = "#B3261E";
