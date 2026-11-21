import { peticion } from './http.js';
import { sesion } from '../state/sesion.js';
import { errorSinConexion } from '../lib/errores.js';

/** Login: x-www-form-urlencoded y SIN Authorization (NGINX inyecta el Basic del cliente OAuth). */
export async function iniciarSesion(usuario, contrasena, signal) {
  sesion.cerrar();
  const t = await peticion('POST', '/oauth/token', {
    formulario: { grant_type: 'password', username: usuario, password: contrasena },
    autenticada: false,
    esLogin: true,
    signal
  });
  if (!t.ok) return t;
  if (!t.datos?.access_token) {
    return { ok: false, status: t.status, error: { ...errorSinConexion(), tipo: 'Desconocido', titulo: 'Respuesta inesperada', mensaje: 'La respuesta de inicio de sesión no contiene access_token.', recuperable: false } };
  }
  sesion.establecerToken(t.datos.access_token, Number(t.datos.expires_in));

  const id = await peticion('GET', '/api/identidad', { signal });
  if (!id.ok) {
    sesion.cerrar();
    return id;
  }
  sesion.establecerIdentidad(id.datos.usuario, id.datos.roles || []);
  return id;
}

export const vehiculos = {
  listar: (signal) => peticion('GET', '/api/vehiculos', { signal })
};

export const compradores = {
  listar: (limit, offset, signal) => peticion('GET', `/api/compradores?limit=${limit}&offset=${offset}`, { signal })
};

export const ventas = {
  /** Único cliente que registra ventas. El cliente NO envía precio ni estado. */
  registrar: (vehiculoId, compradorId, clave, signal) =>
    peticion('POST', '/api/ventas', { cuerpo: { vehiculoId, compradorId }, idempotencyKey: clave, signal }),
  obtener: (id, signal) => peticion('GET', `/api/ventas/${encodeURIComponent(id)}`, { signal }),
  listar: ({ estado, limit = 20, offset = 0 } = {}, signal) => {
    const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (estado) q.set('estado', estado);
    return peticion('GET', `/api/ventas?${q}`, { signal });
  }
};

/** Id de la venta desde el cuerpo o desde la cabecera Location (/api/ventas/{id}). */
export function idDeVenta(r) {
  if (r?.datos?.id != null) return r.datos.id;
  const m = /\/api\/ventas\/(\d+)/.exec(r?.location || '');
  return m ? Number(m[1]) : null;
}
