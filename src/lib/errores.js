// Lector tolerante del formato REAL de errores (ver muestras de la API):
// - Java y FastAPI: application/problem+json {type,title,status,detail,instance,codigo,traceId}.
// - Filtro de seguridad de Java y 404 de NGINX: solo {title,status}.
// - 502 de NGINX: a veces HTML.
// Si no hay detail o codigo cae en title; si no hay JSON cae en el código HTTP.

export const TipoError = Object.freeze({
  NoAutenticado: 'NoAutenticado',
  SinPermiso: 'SinPermiso',
  NoEncontrado: 'NoEncontrado',
  Conflicto: 'Conflicto',
  Validacion: 'Validacion',
  ServicioNoDisponible: 'ServicioNoDisponible',
  SinConexion: 'SinConexion',
  TiempoAgotado: 'TiempoAgotado',
  Cancelado: 'Cancelado',
  Desconocido: 'Desconocido'
});

const TITULOS = {
  NoAutenticado: 'Sesión no válida',
  SinPermiso: 'Acción no permitida',
  NoEncontrado: 'No encontrado',
  Conflicto: 'Registro en conflicto',
  Validacion: 'Datos no válidos',
  ServicioNoDisponible: 'Servicio no disponible',
  SinConexion: 'Sin conexión',
  TiempoAgotado: 'Tiempo de espera agotado',
  Cancelado: 'Operación cancelada',
  Desconocido: 'Error inesperado'
};

export function clasificar(status) {
  if (status === 401) return TipoError.NoAutenticado;
  if (status === 403) return TipoError.SinPermiso;
  if (status === 404) return TipoError.NoEncontrado;
  if (status === 409) return TipoError.Conflicto;
  if (status === 400 || status === 422) return TipoError.Validacion;
  if (status >= 500) return TipoError.ServicioNoDisponible;
  return TipoError.Desconocido;
}

function cadena(obj, nombre) {
  const v = obj && typeof obj === 'object' ? obj[nombre] : undefined;
  return typeof v === 'string' && v.trim() ? v : null;
}

/** "body.documento: msg; body.nombre: msg" o "chasis: msg" → { campo: msg } */
export function separarErroresCampo(detail) {
  const r = {};
  if (!detail) return r;
  for (const parte of detail.split(';').map((p) => p.trim()).filter(Boolean)) {
    const i = parte.indexOf(':');
    if (i <= 0) continue;
    let campo = parte.slice(0, i).trim();
    if (campo.toLowerCase().startsWith('body.')) campo = campo.slice(5);
    if (campo.includes(' ')) continue;
    if (!(campo in r)) r[campo] = parte.slice(i + 1).trim();
  }
  return r;
}

const MENSAJES_CODIGO = {
  CLAVE_REUTILIZADA: 'Esta operación ya se usó con otros datos. Inicie una nueva operación.',
  VENTA_RECHAZADA: null, // se usa el detail del servidor
  COMPRADOR_NO_EXISTE: 'El comprador elegido ya no existe. Elija otro comprador.',
  VEHICULO_NO_DISPONIBLE: 'El vehículo ya no está disponible. Elija otro.',
  IDENTIDAD_NO_DISPONIBLE: 'El servicio de identidad no responde. Intente de nuevo en unos segundos.'
};

/**
 * Convierte una respuesta de error en un objeto uniforme con mensaje en español.
 * @param {number} status
 * @param {string} cuerpo texto de la respuesta
 * @param {{metodo?:string, ruta?:string, esLogin?:boolean}} ctx
 */
export function leerError(status, cuerpo, ctx = {}) {
  let detail = null, codigo = null, title = null, traceId = null;
  const texto = (cuerpo || '').trim();
  if (texto.startsWith('{')) {
    try {
      const j = JSON.parse(texto);
      detail = cadena(j, 'detail') ?? cadena(j, 'error_description');
      codigo = cadena(j, 'codigo') ?? cadena(j, 'error');
      title = cadena(j, 'title');
      traceId = cadena(j, 'traceId');
    } catch { /* HTML o texto: solo se usa el estado HTTP */ }
  }

  let tipo = clasificar(status);
  if (ctx.esLogin && (status === 400 || status === 401)) tipo = TipoError.NoAutenticado;
  const erroresCampo = tipo === TipoError.Validacion ? separarErroresCampo(detail) : {};

  let mensaje;
  if (ctx.esLogin && (status === 400 || status === 401)) mensaje = 'Usuario o contraseña incorrectos.';
  else if (codigo && MENSAJES_CODIGO[codigo]) mensaje = MENSAJES_CODIGO[codigo];
  else {
    switch (tipo) {
      case TipoError.NoAutenticado: mensaje = 'Su sesión venció o no es válida. Inicie sesión de nuevo.'; break;
      case TipoError.SinPermiso: mensaje = 'Su rol no permite esta acción.'; break;
      case TipoError.NoEncontrado:
        mensaje = detail || (title === 'Ruta no encontrada' ? 'La ruta solicitada no existe en el servidor.' : 'No se encontró el recurso.');
        break;
      case TipoError.Conflicto: mensaje = detail || title || 'El registro entra en conflicto con otro existente.'; break;
      case TipoError.Validacion: mensaje = detail && Object.keys(erroresCampo).length === 0 ? detail : 'Los datos enviados no son válidos.'; break;
      case TipoError.ServicioNoDisponible: mensaje = 'El servicio no está disponible. Intente de nuevo en unos segundos.'; break;
      default: mensaje = detail || title || `El servidor respondió con el código ${status}.`;
    }
  }

  return crearError({ tipo, status, codigo, detail, title, traceId, mensaje, erroresCampo, ...ctx });
}

export function errorSinConexion(ctx = {}) {
  return crearError({ tipo: TipoError.SinConexion, mensaje: 'No se pudo conectar con el servidor. Verifique que NGINX y los servicios estén en ejecución.', ...ctx });
}
export function errorTiempoAgotado(ctx = {}) {
  return crearError({ tipo: TipoError.TiempoAgotado, mensaje: 'El servidor tardó más de 10 segundos en responder.', ...ctx });
}
export function errorCancelado(ctx = {}) {
  return crearError({ tipo: TipoError.Cancelado, mensaje: 'La operación fue cancelada.', ...ctx });
}

function crearError(d) {
  const e = {
    tipo: d.tipo,
    status: d.status ?? null,
    codigo: d.codigo ?? null,
    detail: d.detail ?? null,
    title: d.title ?? null,
    traceId: d.traceId ?? null,
    metodo: d.metodo ?? null,
    ruta: d.ruta ?? null,
    mensaje: d.mensaje,
    erroresCampo: d.erroresCampo ?? {}
  };
  e.titulo = TITULOS[e.tipo] ?? TITULOS.Desconocido;
  e.recuperable = [TipoError.SinConexion, TipoError.TiempoAgotado, TipoError.ServicioNoDisponible, TipoError.Desconocido].includes(e.tipo);
  return e;
}

/** Texto para "Detalles técnicos". Nunca incluye el token. */
export function detalleTecnico(e) {
  const l = [`HTTP: ${e.status ?? 'sin respuesta'}`];
  if (e.codigo) l.push(`Código: ${e.codigo}`);
  if (e.title) l.push(`Título: ${e.title}`);
  if (e.detail) l.push(`Detalle: ${e.detail}`);
  if (e.metodo || e.ruta) l.push(`Petición: ${e.metodo ?? ''} ${e.ruta ?? ''}`.trim());
  if (e.traceId) l.push(`traceId: ${e.traceId}`);
  l.push(`Tipo: ${e.tipo}`);
  return l.join('\n');
}

export function resumenTecnico(e) {
  if (e.status == null) return e.tipo;
  return e.codigo ? `HTTP ${e.status} · ${e.codigo}` : `HTTP ${e.status}`;
}
