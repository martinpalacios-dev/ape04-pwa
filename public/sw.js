/* Service worker de AutoGestión Ventas.
 * - Cachea SOLO el shell de la aplicación (HTML, CSS, JS, íconos y manifiesto).
 * - /api/* y /oauth/* van SIEMPRE a la red y nunca se guardan: no hay datos ficticios ni tokens en caché.
 * - Al publicar cambios, subir VERSION: la caché anterior se elimina al activarse la nueva.
 */
const VERSION = 'ape04-pwa-v1';
const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
  // No se llama a skipWaiting aquí: la app muestra "Nueva versión disponible" y el usuario decide.
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n !== VERSION).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (ev) => {
  if (ev.data?.tipo === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  const url = new URL(request.url);

  // Datos y autenticación: siempre red, sin caché (ni siquiera de respaldo).
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/oauth/')) return;
  if (request.method !== 'GET') return;

  // Navegación: primero red (versión más reciente); sin red, el shell guardado.
  if (request.mode === 'navigate') {
    ev.respondWith(fetch(request).catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }

  // Recursos estáticos del shell (archivos con hash de Vite, íconos, manifiesto): caché primero.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    ev.respondWith((async () => {
      const guardado = await caches.match(request);
      if (guardado) return guardado;
      const r = await fetch(request);
      if (r.ok && r.type === 'basic') {
        const copia = r.clone();
        caches.open(VERSION).then((c) => c.put(request, copia));
      }
      return r;
    })());
  }
});
