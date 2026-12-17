const CACHE_SHELL = 'scie-clp-shell-v2';
const CACHE_RUNTIME = 'scie-clp-runtime-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/aistudio/logo_clp_180.png',
  './assets/aistudio/logo_clp_192.png',
  './assets/aistudio/logo_clp_512.png',
  './assets/aistudio/logo_clp_5ca60699.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_SHELL && k !== CACHE_RUNTIME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let requestUrl;
  try {
    requestUrl = new URL(event.request.url);
  } catch (e) {
    return;
  }

  // Nunca interceptar llamadas API (Supabase, geolocalización, etc.)
  if (requestUrl.hostname.includes('supabase.co') || requestUrl.pathname.startsWith('/rest/')) {
    return;
  }

  // Navegación principal: Network-First con respaldo offline inmediato de caché
  if (event.request.mode === 'navigate' && requestUrl.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_SHELL).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          const fallback = await caches.match('./index.html');
          return fallback || new Response('Sin conexión y sin caché previa.', { status: 503 });
        })
    );
    return;
  }

  // Recursos estáticos del mismo origen (chunks JS, CSS, fuentes, imágenes): Stale-While-Revalidate
  if (requestUrl.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request)
          .then((resp) => {
            if (resp && resp.ok) {
              const copy = resp.clone();
              caches.open(CACHE_RUNTIME).then((c) => c.put(event.request, copy)).catch(() => {});
            }
            return resp;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        return networkPromise.then((resp) => resp || new Response('', { status: 503, statusText: 'Sin conexión' }));
      })
    );
    return;
  }

  // Fuentes y estilos CDN cacheados para operación offline elegante
  if (
    requestUrl.hostname === 'fonts.googleapis.com' ||
    requestUrl.hostname === 'fonts.gstatic.com' ||
    requestUrl.hostname === 'cdnjs.cloudflare.com' ||
    requestUrl.hostname === 'cdn.tailwindcss.com'
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request)
          .then((resp) => {
            if (resp && (resp.ok || resp.type === 'opaque')) {
              const copy = resp.clone();
              caches.open(CACHE_RUNTIME).then((c) => c.put(event.request, copy)).catch(() => {});
            }
            return resp;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        return networkPromise.then((resp) => resp || new Response('', { status: 503 }));
      })
    );
  }
});
