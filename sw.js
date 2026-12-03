/* N-Sim service worker: caches the whole game so it works offline once loaded. */
const CACHE = 'nsim-v3';
const CDN_CACHE = 'nsim-cdn-v1';
// AI libraries loaded from CDNs: cached so AI narration libraries also load offline after first use.
const CDN_HOSTS = ['esm.sh', 'esm.run', 'cdn.jsdelivr.net'];
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'assets/icon.svg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png', 'css/style.css',
  'js/util.js', 'js/data.js', 'js/text.js', 'js/world.js', 'js/events.js', 'js/parser.js', 'js/engine.js', 'js/online.js', 'js/ui.js', 'js/main.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Only remove our own old caches — the in-browser AI model keeps its (large) downloads in caches of its own.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('nsim-') && k !== CACHE && k !== CDN_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (CDN_HOSTS.includes(url.hostname)) {
    // Stale-while-revalidate for library code (never for API calls or model weights).
    e.respondWith(caches.open(CDN_CACHE).then((c) => c.match(e.request).then((hit) => {
      const net = fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; });
      return hit ? (net.catch(() => hit), hit) : net;
    })));
    return;
  }
  // Only handle our own files; API calls go straight to the network.
  if (url.origin !== self.location.origin) return;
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
