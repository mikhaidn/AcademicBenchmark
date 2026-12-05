/// <reference lib="webworker" />
/**
 * Runs Python with Pyodide off the main thread, so a long loop never freezes
 * the page; "Stop" simply terminates this worker and starts a fresh one.
 */
import type { PyodideInterface } from "pyodide";

export type ToWorker = { type: "run"; id: number; code: string; stdin: string } | { type: "preload"; packages: string[] };
export type FromWorker =
  | { type: "status"; text: string }
  | { type: "ready"; version: string }
  | { type: "out"; text: string; err?: boolean }
  | { type: "image"; png: string }
  | { type: "done"; id: number; ms: number; error?: string }
  | { type: "preloaded"; error?: string };

declare const self: DedicatedWorkerGlobalScope;
const post = (m: FromWorker) => self.postMessage(m);

const VERSION = "314.0.8";
const base = new URL(`${import.meta.env.BASE_URL}pyodide/`, self.location.origin).href;

let py: Promise<PyodideInterface> | undefined;
function boot(): Promise<PyodideInterface> {
  py ??= (async () => {
    post({ type: "status", text: "Loading Python (about 12 MB, once)…" });
    const mod = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as typeof import("pyodide");
    const p = await mod.loadPyodide({
      indexURL: base,
      // Extra packages (numpy, matplotlib…) aren't self-hosted; fetch them from the Pyodide CDN when imported.
      // The service worker keeps each one after its first download, so it works offline from then on.
      packageBaseUrl: `https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/`,
      env: { MPLBACKEND: "AGG" },
    });
    post({ type: "ready", version: p.version });
    return p;
  })();
  return py;
}

const FIGURES = `
import sys
_figs = []
if "matplotlib.pyplot" in sys.modules:
    import io, base64
    import matplotlib.pyplot as _plt
    for _n in _plt.get_fignums():
        _buf = io.BytesIO()
        _plt.figure(_n).savefig(_buf, format="png", dpi=96, bbox_inches="tight")
        _figs.append(base64.b64encode(_buf.getvalue()).decode())
    _plt.close("all")
_figs
`;

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === "preload") {
    // Download packages (and what they depend on) now, so the service worker caches them for offline use.
    try {
      const p = await boot();
      await p.loadPackage(msg.packages, { messageCallback: (m) => post({ type: "status", text: m }), errorCallback: () => {} });
      post({ type: "preloaded" });
    } catch (err) {
      post({ type: "preloaded", error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  const p = await boot();
  const t0 = performance.now();
  const lines = msg.stdin.split("\n");
  if (lines.at(-1) === "") lines.pop();
  // Raw writes keep input() prompts and echoed answers in order.
  const dec = new TextDecoder();
  const decErr = new TextDecoder();
  p.setStdout({ write: (buf) => (post({ type: "out", text: dec.decode(buf, { stream: true }) }), buf.length) });
  p.setStderr({ write: (buf) => (post({ type: "out", text: decErr.decode(buf, { stream: true }), err: true }), buf.length) });
  p.setStdin({
    stdin: () => {
      const next = lines.shift();
      if (next === undefined) throw new Error("input() ran out of lines: add more to the Input box.");
      post({ type: "out", text: next + "\n" });
      return next + "\n";
    },
  });
  try {
    // A fresh namespace per run, so old variables don't leak between runs.
    const globals = p.toPy({});
    try {
      const pending = p.loadPackagesFromImports(msg.code, { messageCallback: (m) => post({ type: "status", text: m }), errorCallback: (m) => post({ type: "status", text: m }) });
      await pending;
    } catch {
      /* unknown imports fail with a normal ImportError below */
    }
    await p.runPythonAsync(msg.code, { globals, filename: "main.py" });
    const figs = p.runPython(FIGURES, { globals });
    for (const png of figs.toJs() as string[]) post({ type: "image", png });
    figs.destroy?.();
    globals.destroy();
    post({ type: "done", id: msg.id, ms: performance.now() - t0 });
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    // Trim Pyodide's internal frames: start the traceback at the student's file.
    const at = text.indexOf('File "main.py"');
    post({ type: "done", id: msg.id, ms: performance.now() - t0, error: at >= 0 ? "Traceback (most recent call last):\n  " + text.slice(at) : text });
  }
};

void boot();
