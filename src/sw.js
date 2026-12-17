/**
 * Service worker for 3D Skate: makes the whole site work with no network.
 *
 * `npm run build` copies this file to dist/sw.js and fills in VERSION (a hash of every
 * built file) and PRECACHE (the list of those files). Everything is same-origin and
 * fetched at install time, so after the first visit the game runs fully offline.
 *
 * Strategy: cache first, network as a fallback, and the cached app shell for any
 * page navigation. A new build installs in the background and takes over when the
 * player accepts the "update ready" prompt (or once every tab is closed).
 */
const VERSION = 'dev';
const PRECACHE = [];

const PREFIX = '3d-skate-';
const CACHE = PREFIX + VERSION;
const SCOPE = new URL('./', self.location.href);
const SHELL = new URL('./index.html', SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // `reload` skips the HTTP cache so a new version never precaches stale files.
      await cache.addAll(PRECACHE.map((u) => new Request(new URL(u, SCOPE).href, { cache: 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg === 'skip-waiting') {
    self.skipWaiting();
  } else if (msg === 'status' && event.ports && event.ports[0]) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        const keys = await cache.keys();
        event.ports[0].postMessage({ version: VERSION, total: PRECACHE.length, cached: keys.length });
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  event.respondWith(respond(req, url));
});

async function respond(req, url) {
  const cache = await caches.open(CACHE);
  if (req.mode === 'navigate') {
    // Any page inside the scope is the single-page app shell.
    const shell = (await cache.match(SHELL)) || (await cache.match(new URL('./', SCOPE).href));
    if (shell) return shell;
  }
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const shell = req.mode === 'navigate' ? await cache.match(SHELL) : null;
    if (shell) return shell;
    return new Response('Offline and not cached: ' + url.pathname, { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}
