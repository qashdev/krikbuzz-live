// Lets the app open with no network. The last scorecard itself is kept in
// localStorage by the app. API calls are never cached here.
const CACHE = 'krikbuzz-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/icon.svg', '/manifest.webmanifest'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;

  const fromNetwork = async (key) => {
    const response = await fetch(request);
    if (response.ok) (await caches.open(CACHE)).put(key, response.clone());
    return response;
  };
  // Built files have a hash in the name, so a cached copy is always right.
  if (url.pathname.startsWith('/assets/'))
    event.respondWith(caches.match(request).then((hit) => hit ?? fromNetwork(request)));
  else if (request.mode === 'navigate')
    event.respondWith(fromNetwork('/').catch(() => caches.match('/')));
});
