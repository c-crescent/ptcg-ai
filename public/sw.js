// Cache-first service worker for Limitless card images (hotlinked from the CDN),
// so repeat loads are served from Cache Storage instead of the network.
const CACHE = 'ptcg-card-images-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const isCardImage =
    event.request.method === 'GET' &&
    url.hostname.includes('digitaloceanspaces.com') &&
    url.pathname.startsWith('/tpci/');
  if (!isCardImage) return;

  event.respondWith(cacheFirst(event.request));
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    return cached || Response.error();
  }
}
