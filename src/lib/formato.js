const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function dinero(valor, moneda = 'USD') {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(n)) return '—';
  return !moneda || moneda === 'USD' ? usd.format(n) : `${n.toFixed(2)} ${moneda}`;
}

/** Convierte una fecha UTC (con o sin "Z") a hora local dd/MM/yyyy HH:mm. */
export function fechaLocal(iso) {
  if (!iso) return '—';
  const conZona = /([zZ]|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(conZona);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function hora(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function duracion(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}

export const ESTADOS_VENTA = {
  COMPLETADA: { texto: 'Completada', icono: '✓', clase: 'exito', ayuda: 'La venta se confirmó: el vehículo quedó VENDIDO y se generó la notificación.' },
  PENDIENTE: { texto: 'Pendiente', icono: '◷', clase: 'advertencia', ayuda: 'Aceptada, pero aún no confirmada con el servicio de vehículos.' },
  EN_REVISION: { texto: 'En revisión', icono: '◔', clase: 'info', ayuda: 'Requiere revisión antes de confirmarse.' },
  FALLIDA: { texto: 'Fallida', icono: '✕', clase: 'error', ayuda: 'No se concretó (por ejemplo, el vehículo ya no estaba disponible).' }
};

export function notificacion(estado, valor) {
  if (estado !== 'COMPLETADA') return 'No aplica';
  return valor === 'ENVIADA' ? 'Enviada' : valor === 'PENDIENTE' ? 'Pendiente de envío' : valor || '—';
}

export function normalizarBusqueda(t) {
  return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
