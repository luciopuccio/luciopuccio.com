/*
  Algebra Path offline helper (service worker), scope /algebra/.
  - The app page is fetched fresh whenever there's a connection, so the
    installed app is always the latest version; the saved copy is used offline.
  - Icons, the site bar, the fonts and MathJax are saved on first use and served
    from the saved copy (refreshed in the background).
  Progress lives in the browser's storage, not here, so updating or bumping
  VERSION never touches it.
*/
const VERSION = 'algebra-path-v1';
const CORE = ['/algebra/', '/nav.js', '/favicon.svg', '/algebra/manifest.webmanifest',
  '/algebra/icons/icon-192.png', '/algebra/icons/icon-512.png', '/algebra/icons/apple-touch-icon.png'];
const MATHJAX = 'https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.js';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    try { await cache.add(new Request(MATHJAX, { mode: 'cors' })); } catch (e) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('algebra-path-') && key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const local = url.origin === self.location.origin;
  const ours = local && (url.pathname.startsWith('/algebra') || url.pathname === '/nav.js' || url.pathname === '/favicon.svg');
  const cdn = url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!ours && !cdn) return;

  // The app page: network first, saved copy when offline.
  if (ours && req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await fetch(req);
        if (res.ok) await cache.put('/algebra/', res.clone());
        return res;
      } catch (e) {
        return (await cache.match('/algebra/')) ||
          new Response('Offline and not saved yet. Open Algebra Path once with a connection.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // Everything else: saved copy straight away, refreshed in the background.
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    const refresh = fetch(req).then(async (res) => {
      if (res && (res.ok || res.type === 'opaque')) await cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { event.waitUntil(refresh); return cached; }
    return (await refresh) || new Response('', { status: 504 });
  })());
});
