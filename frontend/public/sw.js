// Service Worker mínimo para habilitar instalación PWA (iOS / Android / Desktop)
// Sin caché de respuestas ni intercepción de /api/ para evitar datos o chunks obsoletos.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', () => {
  // Dejar pasar todas las peticiones directamente a la red.
});
