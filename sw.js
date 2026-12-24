// Bump this whenever cached assets change (previous: arcade-launcher-v24).
const CACHE_NAME = 'arcade-launcher-v25';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// Add cross-origin isolation headers to same-origin responses so threaded
// cores (DOSBox Pure, ScummVM) can use SharedArrayBuffer/wasm threads on static
// hosts (e.g. GitHub Pages) that cannot set COOP/COEP headers directly.
// `credentialless` keeps existing cross-origin artwork/ROM/CDN requests working
// without CORP headers.
function withCrossOriginIsolation(response) {
  if (!response || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Same-origin: network-first with cache fallback. Cross-origin: network-only.
  // Skip ROM files and explicit no-store requests so favorites are not duplicated in Cache Storage.
  // Skip the self-hosted EmulatorJS/ScummVM data tree: its large core and
  // engine-data files use EmulatorJS's own IndexedDB cache and the HTTP cache.
  if (
    url.origin !== self.location.origin
    || event.request.cache === 'no-store'
    || /\/roms(?:\/|$)/.test(url.pathname)
    || /\/scummvm-core(?:\/|$)/.test(url.pathname)
  ) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return withCrossOriginIsolation(response);
      })
      .catch(() => caches.match(event.request).then((cached) => (
        cached ? withCrossOriginIsolation(cached) : Response.error()
      )))
  );
});
