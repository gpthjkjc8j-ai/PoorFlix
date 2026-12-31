/* PoorFlix — service worker: shell offline + runtime cache do acervo. */

const VERSION = 'poorflix-v1.0.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/main.css',
  './styles/player.css',
  './assets/fonts/gloock-400.ttf',
  './assets/fonts/onest-400.ttf',
  './assets/fonts/onest-500.ttf',
  './assets/fonts/onest-600.ttf',
  './assets/fonts/onest-700.ttf',
  './assets/fonts/onest-800.ttf',
  './assets/icons/icon.svg',
  './assets/icons/icon-maskable.svg',
  './src/app.js',
  './src/api.js',
  './src/collections.js',
  './src/components.js',
  './src/data.js',
  './src/i18n.js',
  './src/player.js',
  './src/poster.js',
  './src/recommend.js',
  './src/store.js',
  './src/ui.js',
  './src/upscaler.js',
  './src/utils.js',
  './src/views/collection.js',
  './src/views/detail.js',
  './src/views/explore.js',
  './src/views/home.js',
  './src/views/mylist.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  // O streaming usa Range e precisa ir direto para a rede (e para o proxy).
  if (url.pathname.startsWith('/api/file')) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(VERSION);
        return (await cache.match(request)) || (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      })
    );
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      if (new URL(request.url).pathname === '/api/item') {
        cache.put(request, response.clone()).catch(() => {});
      }
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Você está offline. Conecte-se para consultar o acervo.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
      return response;
    })
    .catch(() => cached);
  return cached || network;
}
