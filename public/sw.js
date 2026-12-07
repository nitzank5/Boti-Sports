// Service worker: makes the site installable and fast to open.
// - Page (navigation): network first, last copy when offline.
// - Built code (/assets/*, content-hashed) and fonts: from cache, fetched once.
// - API data is never cached here (scores must be live; the app keeps its own copy).
const SHELL = 'shell-v2';
const STATIC = 'static-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/', copy));
          if (res.ok) pruneStatic(); // drop code from older versions now and then
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  if (url.origin === location.origin && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/'))) {
    e.respondWith(
      caches.open(STATIC).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res.ok) c.put(req, res.clone());
          return res;
        })),
      ),
    );
  }
});

// Keep the static cache small: at most 30 files (a version is ~2 files).
async function pruneStatic() {
  const c = await caches.open(STATIC);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - 30))) await c.delete(k);
}
