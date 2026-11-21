import { h, icono } from '../ui/dom.js';
import { aviso, boton, insigniaVenta } from '../ui/componentes.js';
import { sesion } from '../state/sesion.js';
import { app } from '../state/app.js';
import { duracion, ESTADOS_VENTA } from '../lib/formato.js';
import { pwa } from '../pwa.js';

export function vistaPerfil({ alCerrarSesion, ventaEnCurso }) {
  const raiz = h('section', { class: 'vista vista-perfil', 'aria-labelledby': 'titulo-perfil' });
  const restante = h('span', { class: 'perfil-restante' });
  const confirmacion = h('div');

  const tic = () => { restante.textContent = duracion(sesion.restanteMs); };
  tic();
  const t = setInterval(() => { if (!raiz.isConnected) clearInterval(t); else tic(); }, 1000);

  const vence = sesion.expiraEn ? new Date(sesion.expiraEn) : null;
  const p2 = (n) => String(n).padStart(2, '0');

  // Dentro de la app instalada (ventana propia) no se ofrece instalar de nuevo.
  const instalar = pwa.instalada()
    ? h('p', { class: 'texto-secundario', text: '✓ Está usando la aplicación instalada en este dispositivo.' })
    : pwa.puedeInstalar()
      ? boton('Instalar la aplicación', { variante: 'secundario', ico: 'descargar', bloque: true, onClick: () => pwa.instalar() })
      : h('p', { class: 'texto-secundario', text: 'Para instalarla, ábrala desde http://localhost:5174 con la versión compilada (npm run build y npm run preview).' });

  const salir = boton('Cerrar sesión', { variante: 'peligro', ico: 'salir', bloque: true, onClick: () => {
    if (!ventaEnCurso()) return alCerrarSesion();
    confirmacion.replaceChildren(aviso({
      tipo: 'advertencia', titulo: '¿Cerrar sesión?', texto: 'Tiene una venta a medio preparar. Si cierra la sesión se perderá lo elegido.',
      acciones: [boton('Sí, cerrar sesión', { variante: 'peligro', onClick: alCerrarSesion }), boton('Cancelar', { variante: 'secundario', onClick: () => confirmacion.replaceChildren() })]
    }));
    confirmacion.querySelector('.btn-secundario')?.focus();
  } });

  raiz.append(
    h('header', { class: 'vista-cabecera' }, h('h1', { id: 'titulo-perfil', text: 'Perfil' })),
    h('div', { class: 'perfil-rejilla' },
      h('div', { class: 'tarjeta perfil-tarjeta' },
        h('div', { class: 'avatar avatar-grande', 'aria-hidden': 'true', text: (sesion.usuario || '?').charAt(0).toUpperCase() }),
        h('p', { class: 'perfil-usuario', text: sesion.usuario }),
        h('span', { class: `insignia ${sesion.puedeVender ? 'insignia-exito' : 'insignia-advertencia'}` }, sesion.puedeVender ? '✓ ' : '⚠ ', `Rol ${sesion.rol}`),
        h('dl', { class: 'ficha-venta' },
          h('div', {}, h('dt', { text: 'Puede vender' }), h('dd', { text: sesion.puedeVender ? 'Sí' : 'No (solo OPERADOR)' })),
          h('div', {}, h('dt', { text: 'Sesión vence' }), h('dd', { text: vence ? `${p2(vence.getHours())}:${p2(vence.getMinutes())}` : '—' })),
          h('div', {}, h('dt', { text: 'Tiempo restante' }), h('dd', {}, restante)),
          h('div', {}, h('dt', { text: 'Servidor' }), h('dd', { text: `${location.origin} → NGINX` })),
          app.evidencia ? h('div', {}, h('dt', { text: 'Modo' }), h('dd', { text: 'Evidencia (?evidencia=1)' })) : null),
        h('p', { class: 'texto-secundario', text: 'La sesión se guarda solo en memoria: al recargar la página o cerrar la app hay que iniciar sesión de nuevo. No hay renovación automática.' }),
        confirmacion, salir),
      h('div', { class: 'tarjeta' },
        h('h2', { text: 'Ayuda' }),
        h('h3', { text: 'Estados de una venta' }),
        h('ul', { class: 'lista-ayuda' }, Object.keys(ESTADOS_VENTA).map((k) => h('li', {}, insigniaVenta(k), h('span', { text: ESTADOS_VENTA[k].ayuda })))),
        h('h3', { text: 'Si algo falla al vender' }),
        h('p', { text: 'Si la conexión se corta o el servidor no responde, la app no sabe si la venta se registró. Pulse «Reintentar»: se envía la misma operación con la misma clave y el servidor devuelve la venta existente sin duplicarla.' }),
        h('h3', { text: 'Aplicación instalable' }),
        instalar)));
  return raiz;
}
