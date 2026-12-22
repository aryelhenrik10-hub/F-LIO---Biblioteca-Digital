/* FÓLIO — Service Worker robusto para GitHub Pages (raiz ou subpasta). */
const CACHE_PREFIX = 'folio-biblioteca-';
const CACHE_VERSION = 'v4';
const APP_CACHE = CACHE_PREFIX + CACHE_VERSION;
const RUNTIME_CACHE = CACHE_PREFIX + 'runtime-' + CACHE_VERSION;

function appUrl(path) {
  return new URL(path, self.registration.scope).toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    // Pré-cache sem cache.addAll: um recurso ausente não pode cancelar a instalação inteira.
    const shellFiles = ['index.html', 'manifest.json', 'icon.svg'];
    await Promise.all(shellFiles.map(async (file) => {
      const url = appUrl(file);
      try {
        const response = await fetch(url, { cache: 'reload' });
        if (response && response.ok) await cache.put(url, response.clone());
        else console.warn('FÓLIO: recurso não entrou no pré-cache:', file, response && response.status);
      } catch (error) {
        console.warn('FÓLIO: pré-cache ignorado para', file, error);
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== APP_CACHE && key !== RUNTIME_CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  const cacheableCdn = [
    'cdn.tailwindcss.com',
    'cdnjs.cloudflare.com',
    'cdn.jsdelivr.net',
    'fonts.googleapis.com',
    'fonts.gstatic.com'
  ].includes(url.hostname);

  if (sameOrigin) {
    if (request.mode === 'navigate') {
      event.respondWith((async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const cache = await caches.open(APP_CACHE);
            await cache.put(appUrl('index.html'), fresh.clone());
          }
          return fresh;
        } catch (_) {
          return (await caches.match(request)) ||
            (await caches.match(appUrl('index.html'))) ||
            Response.error();
        }
      })());
      return;
    }

    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(APP_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
    return;
  }

  // Guarda bibliotecas externas após o primeiro acesso online.
  if (cacheableCdn) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const cached = await cache.match(request);
      const networkPromise = fetch(request).then(async (response) => {
        if (response && (response.ok || response.type === 'opaque')) {
          await cache.put(request, response.clone());
        }
        return response;
      }).catch(() => null);
      return cached || (await networkPromise) || Response.error();
    })());
  }
});
