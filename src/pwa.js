// Registro del service worker, aviso de nueva versión e instalación propia.

let solicitudInstalacion = null;
let registro = null;
let actualizacionPedida = false; // solo se recarga si el usuario pulsó "Actualizar"
const oyentes = { actualizacion: new Set(), instalable: new Set() };
const emitir = (tipo) => oyentes[tipo].forEach((f) => f());

export const pwa = {
  al(tipo, fn) { oyentes[tipo].add(fn); return () => oyentes[tipo].delete(fn); },
  puedeInstalar: () => solicitudInstalacion !== null,
  instalada: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  async instalar() {
    if (!solicitudInstalacion) return;
    solicitudInstalacion.prompt();
    await solicitudInstalacion.userChoice;
    solicitudInstalacion = null;
    emitir('instalable');
  },
  /** Activa la versión nueva en espera y recarga una sola vez. */
  actualizar() {
    actualizacionPedida = true;
    registro?.waiting?.postMessage({ tipo: 'SKIP_WAITING' });
  }
};

export function iniciarPwa() {
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault(); // se muestra el botón propio en lugar del aviso del navegador
    solicitudInstalacion = ev;
    emitir('instalable');
  });
  window.addEventListener('appinstalled', () => { solicitudInstalacion = null; emitir('instalable'); });

  if (!('serviceWorker' in navigator)) return;

  if (import.meta.env.DEV) {
    // En desarrollo no se usa service worker (Vite sirve módulos que cambian a cada rato).
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    return;
  }

  // En la primera visita el service worker toma el control (clients.claim) y también dispara
  // controllerchange: ahí NO se recarga, para no borrar lo que el usuario esté escribiendo.
  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!actualizacionPedida || recargando) return;
    recargando = true;
    location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      registro = await navigator.serviceWorker.register('/sw.js');
      if (registro.waiting && navigator.serviceWorker.controller) emitir('actualizacion');
      registro.addEventListener('updatefound', () => {
        const nuevo = registro.installing;
        nuevo?.addEventListener('statechange', () => {
          if (nuevo.state === 'installed' && navigator.serviceWorker.controller) emitir('actualizacion');
        });
      });
    } catch {
      // Sin service worker la app sigue funcionando en línea; solo no es instalable.
    }
  });
}
