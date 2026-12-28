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

// --- RECORDATORIOS (notificaciones push) ---
self.addEventListener('push', (event) => {
  let data = { title: 'AntiPrincess 👑', body: 'Time to check in!', url: '/groupPrincess' };
  try { data = { ...data, ...event.data.json() }; } catch (e) { /* mensaje sin formato: usamos el texto por defecto */ }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url }
    })
  );
});

// Al tocar la notificación, abre (o enfoca) la app en la pantalla de grupos
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/groupPrincess';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { c.navigate(url); return c.focus(); }
      }
      return self.clients.openWindow(url);
    })
  );
});