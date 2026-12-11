// Lightweight auto-updating Service Worker for PWA installability.
// Intentionally avoids caching HTML, JS bundles, or Firebase API calls so live POS & menu updates
// propagate immediately without stale caches.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch {
        // Ignore cache cleanup failures
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Pass-through directly to network so updates and Firestore data are never stale.
  event.respondWith(fetch(req));
});
