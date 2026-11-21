import { h, vaciar } from '../ui/dom.js';
import { aviso, boton, botonCargando, estadoVacio, estadoError, esqueletos, insigniaVenta } from '../ui/componentes.js';
import { ventas } from '../api/servicios.js';
import { dinero, fechaLocal, notificacion, hora, ESTADOS_VENTA } from '../lib/formato.js';
import { sesion } from '../state/sesion.js';

const TAM = 20;
const FILTROS = [[null, 'Todas'], ['COMPLETADA', 'Completadas'], ['PENDIENTE', 'Pendientes'], ['EN_REVISION', 'En revisión'], ['FALLIDA', 'Fallidas']];

const e = { estado: null, items: [], total: null, cargando: false, error: null, actualizado: null, detalle: null, errorDetalle: null };
let raiz, control;

export function vistaMisVentas() {
  raiz = h('section', { class: 'vista vista-ventas', 'aria-labelledby': 'titulo-ventas' });
  pintar();
  cargar(true);
  return raiz;
}

async function cargar(reiniciar) {
  control?.abort();
  control = new AbortController();
  const signal = control.signal;
  if (reiniciar) { e.items = []; e.total = null; }
  e.cargando = true; e.error = null; pintar();
  const r = await ventas.listar({ estado: e.estado, limit: TAM, offset: e.items.length }, signal);
  if (signal.aborted) return; // llegó una consulta más reciente
  e.cargando = false;
  if (r.ok) {
    e.items.push(...(r.datos.items || []));
    e.total = r.datos.total;
    e.actualizado = new Date();
  } else e.error = r.error;
  pintar();
}

async function abrirDetalle(id, btn) {
  e.errorDetalle = null;
  if (btn) botonCargando(btn, true, 'Consultando…');
  const r = await ventas.obtener(id);
  if (r.ok) {
    e.detalle = { venta: r.datos, leido: new Date(), status: r.status };
    const i = e.items.findIndex((x) => x.id === r.datos.id);
    if (i >= 0) e.items[i] = r.datos; // refleja el estado actual también en la lista
  } else {
    e.errorDetalle = r.error;
  }
  pintar();
  requestAnimationFrame(() => raiz?.querySelector('.detalle-venta h2')?.focus());
}

function pintar() {
  if (!raiz) return;
  const operador = sesion.tieneRol('OPERADOR') && !sesion.tieneRol('ADMIN');
  const filtros = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' },
    FILTROS.map(([valor, texto]) => h('button', {
      type: 'button', class: `chip${e.estado === valor ? ' activo' : ''}`, 'aria-pressed': String(e.estado === valor),
      on: { click: () => { e.estado = valor; cargar(true); } }
    }, valor ? h('span', { 'aria-hidden': 'true', text: ESTADOS_VENTA[valor].icono + ' ' }) : null, texto)));

  const buscarId = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'N.º de venta', 'aria-label': 'Número de venta', maxlength: 9, autocomplete: 'off' });
  buscarId.addEventListener('input', () => { buscarId.value = buscarId.value.replace(/\D/g, ''); });
  const consultar = boton('Consultar', { variante: 'secundario', onClick: (ev) => { if (buscarId.value) abrirDetalle(Number(buscarId.value), ev.currentTarget); else buscarId.focus(); } });
  buscarId.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && buscarId.value) abrirDetalle(Number(buscarId.value), consultar); });

  let lista;
  if (e.cargando && e.items.length === 0) lista = esqueletos(5, 'esqueleto-fila');
  else if (e.error && e.items.length === 0) lista = estadoError(e.error, () => cargar(true));
  else if (e.items.length === 0) lista = estadoVacio({
    ico: 'lista',
    titulo: e.estado ? `No hay ventas ${FILTROS.find(([v]) => v === e.estado)[1].toLowerCase()}` : 'Aún no hay ventas',
    texto: e.estado ? 'Pruebe con otro estado.' : 'Las ventas que registre aparecerán aquí.',
    accion: boton('Registrar una venta', { onClick: () => { location.hash = '#/vender'; } })
  });
  else lista = h('ul', { class: 'lista-ventas' }, e.items.map((v) => h('li', {},
    h('button', { type: 'button', class: `fila-venta${e.detalle?.venta?.id === v.id ? ' elegida' : ''}`, on: { click: (ev) => abrirDetalle(v.id, null) } },
      h('span', { class: 'fv-id', text: `#${v.id}` }),
      h('span', { class: 'fv-datos' },
        h('span', { class: 'fv-linea', text: `Vehículo #${v.vehiculoId} · Comprador #${v.compradorId}` }),
        h('span', { class: 'fv-fecha', text: fechaLocal(v.fechaUTC) })),
      h('span', { class: 'fv-derecha' }, insigniaVenta(v.estado), h('span', { class: 'fv-precio', text: dinero(v.precioAcordado, v.moneda) }))))));

  const mas = e.total !== null && e.items.length < e.total
    ? boton(`Cargar más (${e.items.length} de ${e.total})`, { variante: 'secundario', bloque: true, cargando: e.cargando, onClick: () => cargar(false) }) : null;

  vaciar(raiz,
    h('header', { class: 'vista-cabecera' },
      h('h1', { id: 'titulo-ventas', text: 'Mis ventas' }),
      h('p', { class: 'texto-secundario', text: operador ? 'Con el rol OPERADOR, el servidor muestra solo las ventas que usted registró.' : `Rol ${sesion.rol}: el servidor muestra todas las ventas.` })),
    h('div', { class: 'ventas-rejilla' },
      h('div', { class: 'ventas-lista' },
        h('div', { class: 'barra' }, filtros),
        h('div', { class: 'barra barra-secundaria' },
          h('p', { class: 'contador', 'aria-live': 'polite', text: e.total !== null ? `${e.items.length} de ${e.total} · actualizado ${hora(e.actualizado)}` : '' }),
          boton('Actualizar', { variante: 'secundario', ico: 'recargar', onClick: () => cargar(true), cargando: e.cargando && e.items.length > 0 })),
        e.error && e.items.length > 0 ? aviso({ tipo: 'error', titulo: e.error.titulo, texto: e.error.mensaje, error: e.error }) : null,
        lista, mas),
      h('aside', { class: 'ventas-detalle' },
        h('div', { class: 'barra' }, h('div', { class: 'buscador' }, buscarId), consultar),
        pintarDetalle())));
}

function pintarDetalle() {
  if (e.errorDetalle) return aviso({ tipo: 'error', titulo: e.errorDetalle.titulo, texto: e.errorDetalle.mensaje, error: e.errorDetalle });
  if (!e.detalle) return estadoVacio({ ico: 'documento', titulo: 'Detalle de venta', texto: 'Elija una venta de la lista o escriba su número para consultar su estado actual en el servidor.' });
  const v = e.detalle.venta;
  return h('div', { class: 'detalle-venta' },
    h('h2', { tabindex: '-1', text: `Venta #${v.id}` }),
    h('div', {}, insigniaVenta(v.estado)),
    h('p', { class: 'texto-secundario', text: ESTADOS_VENTA[v.estado]?.ayuda ?? '' }),
    h('dl', { class: 'ficha-venta' },
      fila('Precio acordado', dinero(v.precioAcordado, v.moneda)),
      fila('Vehículo', `#${v.vehiculoId}`),
      fila('Comprador', `#${v.compradorId}`),
      fila('Notificación', notificacion(v.estado, v.notificacion)),
      fila('Fecha local', fechaLocal(v.fechaUTC)),
      fila('Fecha UTC', v.fechaUTC ?? '—'),
      fila('Operación', v.operacionId ?? '—')),
    h('p', { class: 'resultado-tecnico', text: `GET /api/ventas/${v.id} → HTTP ${e.detalle.status} · leído a las ${hora(e.detalle.leido)}` }),
    boton('Actualizar estado', { variante: 'secundario', ico: 'recargar', onClick: (ev) => abrirDetalle(v.id, ev.currentTarget) }));
}

function fila(et, valor) { return h('div', {}, h('dt', { text: et }), h('dd', { text: valor })); }
