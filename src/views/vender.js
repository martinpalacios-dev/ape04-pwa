import { h, icono, vaciar } from '../ui/dom.js';
import { aviso, boton, botonCargando, estadoVacio, estadoError, esqueletos, insigniaVenta, anunciar } from '../ui/componentes.js';
import { vehiculos, compradores, ventas, idDeVenta } from '../api/servicios.js';
import { crearGestorClaves } from '../lib/idempotencia.js';
import { dinero, fechaLocal, notificacion, normalizarBusqueda } from '../lib/formato.js';
import { sesion } from '../state/sesion.js';
import { app } from '../state/app.js';

const TAM_PAGINA_COMPRADORES = 50;
const SONDEO_MS = 3000;
const SONDEO_MAX = 10;

// El estado vive fuera de la vista: al cambiar de pestaña o volver a iniciar sesión no se pierde lo elegido.
const e = {
  paso: 1,
  vehiculos: null, errorVeh: null, cargandoVeh: false, busquedaVeh: '',
  compradores: [], totalComp: null, errorComp: null, cargandoComp: false, busquedaComp: '',
  vehiculo: null, comprador: null,
  enviando: false,
  resultado: null,
  sondeo: null
};
const claves = crearGestorClaves();
let raiz = null;

export const ventaEnCurso = () => e.vehiculo !== null || e.comprador !== null;

export function vistaVender() {
  raiz = h('section', { class: 'vista vista-vender', 'aria-labelledby': 'titulo-vender' });
  pintar();
  if (e.vehiculos === null && !e.cargandoVeh) cargarVehiculos();
  return raiz;
}

/* -------------------- Datos -------------------- */

async function cargarVehiculos() {
  e.cargandoVeh = true; e.errorVeh = null; pintar();
  const r = await vehiculos.listar();
  e.cargandoVeh = false;
  if (r.ok) {
    // Solo se venden vehículos DISPONIBLES (el servidor vuelve a validarlo al vender).
    e.vehiculos = (r.datos || []).filter((v) => v.estado === 'DISPONIBLE');
    if (e.vehiculo && !e.vehiculos.some((v) => v.idVehiculo === e.vehiculo.idVehiculo) && !e.resultado) {
      e.vehiculo = null;
      e.paso = 1;
      anunciar('El vehículo elegido ya no está disponible.');
    }
  } else if (r.error.tipo !== 'Cancelado') {
    e.errorVeh = r.error;
  }
  pintar();
}

async function cargarCompradores(reiniciar = false) {
  if (reiniciar) { e.compradores = []; e.totalComp = null; }
  e.cargandoComp = true; e.errorComp = null; pintar();
  const r = await compradores.listar(TAM_PAGINA_COMPRADORES, e.compradores.length);
  e.cargandoComp = false;
  if (r.ok) {
    const ids = new Set(e.compradores.map((c) => c.id));
    e.compradores.push(...(r.datos.items || []).filter((c) => !ids.has(c.id)));
    e.totalComp = r.datos.total;
  } else if (r.error.tipo !== 'Cancelado') {
    e.errorComp = r.error;
  }
  pintar();
}

/* -------------------- Navegación del asistente -------------------- */

function irAPaso(n) {
  if (e.enviando) return;
  if (n >= 2 && !e.vehiculo) n = 1;
  if (n >= 3 && !e.comprador) n = 2;
  e.paso = n;
  if (n === 2 && e.totalComp === null && !e.cargandoComp) cargarCompradores(true);
  pintar();
  // Manejo del foco: el título del paso recibe el foco para lectores de pantalla y teclado.
  requestAnimationFrame(() => raiz?.querySelector('.paso-titulo')?.focus());
  anunciar(`Paso ${n} de 3`);
}

function elegirVehiculo(v) {
  e.vehiculo = v;
  e.resultado = null;
  pintar();
}

function elegirComprador(c) {
  e.comprador = c;
  e.resultado = null;
  pintar();
}

function nuevaVenta() {
  detenerSondeo();
  claves.cerrar();
  Object.assign(e, { paso: 1, vehiculo: null, comprador: null, resultado: null, busquedaVeh: '', busquedaComp: '' });
  cargarVehiculos();
  requestAnimationFrame(() => raiz?.querySelector('.paso-titulo')?.focus());
}

/* -------------------- Venta e idempotencia -------------------- */

async function confirmar({ usarClaveAnterior = false } = {}) {
  if (e.enviando || !e.vehiculo || !e.comprador) return; // sin doble envío
  const vehiculoId = e.vehiculo.idVehiculo;
  const compradorId = e.comprador.id;
  // Misma clave en cada reintento del mismo par; la de la operación anterior solo en la prueba P11.
  const clave = usarClaveAnterior ? claves.anterior().clave : claves.obtener(vehiculoId, compradorId);

  detenerSondeo();
  e.enviando = true;
  e.resultado = null;
  pintar();
  const r = await ventas.registrar(vehiculoId, compradorId, clave);
  e.enviando = false;
  interpretar(r, { clave, usarClaveAnterior });
  pintar();
  requestAnimationFrame(() => raiz?.querySelector('.resultado h2')?.focus());
}

function interpretar(r, { clave, usarClaveAnterior }) {
  const base = { status: r.status, clave, ms: r.ms };

  if (r.ok && (r.status === 201 || r.status === 200)) {
    claves.cerrar();
    e.resultado = { clase: 'exito', repetida: r.status === 200, venta: r.datos, ...base };
    anunciar(r.status === 200 ? 'Esta venta ya estaba registrada.' : `Venta ${r.datos?.id} registrada.`);
    cargarVehiculos(); // el vehículo vendido desaparece del catálogo disponible
    return;
  }
  if (r.ok && r.status === 202) {
    const id = idDeVenta(r);
    e.resultado = { clase: 'pendiente', venta: r.datos, id, intento: 0, ...base };
    anunciar('Venta aceptada, pendiente de confirmación.');
    if (id != null) iniciarSondeo(id);
    return;
  }

  const err = r.error;
  const codigo = err.codigo;

  if (codigo === 'CLAVE_REUTILIZADA') {
    e.resultado = { clase: 'clave', error: err, usarClaveAnterior, ...base };
    return;
  }
  if (codigo === 'COMPRADOR_NO_EXISTE') {
    claves.cerrar();
    e.resultado = { clase: 'rechazo', motivo: 'comprador', error: err, ...base };
    cargarCompradores(true);
    return;
  }
  if (['VENTA_RECHAZADA', 'VEHICULO_NO_DISPONIBLE', 'VEHICULO_NO_ENCONTRADO'].includes(codigo) ||
      (!codigo && (r.status === 404 || r.status === 409))) {
    claves.cerrar();
    e.resultado = { clase: 'rechazo', motivo: 'vehiculo', error: err, ...base };
    cargarVehiculos();
    return;
  }
  if (err.tipo === 'NoAutenticado') {
    // Se conserva la clave: tras iniciar sesión, "Reintentar" usa la misma y no duplica.
    e.resultado = { clase: 'sesion', error: err, ...base };
    return;
  }
  if (err.tipo === 'SinPermiso' || err.tipo === 'Validacion') {
    claves.cerrar();
    e.resultado = { clase: 'error', error: err, ...base };
    return;
  }
  // 5xx, sin conexión, tiempo agotado o desconocido: resultado INCIERTO, la clave NO cambia.
  e.resultado = { clase: 'incierto', error: err, id: idDeVenta(r), ...base };
}

function iniciarSondeo(id) {
  detenerSondeo();
  const ficha = { id, activo: true };
  e.sondeo = ficha;
  const paso = async () => {
    if (!ficha.activo || e.resultado?.clase !== 'pendiente') return;
    e.resultado.intento += 1;
    pintar();
    const r = await ventas.obtener(id);
    if (!ficha.activo || e.resultado?.clase !== 'pendiente') return;
    if (r.ok) {
      e.resultado.venta = r.datos;
      if (r.datos.estado === 'COMPLETADA' || r.datos.estado === 'FALLIDA') {
        claves.cerrar();
        e.resultado = { ...e.resultado, clase: r.datos.estado === 'COMPLETADA' ? 'exito' : 'fallida', confirmadaPorSondeo: true, status: r.status };
        detenerSondeo();
        anunciar(`La venta ${id} quedó ${r.datos.estado}.`);
        cargarVehiculos();
        pintar();
        return;
      }
    }
    if (e.resultado.intento >= SONDEO_MAX) {
      e.resultado.agotado = true;
      detenerSondeo();
      pintar();
      return;
    }
    pintar();
    ficha.t = setTimeout(paso, SONDEO_MS);
  };
  ficha.t = setTimeout(paso, SONDEO_MS);
}

function detenerSondeo() {
  if (e.sondeo) {
    e.sondeo.activo = false;
    clearTimeout(e.sondeo.t);
    e.sondeo = null;
  }
}

/**
 * Modo evidencia (P10): reenvía la venta ya registrada con la MISMA Idempotency-Key y el MISMO cuerpo.
 * El servidor debe responder 200 con la venta existente, sin crear otra.
 */
async function reenviarMismaOperacion(venta, clave) {
  if (e.enviando || !venta || !clave) return;
  e.enviando = true;
  pintar();
  const r = await ventas.registrar(venta.vehiculoId, venta.compradorId, clave);
  e.enviando = false;
  interpretar(r, { clave, usarClaveAnterior: false });
  pintar();
  requestAnimationFrame(() => raiz?.querySelector('.resultado h2')?.focus());
}

async function consultarEstado(id, btn) {
  if (btn) botonCargando(btn, true, 'Consultando…');
  const r = await ventas.obtener(id);
  if (btn) botonCargando(btn, false, 'Consultar estado');
  if (r.ok) {
    const est = r.datos.estado;
    if (est === 'COMPLETADA' || est === 'FALLIDA') claves.cerrar();
    e.resultado = { ...e.resultado, clase: est === 'COMPLETADA' ? 'exito' : est === 'FALLIDA' ? 'fallida' : 'pendiente', venta: r.datos, id, consultada: true, status: r.status, intento: e.resultado?.intento ?? 0 };
  } else if (r.error.tipo !== 'NoAutenticado') {
    e.resultado = { ...e.resultado, errorConsulta: r.error };
  }
  pintar();
}

/* -------------------- Pintado -------------------- */

function pintar() {
  if (!raiz) return;
  const contenido = e.resultado ? pintarResultado()
    : e.paso === 1 ? pintarPaso1()
    : e.paso === 2 ? pintarPaso2()
    : pintarPaso3();

  vaciar(raiz,
    h('header', { class: 'vista-cabecera' },
      h('h1', { id: 'titulo-vender', text: 'Registrar venta' }),
      h('p', { class: 'texto-secundario', text: 'Elija un vehículo disponible y un comprador, y confirme la venta.' })),
    !sesion.puedeVender ? aviso({
      tipo: 'advertencia', titulo: 'Su rol no permite registrar ventas',
      texto: `Ha iniciado sesión con el rol ${sesion.rol}. Solo el rol OPERADOR puede vender; puede revisar el catálogo, pero «Confirmar venta» está deshabilitado${app.evidencia ? ' (habilitado en modo evidencia para demostrar el 403 del servidor)' : ''}.`
    }) : null,
    indicadorPasos(),
    h('div', { class: 'vender-rejilla' },
      h('div', { class: 'vender-principal' }, contenido),
      resumenLateral()));
}

function indicadorPasos() {
  const pasos = [['Vehículo', e.vehiculo], ['Comprador', e.comprador], ['Confirmar', null]];
  const actual = e.resultado ? 3 : e.paso;
  return h('nav', { class: 'pasos', 'aria-label': `Paso ${actual} de 3` },
    h('p', { class: 'pasos-texto', text: `Paso ${actual} de 3` }),
    h('ol', {}, pasos.map(([nombre, hecho], i) => {
      const n = i + 1;
      const estado = n === actual ? 'actual' : hecho || n < actual ? 'hecho' : 'pendiente';
      const accesible = !e.resultado && !e.enviando && n < actual;
      return h('li', { class: `paso paso-${estado}` },
        h('button', {
          type: 'button', disabled: !accesible, 'aria-current': n === actual ? 'step' : null,
          on: { click: () => irAPaso(n) }
        }, h('span', { class: 'paso-num', text: estado === 'hecho' ? '✓' : String(n) }), h('span', { class: 'paso-nombre', text: nombre })));
    })));
}

function tituloPaso(texto) {
  return h('h2', { class: 'paso-titulo', tabindex: '-1', text: texto });
}

function buscador(id, marcador, valor, alCambiar) {
  const input = h('input', { id, type: 'search', inputmode: 'search', placeholder: marcador, value: valor, autocomplete: 'off', 'aria-label': marcador });
  input.addEventListener('input', () => alCambiar(input.value));
  return h('div', { class: 'buscador' }, icono('buscar'), input);
}

/* Paso 1: vehículos DISPONIBLES */
function pintarPaso1() {
  const lista = h('div', { class: 'lista-vehiculos', role: 'radiogroup', 'aria-label': 'Vehículos disponibles' });
  const contador = h('p', { class: 'contador', 'aria-live': 'polite' });

  const filtrar = () => {
    if (e.cargandoVeh && e.vehiculos === null) return vaciar(lista, esqueletos(6));
    if (e.errorVeh) return vaciar(lista, estadoError(e.errorVeh, cargarVehiculos));
    const q = normalizarBusqueda(e.busquedaVeh);
    const visibles = (e.vehiculos || []).filter((v) =>
      !q || normalizarBusqueda(`${v.marca} ${v.modelo} ${v.placa}`).includes(q));
    contador.textContent = e.vehiculos ? `${visibles.length} de ${e.vehiculos.length} disponibles` : '';
    if (e.vehiculos && e.vehiculos.length === 0)
      return vaciar(lista, estadoVacio({ ico: 'auto', titulo: 'No hay vehículos disponibles', texto: 'Cuando la administración registre un vehículo aparecerá aquí.', accion: boton('Actualizar', { variante: 'secundario', ico: 'recargar', onClick: cargarVehiculos }) }));
    if (visibles.length === 0)
      return vaciar(lista, estadoVacio({ ico: 'buscar', titulo: 'Sin resultados', texto: `Ningún vehículo coincide con «${e.busquedaVeh}». Pruebe con la marca, el modelo o la placa.` }));
    vaciar(lista, visibles.map(tarjetaVehiculo));
  };
  filtrar();

  return h('div', { class: 'paso-cuerpo' },
    tituloPaso('Elija el vehículo'),
    h('div', { class: 'barra' },
      buscador('buscar-vehiculo', 'Buscar por marca, modelo o placa', e.busquedaVeh, (t) => { e.busquedaVeh = t; filtrar(); }),
      boton('Actualizar', { variante: 'secundario', ico: 'recargar', onClick: cargarVehiculos, cargando: e.cargandoVeh && e.vehiculos !== null })),
    contador,
    lista,
    barraAcciones(null, boton('Continuar', { ico: 'adelante', disabled: !e.vehiculo, onClick: () => irAPaso(2) })));
}

function tarjetaVehiculo(v) {
  const elegido = e.vehiculo?.idVehiculo === v.idVehiculo;
  return h('button', {
    type: 'button', class: `tarjeta-opcion tarjeta-vehiculo${elegido ? ' elegida' : ''}`,
    role: 'radio', 'aria-checked': String(elegido),
    on: { click: () => elegirVehiculo(v), dblclick: () => { elegirVehiculo(v); irAPaso(2); } }
  },
  h('span', { class: 'marca-elegida', 'aria-hidden': 'true' }, icono('check')),
  h('span', { class: 'tv-titulo', text: `${v.marca} ${v.modelo}` }),
  h('span', { class: 'tv-detalle', text: `${v.anio} · ${v.color}` }),
  h('span', { class: 'tv-pie' },
    h('span', { class: 'placa', text: v.placa }),
    h('span', { class: 'tv-precio', text: dinero(v.precio) })),
  h('span', { class: 'tv-id', text: `Vehículo #${v.idVehiculo}` }));
}

/* Paso 2: compradores */
function pintarPaso2() {
  const lista = h('div', { class: 'lista-compradores', role: 'radiogroup', 'aria-label': 'Compradores' });
  const contador = h('p', { class: 'contador', 'aria-live': 'polite' });
  const mas = h('div', { class: 'cargar-mas' });

  const filtrar = () => {
    if (e.cargandoComp && e.compradores.length === 0) return vaciar(lista, esqueletos(5, 'esqueleto-fila'));
    if (e.errorComp && e.compradores.length === 0) return vaciar(lista, estadoError(e.errorComp, () => cargarCompradores(true)));
    const q = normalizarBusqueda(e.busquedaComp);
    const visibles = e.compradores.filter((c) => !q || normalizarBusqueda(`${c.nombre} ${c.documento} ${c.correo}`).includes(q));
    contador.textContent = e.totalComp !== null
      ? `${visibles.length} mostrados · ${e.compradores.length} cargados de ${e.totalComp}` : '';
    if (e.totalComp === 0)
      return vaciar(lista, estadoVacio({ ico: 'persona', titulo: 'No hay compradores registrados', texto: 'La administración los registra desde la aplicación de escritorio.' }));
    if (visibles.length === 0)
      vaciar(lista, estadoVacio({ ico: 'buscar', titulo: 'Sin resultados', texto: `Ningún comprador cargado coincide con «${e.busquedaComp}».${e.compradores.length < (e.totalComp ?? 0) ? ' Cargue más para buscar entre todos.' : ''}` }));
    else vaciar(lista, visibles.map(filaComprador));
  };
  filtrar();

  if (e.totalComp !== null && e.compradores.length < e.totalComp) {
    mas.append(boton(`Cargar más (${e.compradores.length} de ${e.totalComp})`, { variante: 'secundario', onClick: () => cargarCompradores(false), cargando: e.cargandoComp, bloque: true }));
  }
  if (e.errorComp && e.compradores.length > 0) mas.append(aviso({ tipo: 'error', titulo: e.errorComp.titulo, texto: e.errorComp.mensaje, error: e.errorComp }));

  return h('div', { class: 'paso-cuerpo' },
    tituloPaso('Elija el comprador'),
    h('div', { class: 'barra' },
      buscador('buscar-comprador', 'Buscar por nombre, documento o correo', e.busquedaComp, (t) => { e.busquedaComp = t; filtrar(); })),
    contador, lista, mas,
    barraAcciones(
      boton('Atrás', { variante: 'secundario', ico: 'atras', onClick: () => irAPaso(1) }),
      boton('Continuar', { ico: 'adelante', disabled: !e.comprador, onClick: () => irAPaso(3) })));
}

function filaComprador(c) {
  const elegido = e.comprador?.id === c.id;
  return h('button', {
    type: 'button', class: `tarjeta-opcion fila-comprador${elegido ? ' elegida' : ''}`,
    role: 'radio', 'aria-checked': String(elegido),
    on: { click: () => elegirComprador(c), dblclick: () => { elegirComprador(c); irAPaso(3); } }
  },
  h('span', { class: 'avatar', 'aria-hidden': 'true', text: (c.nombre || '?').trim().charAt(0).toUpperCase() }),
  h('span', { class: 'fc-datos' },
    h('span', { class: 'fc-nombre', text: c.nombre }),
    h('span', { class: 'fc-detalle', text: `Doc. ${c.documento} · ${c.correo}` })),
  h('span', { class: 'marca-elegida', 'aria-hidden': 'true' }, icono('check')));
}

/* Paso 3: resumen y confirmación */
function pintarPaso3() {
  const v = e.vehiculo, c = e.comprador;
  const clave = claves.obtener(v.idVehiculo, c.id); // se genera al llegar al resumen y se conserva
  const offline = !app.enLinea;
  const permitido = sesion.puedeVender || app.evidencia;
  const btn = boton(e.enviando ? 'Registrando venta…' : 'Confirmar venta', {
    ico: 'check', bloque: true, cargando: e.enviando, disabled: offline || !permitido,
    onClick: () => confirmar()
  });

  const anterior = claves.anterior();
  const pruebaP11 = app.evidencia && anterior && (anterior.vehiculoId !== v.idVehiculo || anterior.compradorId !== c.id)
    ? boton('Reutilizar la clave anterior con otro vehículo', { variante: 'evidencia', onClick: () => confirmar({ usarClaveAnterior: true }), disabled: e.enviando || offline })
    : null;

  return h('div', { class: 'paso-cuerpo' },
    tituloPaso('Revise y confirme'),
    h('div', { class: 'resumen-venta' },
      h('div', { class: 'resumen-bloque' },
        h('p', { class: 'resumen-etiqueta', text: 'Vehículo' }),
        h('p', { class: 'resumen-valor', text: `${v.marca} ${v.modelo} ${v.anio}` }),
        h('p', { class: 'resumen-sub', text: `Placa ${v.placa} · ${v.color} · #${v.idVehiculo}` })),
      h('div', { class: 'resumen-bloque' },
        h('p', { class: 'resumen-etiqueta', text: 'Comprador' }),
        h('p', { class: 'resumen-valor', text: c.nombre }),
        h('p', { class: 'resumen-sub', text: `Doc. ${c.documento} · #${c.id}` })),
      h('div', { class: 'resumen-bloque resumen-precio' },
        h('p', { class: 'resumen-etiqueta', text: 'Precio de catálogo (informativo)' }),
        h('p', { class: 'resumen-valor grande', text: dinero(v.precio) }),
        h('p', { class: 'resumen-sub', text: 'El servidor fija el precio acordado al registrar la venta.' }))),
    aviso({ tipo: 'advertencia', titulo: 'Acción irreversible', texto: 'Al confirmar se registra la venta y el vehículo queda VENDIDO. No se puede deshacer desde la aplicación.' }),
    offline ? aviso({ tipo: 'error', titulo: 'Sin conexión', texto: 'No se pueden registrar ventas sin conexión. Se habilitará al volver la red.' }) : null,
    app.evidencia ? h('p', { class: 'evidencia-clave' }, 'Idempotency-Key: ', h('code', { text: clave })) : null,
    pruebaP11,
    barraAcciones(boton('Atrás', { variante: 'secundario', ico: 'atras', onClick: () => irAPaso(2), disabled: e.enviando }), btn));
}

/* Resultado */
function pintarResultado() {
  const r = e.resultado;
  const venta = r.venta;
  const tarjetaVenta = venta ? h('dl', { class: 'ficha-venta' },
    fila('Venta', `#${venta.id}`),
    h('div', {}, h('dt', { text: 'Estado' }), h('dd', {}, insigniaVenta(venta.estado))),
    fila('Precio acordado', dinero(venta.precioAcordado, venta.moneda)),
    fila('Vehículo', `#${venta.vehiculoId}`),
    fila('Comprador', `#${venta.compradorId}`),
    fila('Notificación', notificacion(venta.estado, venta.notificacion)),
    fila('Fecha', fechaLocal(venta.fechaUTC))) : null;

  const pie = h('p', { class: 'resultado-tecnico' },
    `HTTP ${r.status ?? 'sin respuesta'}`, r.ms ? ` · ${r.ms} ms` : '',
    app.evidencia && r.clave ? h('span', {}, ' · Idempotency-Key: ', h('code', { text: r.clave })) : null);

  let ico, titulo, texto, acciones = [], tipo;
  switch (r.clase) {
    case 'exito':
      tipo = 'exito'; ico = 'check';
      titulo = r.repetida ? 'Esta venta ya estaba registrada' : r.confirmadaPorSondeo || r.consultada ? 'Venta confirmada' : 'Venta registrada';
      texto = r.repetida
        ? 'El reintento usó la misma clave: el servidor devolvió la venta existente y no creó otra.'
        : `El vehículo quedó VENDIDO. La notificación se envía al servicio de notificaciones.`;
      acciones = [boton('Nueva venta', { onClick: nuevaVenta }), boton('Ver mis ventas', { variante: 'secundario', onClick: () => { location.hash = '#/ventas'; } }),
        venta ? boton('Consultar estado', { variante: 'secundario', ico: 'recargar', onClick: (ev) => consultarEstado(venta.id, ev.currentTarget) }) : null,
        app.evidencia && venta && r.clave
          ? boton('Reenviar la misma operación (misma clave y cuerpo)', { variante: 'evidencia', ico: 'recargar', cargando: e.enviando, onClick: () => reenviarMismaOperacion(venta, r.clave) })
          : null];
      break;
    case 'pendiente':
      tipo = 'advertencia'; ico = 'reloj';
      titulo = 'Venta aceptada, pendiente de confirmación';
      texto = r.agotado
        ? `Tras ${SONDEO_MAX} consultas sigue pendiente. No se repite la venta: consulte su estado más tarde.`
        : r.id != null ? `Consultando el estado real cada 3 segundos (consulta ${r.intento} de ${SONDEO_MAX})…` : 'El servidor no informó el número de venta. Revise «Mis ventas».';
      acciones = [r.id != null ? boton('Consultar estado', { variante: 'secundario', ico: 'recargar', onClick: (ev) => consultarEstado(r.id, ev.currentTarget) }) : null,
        boton('Ver mis ventas', { variante: 'secundario', onClick: () => { location.hash = '#/ventas'; } })];
      break;
    case 'fallida':
      tipo = 'error'; ico = 'error';
      titulo = 'La venta no se concretó';
      texto = 'El servidor registró la operación como FALLIDA. Elija otro vehículo o inténtelo de nuevo.';
      acciones = [boton('Nueva venta', { onClick: nuevaVenta })];
      break;
    case 'rechazo':
      tipo = 'error'; ico = 'error';
      titulo = 'Venta rechazada';
      texto = r.error.detail || r.error.mensaje;
      acciones = r.motivo === 'comprador'
        ? [boton('Elegir otro comprador', { onClick: () => { e.resultado = null; e.comprador = null; irAPaso(2); } })]
        : [boton('Elegir otro vehículo', { onClick: () => { e.resultado = null; e.vehiculo = null; irAPaso(1); } })];
      break;
    case 'clave':
      tipo = 'error'; ico = 'alerta';
      titulo = 'Esta operación ya se usó con otros datos';
      texto = 'La clave de idempotencia ya pertenece a otra venta, así que el servidor rechazó el envío sin crear nada. Inicie una nueva operación.';
      acciones = [boton('Iniciar nueva operación', { onClick: () => { if (!r.usarClaveAnterior) claves.cerrar(); e.resultado = null; irAPaso(3); } })];
      break;
    case 'sesion':
      tipo = 'advertencia'; ico = 'candado';
      titulo = 'Inicie sesión y reintente';
      texto = 'Su sesión venció antes de registrar la venta. Al reintentar se usa la misma clave, así que no habrá duplicados.';
      acciones = [boton('Reintentar', { ico: 'recargar', onClick: () => confirmar() }), boton('Volver al resumen', { variante: 'secundario', onClick: () => { e.resultado = null; pintar(); } })];
      break;
    case 'incierto':
      tipo = 'advertencia'; ico = 'alerta';
      titulo = 'No sabemos si la venta se registró';
      texto = `${r.error.mensaje} No se generó una clave nueva: «Reintentar» envía la misma operación y, si ya se registró, el servidor devuelve la venta existente sin duplicarla.`;
      acciones = [boton('Reintentar', { ico: 'recargar', onClick: () => confirmar(), disabled: !app.enLinea }),
        r.id != null ? boton('Consultar estado', { variante: 'secundario', onClick: (ev) => consultarEstado(r.id, ev.currentTarget) }) : null,
        boton('Revisar mis ventas', { variante: 'secundario', onClick: () => { location.hash = '#/ventas'; } })];
      break;
    default:
      tipo = 'error'; ico = 'error';
      titulo = r.error?.titulo ?? 'Error';
      texto = r.error?.mensaje;
      acciones = [boton('Nueva venta', { onClick: nuevaVenta }), boton('Volver al resumen', { variante: 'secundario', onClick: () => { e.resultado = null; pintar(); } })];
  }

  return h('div', { class: `resultado resultado-${tipo}`, 'aria-live': 'polite' },
    h('div', { class: 'resultado-icono' }, icono(ico)),
    h('h2', { tabindex: '-1', text: titulo }),
    h('p', { class: 'resultado-texto', text: texto }),
    r.clase === 'pendiente' && !r.agotado && r.id != null ? h('progress', { max: SONDEO_MAX, value: r.intento, 'aria-label': 'Progreso de la consulta' }) : null,
    tarjetaVenta,
    r.error ? h('details', { class: 'detalle-tecnico' }, h('summary', { text: 'Detalles técnicos' }), h('pre', { text: detalleError(r.error) })) : null,
    r.errorConsulta ? aviso({ tipo: 'error', titulo: r.errorConsulta.titulo, texto: r.errorConsulta.mensaje, error: r.errorConsulta }) : null,
    pie,
    h('div', { class: 'resultado-acciones' }, acciones));
}

function detalleError(err) {
  return [`HTTP: ${err.status ?? 'sin respuesta'}`, err.codigo && `Código: ${err.codigo}`, err.detail && `Detalle: ${err.detail}`,
    `Petición: ${err.metodo ?? ''} ${err.ruta ?? ''}`, err.traceId && `traceId: ${err.traceId}`, `Tipo: ${err.tipo}`].filter(Boolean).join('\n');
}

function fila(et, valor) {
  return h('div', {}, h('dt', { text: et }), h('dd', { text: valor }));
}

function barraAcciones(izquierda, derecha) {
  return h('div', { class: 'barra-acciones' }, izquierda ?? h('span'), derecha);
}

/* Resumen lateral (pantallas anchas) o barra compacta (móvil) */
function resumenLateral() {
  const v = e.vehiculo, c = e.comprador;
  return h('aside', { class: 'resumen-lateral', 'aria-label': 'Su selección' },
    h('h2', { text: 'Su selección' }),
    h('div', { class: `sel ${v ? 'sel-hecha' : ''}` }, icono('auto'),
      h('div', {}, h('p', { class: 'sel-etiqueta', text: 'Vehículo' }), h('p', { class: 'sel-valor', text: v ? `${v.marca} ${v.modelo} · ${v.placa}` : 'Sin elegir' }))),
    h('div', { class: `sel ${c ? 'sel-hecha' : ''}` }, icono('persona'),
      h('div', {}, h('p', { class: 'sel-etiqueta', text: 'Comprador' }), h('p', { class: 'sel-valor', text: c ? c.nombre : 'Sin elegir' }))),
    v ? h('p', { class: 'sel-precio', text: dinero(v.precio) }) : null);
}

/** Al volver la conexión o cambiar la sesión, se repinta (habilita o deshabilita controles). */
export function refrescarVender() { pintar(); }
