// Sesión SOLO en memoria: el token nunca se guarda en localStorage, sessionStorage,
// IndexedDB, cookies, la URL ni la consola. Al recargar la página hay que iniciar sesión otra vez.

let token = null;
let estado = { usuario: null, roles: [], expiraEn: null };
const oyentes = new Set();

export const sesion = {
  get activa() {
    return token !== null && (estado.expiraEn === null || Date.now() < estado.expiraEn);
  },
  get usuario() { return estado.usuario; },
  get roles() { return estado.roles; },
  get expiraEn() { return estado.expiraEn; },
  get restanteMs() { return estado.expiraEn ? Math.max(0, estado.expiraEn - Date.now()) : 0; },

  get rol() {
    const limpio = estado.roles.map((r) => r.replace(/^ROLE_/, ''));
    return ['ADMIN', 'OPERADOR', 'CONSULTA'].find((r) => limpio.includes(r)) ?? (limpio[0] || 'SIN ROL');
  },
  tieneRol(r) { return estado.roles.includes(`ROLE_${r}`) || estado.roles.includes(r); },
  /** Solo OPERADOR registra ventas (el backend decide en última instancia). */
  get puedeVender() { return this.tieneRol('OPERADOR'); },

  /** Para el cliente HTTP. No exponer en la interfaz. */
  token() { return this.activa ? token : null; },

  establecerToken(valor, expiraEnSegundos) {
    token = valor;
    estado = { ...estado, expiraEn: Date.now() + (expiraEnSegundos > 0 ? expiraEnSegundos : 1800) * 1000 };
    avisar();
  },
  establecerIdentidad(usuario, roles) {
    estado = { ...estado, usuario, roles: [...roles] };
    avisar();
  },
  /** Modo evidencia (P08): deja un token inválido para forzar el 401 del servidor. */
  invalidarToken() {
    if (token) token = 'token-invalidado-para-la-prueba';
    avisar();
  },
  cerrar() {
    token = null;
    estado = { usuario: null, roles: [], expiraEn: null };
    avisar();
  },
  suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
};

function avisar() { for (const fn of oyentes) fn(sesion); }
