/* N-Sim service worker: caches the whole game so it works offline once loaded. */
const CACHE = 'nsim-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'assets/icon.svg', 'css/style.css',
  'js/util.js', 'js/data.js', 'js/text.js', 'js/world.js', 'js/events.js', 'js/parser.js', 'js/engine.js', 'js/online.js', 'js/ui.js', 'js/main.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Only handle our own files; API calls and the SDK CDN go straight to the network.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Network first (so updates show up), cache as fallback for offline play.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
