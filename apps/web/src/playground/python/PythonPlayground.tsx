import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { OFFLINE_PY_PACKAGES, pythonCachedFor, usePwa } from "../../pwa.ts";
import { shareLink, takeShared } from "./share.ts";
import { STARTERS } from "./starters.ts";
import type { FromWorker, ToWorker } from "./worker.ts";

const KEY = "ab.playground.python.v1";
const SAVED_KEY = "ab.playground.python.saved.v1";

interface SavedProgram {
  name: string;
  code: string;
  stdin: string;
  at: number;
}

function loadSaved(): SavedProgram[] {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(s) ? s.filter((x) => typeof x?.name === "string" && typeof x?.code === "string") : [];
  } catch {
    return [];
  }
}

interface Line {
  text: string;
  err?: boolean;
  png?: string;
}

function load(): { code: string; stdin: string } {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof s?.code === "string") return { code: s.code, stdin: s.stdin ?? "" };
  } catch {
    /* fresh */
  }
  return { code: STARTERS[0]!.code, stdin: "" };
}

/** A Python editor and console. Code runs in a Web Worker with Pyodide (CPython compiled to WebAssembly). */
export default function PythonPlayground() {
  const [{ code, stdin }, setBuf] = useState(load);
  const [out, setOut] = useState<Line[]>([]);
  const [status, setStatus] = useState("Starting Python…");
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [saved, setSavedList] = useState<SavedProgram[]>(loadSaved);
  const [name, setName] = useState("");
  const [link, setLink] = useState<string>();
  const [note, setNote] = useState<string>();
  // Offline: "unknown" until checked, then whether numpy and matplotlib are already cached.
  const [offline, setOffline] = useState<"unknown" | "no" | "saving" | "yes" | "failed">("unknown");
  const { online } = usePwa();
  const storeSaved = (list: SavedProgram[]) => {
    setSavedList(list);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  };
  const saveAs = (n: string, c = code, i = stdin) => {
    const clean = n.trim() || `Program ${saved.length + 1}`;
    storeSaved([{ name: clean, code: c, stdin: i, at: Date.now() }, ...saved.filter((p) => p.name !== clean)].slice(0, 50));
    return clean;
  };
  const worker = useRef<Worker>(undefined);
  const runId = useRef(0);
  const outRef = useRef<HTMLDivElement>(null);
  // Prints arrive one write at a time; collect them and render once per frame.
  const pending = useRef<Line[]>([]);
  const frame = useRef(0);
  const push = (l: Line) => {
    const q = pending.current;
    const last = q.at(-1);
    if (last && !last.png && !l.png && !!last.err === !!l.err) last.text += l.text;
    else q.push({ ...l });
    frame.current ||= requestAnimationFrame(flush);
  };
  const flush = () => {
    frame.current = 0;
    const q = pending.current;
    pending.current = [];
    if (!q.length) return;
    setOut((o) => {
      const next = [...o];
      for (const l of q) {
        const last = next.at(-1);
        if (last && !last.png && !l.png && !!last.err === !!l.err) next[next.length - 1] = { ...last, text: (last.text + l.text).slice(-200000) };
        else next.push(l);
      }
      return next.slice(-200);
    });
  };

  const spawn = () => {
    worker.current?.terminate();
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === "status") setStatus(m.text);
      else if (m.type === "preloaded") {
        setOffline(m.error ? "failed" : "yes");
        setStatus(m.error ? "Couldn't save the packages. Check your connection and try again." : "numpy and matplotlib saved for offline use");
      }
      else if (m.type === "ready") {
        setReady(true);
        setStatus(`Python ${m.version.replace(/^(\d)(\d+)\./, "$1.$2.")} ready`);
      } else if (m.type === "out") push({ text: m.text, err: m.err });
      else if (m.type === "image") push({ text: "", png: m.png });
      else if (m.type === "done" && m.id === runId.current) {
        if (m.error) push({ text: m.error + "\n", err: true });
        flush();
        setRunning(false);
        setStatus(`Finished in ${m.ms < 1000 ? `${Math.round(m.ms)} ms` : `${(m.ms / 1000).toFixed(1)} s`}`);
      }
    };
    w.onerror = (e) => {
      setStatus(`Python couldn't start: ${e.message || "network error"}`);
      setRunning(false);
    };
    worker.current = w;
  };

  useEffect(() => {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller)
      void pythonCachedFor(OFFLINE_PY_PACKAGES).then((yes) => setOffline((o) => (o === "unknown" ? (yes ? "yes" : "no") : o)));
  }, []);
  const saveOffline = () => {
    setOffline("saving");
    worker.current?.postMessage({ type: "preload", packages: OFFLINE_PY_PACKAGES } satisfies ToWorker);
  };

  useEffect(() => {
    spawn();
    // Opened from a share link: load it, keeping what was in the editor as an autosave.
    void takeShared().then((sh) => {
      if (!sh) return;
      setBuf((cur) => {
        if (cur.code.trim() && cur.code !== sh.code) {
          const list = loadSaved();
          const entry = { name: "Autosave before shared link", code: cur.code, stdin: cur.stdin, at: Date.now() };
          storeSaved([entry, ...list.filter((p) => p.name !== entry.name)].slice(0, 50));
          setNote("Loaded a shared program. Your previous code is under My programs as “Autosave before shared link”.");
        } else setNote("Loaded a shared program.");
        return sh;
      });
    });
    return () => worker.current?.terminate();
  }, []);

  const share = async () => {
    try {
      const url = await shareLink({ code, stdin });
      setLink(url);
      await navigator.clipboard?.writeText(url).then(
        () => setNote("Share link copied. Anyone who opens it gets this program; nothing is uploaded."),
        () => setNote("Copy the link below to share this program."),
      );
    } catch {
      setNote("This browser can't make share links.");
    }
  };

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ code, stdin }));
  }, [code, stdin]);

  useEffect(() => {
    outRef.current?.scrollTo(0, outRef.current.scrollHeight);
  }, [out]);

  const run = () => {
    if (running) return;
    pending.current = [];
    setOut([]);
    setRunning(true);
    if (ready) setStatus("Running…");
    const msg: ToWorker = { type: "run", id: ++runId.current, code, stdin };
    worker.current?.postMessage(msg);
  };

  const stop = () => {
    // No way to interrupt Python mid-loop without cross-origin isolation, so restart the worker.
    setReady(false);
    setRunning(false);
    setOut((o) => [...o, { text: "Stopped.\n", err: true }]);
    setOffline((o) => (o === "saving" ? "no" : o));
    spawn();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      run();
      return;
    }
    if (e.key === "Tab" && !e.shiftKey) {
      // Tab indents by four spaces (Shift+Tab or Esc then Tab still moves focus).
      e.preventDefault();
      const t = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = t;
      const next = code.slice(0, a) + "    " + code.slice(b);
      setBuf((s) => ({ ...s, code: next }));
      requestAnimationFrame(() => t.setSelectionRange(a + 4, a + 4));
    } else if (e.key === "Enter") {
      // Keep the current indent, and add one after a colon.
      const t = e.currentTarget;
      const a = t.selectionStart;
      const lineStart = code.lastIndexOf("\n", a - 1) + 1;
      const line = code.slice(lineStart, a);
      const indent = (line.match(/^\s*/)?.[0] ?? "") + (/:\s*$/.test(line) ? "    " : "");
      if (!indent) return;
      e.preventDefault();
      const next = code.slice(0, a) + "\n" + indent + code.slice(t.selectionEnd);
      setBuf((s) => ({ ...s, code: next }));
      requestAnimationFrame(() => t.setSelectionRange(a + 1 + indent.length, a + 1 + indent.length));
    }
  };

  const units = [...new Set(STARTERS.map((s) => s.unit))];
  const lineCount = code.split("\n").length;

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <div className="between">
            <div className="row">
              <button className="primary" onClick={run} disabled={running}>
                {running ? "Running…" : "Run"}
              </button>
              {running && (
                <button className="secondary" onClick={stop}>
                  Stop
                </button>
              )}
            </div>
            <span className="muted small" role="status">
              {status}
            </span>
          </div>
          <div className="py-editor">
            <pre className="py-gutter" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")}
            </pre>
            <textarea
              aria-label="Python code"
              className="py-code"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              value={code}
              onKeyDown={onKey}
              onChange={(e) => setBuf((s) => ({ ...s, code: e.target.value }))}
              rows={Math.max(14, lineCount + 1)}
            />
          </div>
          <div className="muted tiny">Ctrl+Enter (⌘+Enter on Mac) runs. Tab indents. Your code is saved in this browser.</div>
          <div className="row">
            <button className="secondary" onClick={share}>
              Share link
            </button>
            {(offline === "no" || offline === "failed" || offline === "saving") && (
              <button
                className="secondary"
                onClick={saveOffline}
                disabled={offline === "saving" || !online}
                title="Downloads numpy and matplotlib (about 15 MB) from cdn.jsdelivr.net and keeps them in this browser, so programs that import them run offline."
              >
                {offline === "saving" ? "Saving for offline…" : "Save numpy and matplotlib for offline"}
              </button>
            )}
            {offline === "yes" && <span className="muted small">Python, numpy and matplotlib work offline.</span>}
            {note && <span className="muted small">{note}</span>}
          </div>
          {link && <input className="text-input py-link" readOnly aria-label="Share link" value={link} onFocus={(e) => e.currentTarget.select()} />}
        </div>
        <div className="card">
          <div className="card-title">Output</div>
          <div className="py-out" ref={outRef} aria-live="polite">
            {out.length === 0 && <span className="muted">Run your program to see its output here.</span>}
            {out.map((l, i) =>
              l.png ? (
                <img key={i} className="py-fig" src={`data:image/png;base64,${l.png}`} alt="Figure from your program" />
              ) : (
                <span key={i} className={l.err ? "py-err" : undefined}>
                  {l.text}
                </span>
              ),
            )}
          </div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <label className="card-title" htmlFor="py-stdin">
            Input
          </label>
          <div className="muted small">Each line is one answer to input().</div>
          <textarea id="py-stdin" className="py-stdin" rows={4} spellCheck={false} value={stdin} onChange={(e) => setBuf((s) => ({ ...s, stdin: e.target.value }))} />
        </div>
        <div className="card">
          <div className="card-title">My programs</div>
          <div className="row py-save">
            <input className="text-input" aria-label="Program name" placeholder="Name this program" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (setNote(`Saved “${saveAs(name)}”.`), setName(""))} />
            <button
              className="secondary"
              onClick={() => {
                setNote(`Saved “${saveAs(name)}”.`);
                setName("");
              }}
            >
              Save
            </button>
          </div>
          {saved.length === 0 ? (
            <div className="muted small">Saved programs stay in this browser.</div>
          ) : (
            <div className="py-saved">
              {saved.map((p) => (
                <div key={p.name} className="between small">
                  <button className="link left" onClick={() => (setBuf({ code: p.code, stdin: p.stdin }), setNote(`Opened “${p.name}”.`))}>
                    {p.name}
                  </button>
                  <button className="cb-x" aria-label={`Delete ${p.name}`} onClick={() => storeSaved(saved.filter((x) => x.name !== p.name))}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-title">Starter programs</div>
          <div className="muted small">From the Intro programming course. Loading one replaces your code.</div>
          {units.map((u) => (
            <div key={u} className="py-starters">
              <div className="tiny muted strong">{u}</div>
              {STARTERS.filter((s) => s.unit === u).map((s) => (
                <button key={s.id} className="link" onClick={() => setBuf({ code: s.code, stdin: s.stdin ?? "" })}>
                  {s.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
