/* Service worker for offline use. Built by the "pwa" plugin in vite.config.ts,
 * which fills in the constants below; don't edit dist/sw.js by hand.
 *
 * - The app shell, every puzzle, primer, lab and playground (all in the JS
 *   bundle), fonts and icons are precached on install.
 * - Python is cached the first time it's used: the self-hosted Pyodide core
 *   under pyodide/, and packages such as numpy from the Pyodide CDN (the same
 *   requests the playground already makes, kept so they work offline).
 * - A new version waits until the page asks it to take over (the update
 *   prompt), so a learner is never switched mid-puzzle.
 */
const VERSION = __VERSION__;
const PRECACHE = __PRECACHE__;
const PYODIDE_VERSION = __PYODIDE_VERSION__;

const SHELL = `ab-shell-${VERSION}`;
const PYTHON = `ab-python-${PYODIDE_VERSION}`;
const RUNTIME = "ab-runtime";
const CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const scope = new URL(self.registration.scope);
const at = (path) => new URL(path, scope).href;
const PRECACHED = new Set(PRECACHE.map(at));
const INDEX = at("index.html");

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await Promise.all(
        PRECACHE.map(async (path) => {
          const url = at(path);
          // Vite puts a content hash in every assets/ name, so a copy from an older version is still exact.
          if (path.startsWith("assets/")) {
            const old = await caches.match(url);
            if (old) return cache.put(url, old);
          }
          const res = await fetch(new Request(url, { cache: "reload" }));
          if (!res.ok) throw new Error(`Precache failed: ${url} (${res.status})`);
          await cache.put(url, res);
        }),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, PYTHON, RUNTIME]);
      for (const key of await caches.keys()) if (key.startsWith("ab-") && !keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

/** Cache-first: answer from `cacheName`, or fetch, store a good response and return it. */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.href.startsWith(CDN)) {
    event.respondWith(cacheFirst(request, PYTHON));
    return;
  }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  // Every page is the one-page app: serve the cached shell, falling back to the network.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => (await caches.match(INDEX, { cacheName: SHELL })) ?? fetch(request).catch(async () => (await caches.match(INDEX)) ?? Response.error()))(),
    );
    return;
  }
  const clean = url.origin + url.pathname;
  if (PRECACHED.has(clean)) {
    event.respondWith((async () => (await caches.match(clean, { cacheName: SHELL })) ?? cacheFirst(request, RUNTIME))());
    return;
  }
  if (url.pathname.startsWith(`${scope.pathname}pyodide/`)) {
    event.respondWith(cacheFirst(request, PYTHON));
    return;
  }
  // Other same-origin files (fallback font formats and the like) have hashed names: cache them as they're used.
  if (url.pathname.startsWith(`${scope.pathname}assets/`)) event.respondWith(cacheFirst(request, RUNTIME));
});
