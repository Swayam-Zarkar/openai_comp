const CACHE_NAME = 'krikbuzz-shell-v1';
const APP_SHELL_URLS = ['/', '/index.html', '/manifest.json', '/icon.svg'];

function isNeverCachedPath(pathname) {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/ws' ||
    pathname.startsWith('/ws/') ||
    pathname === '/sw.js'
  );
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname === '/manifest.json' ||
    pathname === '/icon.svg' ||
    /\.(?:js|css|mjs|svg|png|jpg|jpeg|webp|ico|woff2?|json)$/i.test(pathname)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST, PUT, DELETE, etc.)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Only handle same-origin http(s) requests
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints, WebSocket paths, or the service worker script itself
  if (isNeverCachedPath(url.pathname)) return;

  // Navigation / HTML requests: network-first, falling back to cached index.html when offline
  const isHtmlRequest =
    request.mode === 'navigate' ||
    (request.headers.get('accept') || '').includes('text/html');

  if (isHtmlRequest) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          if (cached) return cached;
          return new Response('Offline — please reconnect to load Krikbuzz Live.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
    return;
  }

  // Static app-shell assets: cache-with-background-update (Vite hashed bundles stay fresh across deploys)
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          // Serve cached asset immediately for fast offline reopening, refresh in background
          event.waitUntil(networkFetch);
          return cached;
        }
        const fresh = await networkFetch;
        return (
          fresh ||
          new Response('', {
            status: 504,
            statusText: 'Offline',
          })
        );
      })
    );
  }
});
