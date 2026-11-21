import { leerError, errorSinConexion, errorTiempoAgotado, errorCancelado } from '../lib/errores.js';
import { sesion } from '../state/sesion.js';

// Las rutas son relativas: el proxy de Vite (puerto 5174) las reenvía a NGINX (8090).
export const TIEMPO_MAXIMO_MS = 10_000;

const actividad = [];
const oyentesActividad = new Set();
const oyentes401 = new Set();

/** Registro de peticiones para el modo evidencia (sin token ni contraseña). */
export const registroHttp = {
  lista: () => actividad,
  suscribir(fn) { oyentesActividad.add(fn); return () => oyentesActividad.delete(fn); },
  limpiar() { actividad.length = 0; oyentesActividad.forEach((f) => f(actividad)); }
};

export function alExpirarSesion(fn) { oyentes401.add(fn); return () => oyentes401.delete(fn); }

/**
 * Petición HTTP con timeout de 10 s, cancelación, UTF-8 y lector de errores tolerante.
 * Devuelve { ok, status, datos, error, location, ms }.
 */
export async function peticion(metodo, ruta, opciones = {}) {
  const { cuerpo, formulario, autenticada = true, idempotencyKey, signal, esLogin = false } = opciones;
  const ctx = { metodo, ruta, esLogin };
  const cabeceras = { Accept: 'application/json, application/problem+json' };

  if (autenticada) {
    const t = sesion.token();
    if (!t) {
      const e = leerError(401, '', ctx);
      oyentes401.forEach((f) => f(e));
      return { ok: false, status: 401, error: e, ms: 0 };
    }
    cabeceras.Authorization = `Bearer ${t}`;
  }
  if (idempotencyKey) cabeceras['Idempotency-Key'] = idempotencyKey;

  let body;
  if (formulario) {
    body = new URLSearchParams(formulario); // x-www-form-urlencoded; el navegador fija Content-Type
  } else if (cuerpo !== undefined) {
    cabeceras['Content-Type'] = 'application/json';
    body = JSON.stringify(cuerpo);
  }

  const control = new AbortController();
  let porTiempo = false;
  const temporizador = setTimeout(() => { porTiempo = true; control.abort(); }, TIEMPO_MAXIMO_MS);
  const alCancelar = () => control.abort();
  signal?.addEventListener('abort', alCancelar, { once: true });

  const inicio = performance.now();
  let resultado;
  try {
    const r = await fetch(ruta, { method: metodo, headers: cabeceras, body, signal: control.signal, cache: 'no-store' });
    const bytes = await r.arrayBuffer();
    const texto = new TextDecoder('utf-8').decode(bytes); // siempre UTF-8, aunque no declare charset
    const ms = Math.round(performance.now() - inicio);
    const location = r.headers.get('Location');

    if (r.ok) {
      let datos = null;
      if (texto) {
        try { datos = JSON.parse(texto); } catch { datos = null; }
      }
      resultado = { ok: true, status: r.status, datos, location, ms };
    } else {
      const error = leerError(r.status, texto, ctx);
      resultado = { ok: false, status: r.status, error, location, ms };
      if (autenticada && r.status === 401) oyentes401.forEach((f) => f(error));
    }
  } catch {
    const ms = Math.round(performance.now() - inicio);
    const error = porTiempo ? errorTiempoAgotado(ctx)
      : signal?.aborted ? errorCancelado(ctx)
      : errorSinConexion(ctx);
    resultado = { ok: false, status: null, error, ms };
  } finally {
    clearTimeout(temporizador);
    signal?.removeEventListener('abort', alCancelar);
  }

  actividad.unshift({
    hora: new Date(),
    metodo,
    ruta,
    status: resultado.status ?? '—',
    ms: resultado.ms,
    clave: idempotencyKey ?? null,
    codigo: resultado.error?.codigo ?? null
  });
  if (actividad.length > 50) actividad.pop();
  oyentesActividad.forEach((f) => f(actividad));

  return resultado;
}
