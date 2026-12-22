// Cache-first service worker for Limitless card images (hotlinked from the CDN),
// so repeat loads are served from Cache Storage instead of the network.
const CACHE = 'ptcg-card-images-v1'; // the same name as in src/cards/images.ts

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

  const response = await fetch(request);
  // The CDN allows no cross-origin reads, so its answers are opaque: an error can't be told from an image here. The page
  // removes the ones that turn out not to be images (forgetCardImage in src/cards/images.ts).
  if (response.ok || response.type === 'opaque') {
    try {
      await cache.put(request, response.clone());
    } catch {
      // Storage is full: the image is still shown, just not kept.
    }
  }
  return response;
}
