import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { createReadStream, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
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

/**
 * Write dist/sw.js from sw.template.js once the build is on disk, with the list
 * of files to precache and a version that changes whenever any of them does.
 * Pyodide (about 12 MB) is left out: the service worker caches it the first
 * time the Python playground is opened. So are .woff/.ttf font fallbacks,
 * which browsers that support service workers never need (they use .woff2).
 */
function pwa(): Plugin {
  let outDir = "";
  return {
    name: "pwa-service-worker",
    apply: "build",
    configResolved(c) {
      outDir = join(c.root, c.build.outDir);
    },
    closeBundle() {
      const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split("\\").join("/"))
        .filter((f) => !f.startsWith("pyodide/") && f !== "sw.js" && !/\.(map|woff|ttf)$/.test(f))
        .sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest("hex").slice(0, 12);
      const pyodideVersion = (JSON.parse(readFileSync(join(PYODIDE_DIR, "package.json"), "utf8")) as { version: string }).version;
      const sw = readFileSync(new URL("./sw.template.js", import.meta.url), "utf8")
        .replace("__VERSION__", JSON.stringify(version))
        .replace("__PRECACHE__", JSON.stringify(files))
        .replace("__PYODIDE_VERSION__", JSON.stringify(pyodideVersion));
      writeFileSync(join(outDir, "sw.js"), sw);
    },
  };
}

// GitHub Pages serves the site under /<repo>/; BASE_PATH is set by the deploy workflow.
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), pyodide(), pwa()],
  worker: { format: "es" },
});
