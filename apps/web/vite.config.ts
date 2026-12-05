import react from "@vitejs/plugin-react";
import { createReadStream, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const require = createRequire(import.meta.url);
const PYODIDE_DIR = dirname(require.resolve("pyodide/package.json"));
/** The Pyodide runtime files the Python playground loads; packages like numpy come from the Pyodide CDN on demand. */
const PYODIDE_FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const TYPES: Record<string, string> = { mjs: "text/javascript", wasm: "application/wasm", zip: "application/zip", json: "application/json" };

/** Serve Pyodide from /pyodide/ in dev, and copy it into the build, so the core runtime is self-hosted. */
function pyodide(): Plugin {
  return {
    name: "self-host-pyodide",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/\/pyodide\/([\w.-]+)$/);
        if (!m || !PYODIDE_FILES.includes(m[1]!)) return next();
        res.setHeader("Content-Type", TYPES[m[1]!.split(".").pop()!] ?? "application/octet-stream");
        createReadStream(join(PYODIDE_DIR, m[1]!)).pipe(res);
      });
    },
    generateBundle() {
      for (const f of PYODIDE_FILES) this.emitFile({ type: "asset", fileName: `pyodide/${f}`, source: readFileSync(join(PYODIDE_DIR, f)) });
    },
  };
}

// GitHub Pages serves the site under /<repo>/; BASE_PATH is set by the deploy workflow.
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), pyodide()],
  worker: { format: "es" },
});
