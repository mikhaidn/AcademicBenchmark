/**
 * Service worker registration, plus the little state the UI shows about it:
 * whether we're online, whether a new version is waiting, and whether the site
 * has just been saved for offline use. Production builds only.
 */
import { useSyncExternalStore } from "react";

export interface PwaState {
  online: boolean;
  /** A new version is installed and waiting; call applyUpdate() to switch. */
  updateReady: boolean;
  /** The first install finished, so the site now works offline. */
  offlineReady: boolean;
}

let state: PwaState = { online: typeof navigator === "undefined" ? true : navigator.onLine, updateReady: false, offlineReady: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export const usePwa = () => useSyncExternalStore(subscribe, () => state);

let waiting: ServiceWorker | null = null;
let updateRequested = false;

export function applyUpdate() {
  if (!waiting) return location.reload();
  updateRequested = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export function dismissOfflineReady() {
  set({ offlineReady: false });
}

export function registerServiceWorker() {
  addEventListener("online", () => set({ online: true }));
  addEventListener("offline", () => set({ online: false }));
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Reload onto the new version when it takes over (here or from another tab),
    // but not when the very first install starts controlling the page.
    if ((!hadController && !updateRequested) || reloading) return;
    reloading = true;
    location.reload();
  });

  const track = (sw: ServiceWorker) => {
    sw.addEventListener("statechange", () => {
      if (sw.state !== "installed") return;
      if (navigator.serviceWorker.controller) {
        waiting = sw;
        set({ updateReady: true });
      } else set({ offlineReady: true });
    });
  };

  addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL, updateViaCache: "none" });
      if (reg.waiting && navigator.serviceWorker.controller) {
        waiting = reg.waiting;
        set({ updateReady: true });
      }
      if (reg.installing) track(reg.installing);
      reg.addEventListener("updatefound", () => reg.installing && track(reg.installing));
      // Look for a new deploy when the tab comes back, and hourly while it stays open.
      const check = () => navigator.onLine && reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
      setInterval(check, 60 * 60 * 1000);
    } catch {
      /* no offline support (private mode, blocked storage): the site still works online */
    }
  });
}

/** Python packages the playground can save for offline use, with Pyodide's own name for each. */
export const OFFLINE_PY_PACKAGES = ["numpy", "matplotlib"];

/** Whether the Python cache holds the Pyodide core and each named package (any of their files). */
export async function pythonCachedFor(packages: string[]): Promise<boolean> {
  if (!("caches" in globalThis)) return false;
  const names = (await caches.keys()).filter((k) => k.startsWith("ab-python-"));
  if (!names.length) return false;
  const urls = (await Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url)))).flat();
  const has = (re: RegExp) => urls.some((u) => re.test(u));
  return has(/\/pyodide\.asm\.wasm$/) && has(/\/python_stdlib\.zip$/) && packages.every((p) => has(new RegExp(`/${p}-[^/]*\\.whl$`, "i")));
}
