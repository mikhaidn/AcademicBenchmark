#!/usr/bin/env node
// Fails if the built site would load anything from a third party on page load.
// HTML and CSS may only reference same-origin assets; JS may not reference
// known tracking, font or CDN hosts except those named in the privacy notice.
// Update ALLOWED_JS_HOSTS and apps/web/src/Legal.tsx together.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] ?? "apps/web/dist";
const ALLOWED_JS_HOSTS = new Set(["cdn.jsdelivr.net"]); // Python playground packages, on demand only
const WATCHED = /\b(?:[a-z0-9-]+\.)*(googleapis\.com|gstatic\.com|google-analytics\.com|googletagmanager\.com|doubleclick\.net|jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|fontawesome\.com|typekit\.net|facebook\.net|hotjar\.com|segment\.(?:io|com)|sentry\.io|plausible\.io)\b/gi;

const files = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
const problems = [];
for (const f of files(dist)) {
  const text = /\.(html|css|js|mjs)$/.test(f) ? readFileSync(f, "utf8") : "";
  if (/\.(html|css)$/.test(f)) {
    for (const m of text.matchAll(/(?:src|href)\s*=\s*["']?(https?:)?\/\/[^"'\s>]+|url\(\s*["']?(?:https?:)?\/\/[^)"']+/gi)) problems.push(`${f}: ${m[0]}`);
  }
  if (/\.(js|mjs)$/.test(f)) {
    for (const m of text.matchAll(WATCHED)) if (!ALLOWED_JS_HOSTS.has(m[0].toLowerCase())) problems.push(`${f}: ${m[0]}`);
  }
}
if (problems.length) {
  console.error(`Third-party requests found in the build (see the privacy notice before allowing any):\n${[...new Set(problems)].join("\n")}`);
  process.exit(1);
}
console.log("No third-party page-load requests in the build.");
