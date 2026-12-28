// SERVICE WORKER de Anti-Princess
// Regla de oro: NUNCA tocar los pedidos a /api (login, tareas, desafíos siempre van directo al servidor).
const CACHE = 'antiprincess-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // borra cachés de versiones viejas y toma el control de las pestañas abiertas
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Solo GET, solo de nuestro propio sitio, y jamás la API
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Los archivos de /assets/ tienen un nombre con código que cambia en cada versión:
  // se pueden guardar y reutilizar sin riesgo (carga más rápida).
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
  }
  // Todo lo demás (páginas, íconos, manifest) va siempre a la red: así nunca ves una versión vieja de la app.
});
