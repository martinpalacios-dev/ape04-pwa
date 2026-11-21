// Idempotency-Key: se genera al llegar al resumen (paso 3) para un par (vehiculoId, compradorId)
// y se REUTILIZA en cada reintento. Solo cambia si cambia el par o tras un resultado definitivo.

const FORMATO = /^[A-Za-z0-9_-]{8,100}$/;

export function esClaveValida(clave) {
  return typeof clave === 'string' && FORMATO.test(clave);
}

export function nuevaClave() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Respaldo para navegadores antiguos u orígenes no seguros (por ejemplo, IP de LAN en HTTP).
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Gestiona la clave de la operación en curso.
 * - obtener(v, c): misma clave mientras el par no cambie y no haya resultado definitivo.
 * - cerrar(): marca la operación como definitiva; la próxima venta usará otra clave.
 */
export function crearGestorClaves(generar = nuevaClave) {
  let actual = null; // { clave, vehiculoId, compradorId }
  let anterior = null; // última operación cerrada (para la prueba P11)
  return {
    obtener(vehiculoId, compradorId) {
      if (!actual || actual.vehiculoId !== vehiculoId || actual.compradorId !== compradorId) {
        actual = { clave: generar(), vehiculoId, compradorId };
      }
      return actual.clave;
    },
    actual: () => actual?.clave ?? null,
    cerrar() {
      if (actual) anterior = actual;
      actual = null;
    },
    anterior: () => anterior
  };
}
