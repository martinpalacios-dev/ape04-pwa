import { h, icono } from './dom.js';
import { detalleTecnico } from '../lib/errores.js';
import { ESTADOS_VENTA } from '../lib/formato.js';

/** Botón con objetivo táctil de 44 px o más. */
export function boton(texto, { variante = 'primario', ico, onClick, disabled, tipo = 'button', bloque, ariaLabel, cargando } = {}) {
  return h('button', {
    type: tipo,
    class: `btn btn-${variante}${bloque ? ' btn-bloque' : ''}${cargando ? ' cargando' : ''}`,
    disabled: disabled || cargando,
    'aria-label': ariaLabel,
    'aria-busy': cargando ? 'true' : null,
    on: onClick ? { click: onClick } : undefined
  }, cargando ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : ico ? icono(ico) : null, h('span', { text: texto }));
}

/**
 * Aviso en línea: éxito, error, advertencia o información.
 * En los errores incluye "Detalles técnicos" plegable (HTTP, codigo, traceId).
 */
export function aviso({ tipo = 'info', titulo, texto, error, acciones = [], onCerrar } = {}) {
  const icos = { exito: 'check', error: 'error', advertencia: 'alerta', info: 'info' };
  const detalle = error ? h('details', { class: 'detalle-tecnico' },
    h('summary', { text: 'Detalles técnicos' }),
    h('pre', { text: detalleTecnico(error) })) : null;
  return h('div', { class: `aviso aviso-${tipo}`, role: tipo === 'error' ? 'alert' : 'status' },
    icono(icos[tipo] ?? 'info', 'aviso-icono'),
    h('div', { class: 'aviso-cuerpo' },
      titulo ? h('strong', { class: 'aviso-titulo', text: titulo }) : null,
      texto ? h('p', { text: texto }) : null,
      detalle,
      acciones.length ? h('div', { class: 'aviso-acciones' }, acciones) : null),
    onCerrar ? h('button', { class: 'aviso-cerrar', type: 'button', 'aria-label': 'Cerrar aviso', on: { click: onCerrar } }, icono('cerrar')) : null);
}

/** Estados explícitos y distintos: vacío y error (el cargando usa esqueletos). */
export function estadoVacio({ ico = 'info', titulo, texto, accion }) {
  return h('div', { class: 'estado-panel', role: 'status' },
    icono(ico, 'estado-icono'),
    h('h3', { text: titulo }),
    texto ? h('p', { text: texto }) : null,
    accion ?? null);
}

export function estadoError(error, reintentar) {
  const sinRed = error.tipo === 'SinConexion';
  return h('div', { class: `estado-panel ${sinRed ? 'estado-sinred' : 'estado-error'}`, role: 'alert' },
    icono(sinRed ? 'sinRed' : 'alerta', 'estado-icono'),
    h('h3', { text: error.titulo }),
    h('p', { text: error.mensaje }),
    reintentar && error.tipo !== 'NoAutenticado' && error.tipo !== 'SinPermiso'
      ? boton('Reintentar', { ico: 'recargar', onClick: reintentar }) : null,
    h('details', { class: 'detalle-tecnico' }, h('summary', { text: 'Detalles técnicos' }), h('pre', { text: detalleTecnico(error) })));
}

export function esqueletos(cantidad = 4, clase = 'esqueleto-tarjeta') {
  return h('div', { class: 'esqueletos', 'aria-hidden': 'true' },
    Array.from({ length: cantidad }, () => h('div', { class: `esqueleto ${clase}` })));
}

/** Insignia de estado: símbolo + texto + color (nunca solo color). */
export function insigniaVenta(estado) {
  const e = ESTADOS_VENTA[estado] ?? { texto: estado ?? '—', icono: '•', clase: 'neutro' };
  return h('span', { class: `insignia insignia-${e.clase}`, title: e.ayuda ?? '' }, h('span', { 'aria-hidden': 'true', text: e.icono }), ` ${e.texto}`);
}

export function insigniaVehiculo(estado) {
  const m = { DISPONIBLE: ['●', 'Disponible', 'exito'], RESERVADO: ['◐', 'Reservado', 'advertencia'], VENDIDO: ['■', 'Vendido', 'neutro'] };
  const [i, t, c] = m[estado] ?? ['•', estado ?? '—', 'neutro'];
  return h('span', { class: `insignia insignia-${c}` }, h('span', { 'aria-hidden': 'true', text: i }), ` ${t}`);
}

/** Región aria-live para anunciar cambios a lectores de pantalla. */
let region;
export function anunciar(texto) {
  region ??= document.getElementById('anuncios');
  if (!region) return;
  region.textContent = '';
  setTimeout(() => { region.textContent = texto; }, 30);
}

export function campoTexto({ id, etiqueta, ayuda, tipo = 'text', autocomplete, inputmode, valor = '', requerido, extra }) {
  const ayudaId = `${id}-ayuda`;
  const input = h('input', {
    id, name: id, type: tipo, autocomplete, inputmode, value: valor,
    required: requerido, 'aria-describedby': ayudaId, autocapitalize: 'none', spellcheck: 'false'
  });
  const mensaje = h('p', { class: 'campo-ayuda', id: ayudaId, text: ayuda ?? '' });
  const contenedor = h('div', { class: 'campo' },
    h('label', { for: id, text: etiqueta + (requerido ? ' *' : '') }),
    h('div', { class: 'campo-control' }, input, extra ?? null),
    mensaje);
  return {
    contenedor, input,
    error(texto) {
      contenedor.classList.toggle('con-error', !!texto);
      input.setAttribute('aria-invalid', texto ? 'true' : 'false');
      mensaje.textContent = texto ? `⚠ ${texto}` : (ayuda ?? '');
    }
  };
}

/** Cambia un botón existente a "cargando" (deshabilitado con indicador) o lo restaura. */
export function botonCargando(btn, cargando, texto) {
  btn.disabled = cargando;
  btn.classList.toggle('cargando', cargando);
  btn.setAttribute('aria-busy', cargando ? 'true' : 'false');
  const etiqueta = h('span', { text: texto });
  btn.replaceChildren(cargando ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : '', etiqueta);
}
