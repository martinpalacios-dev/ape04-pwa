import './styles.css';
import { h, icono, vaciar } from './ui/dom.js';
import { boton, anunciar } from './ui/componentes.js';
import { sesion } from './state/sesion.js';
import { app } from './state/app.js';
import { alExpirarSesion, registroHttp } from './api/http.js';
import { vistaLogin } from './views/login.js';
import { vistaVender, refrescarVender, ventaEnCurso } from './views/vender.js';
import { vistaMisVentas } from './views/mis-ventas.js';
import { vistaPerfil } from './views/perfil.js';
import { duracion } from './lib/formato.js';
import { iniciarPwa, pwa } from './pwa.js';

const raiz = document.getElementById('app');
// Con el modo evidencia se reserva espacio para su ícono (ver .con-evidencia en styles.css).
if (app.evidencia) document.body.classList.add('con-evidencia');
const RUTAS = {
  '#/vender': { titulo: 'Vender', ico: 'vender', vista: vistaVender },
  '#/ventas': { titulo: 'Mis ventas', ico: 'lista', vista: vistaMisVentas },
  '#/perfil': { titulo: 'Perfil', ico: 'usuario', vista: () => vistaPerfil({ alCerrarSesion: cerrarSesion, ventaEnCurso }) }
};

let shell = null; // referencias de la interfaz principal
let reautenticando = false;
let avisoVencimiento = false;

iniciarPwa();
mostrarLogin();

/* ---------------- Inicio de sesión ---------------- */

function mostrarLogin(aviso) {
  shell = null;
  document.title = 'AutoGestión · Iniciar sesión';
  const vista = vistaLogin({ aviso, alEntrar: mostrarShell });
  vaciar(raiz, bannerConexion(), vista);
  vista.enfocar();
}

function cerrarSesion() {
  sesion.cerrar();
  anunciar('Sesión cerrada');
  mostrarLogin();
}

/** Sin refresh token: ante un 401 o al vencer, se pide iniciar sesión sin perder la venta en preparación. */
function reautenticar(mensaje) {
  if (reautenticando || !shell) return;
  reautenticando = true;
  const usuarioPrevio = sesion.usuario;
  sesion.cerrar();
  const capa = h('div', { class: 'capa-modal' });
  const vista = vistaLogin({
    modal: true, aviso: mensaje, usuarioPrevio,
    alEntrar: () => {
      capa.remove();
      reautenticando = false;
      avisoVencimiento = false;
      actualizarCabecera();
      renderRuta();
      anunciar('Sesión renovada. Puede continuar donde estaba.');
    },
    alCancelar: () => { capa.remove(); reautenticando = false; mostrarLogin(); }
  });
  capa.append(vista);
  document.body.append(capa);
  vista.enfocar();
}

alExpirarSesion(() => {
  if (shell) reautenticar('Su sesión venció o no es válida. Inicie sesión de nuevo; lo que estaba haciendo se conserva.');
});

/* ---------------- Interfaz principal ---------------- */

function mostrarShell() {
  const usuario = h('span', { class: 'chip-usuario' });
  const reloj = h('span', { class: 'chip-sesion', 'aria-label': 'Tiempo restante de la sesión' });
  const contenido = h('main', { id: 'contenido', class: 'contenido', tabindex: '-1' });
  const banners = h('div', { class: 'banners' });
  const navSuperior = h('nav', { class: 'nav-superior', 'aria-label': 'Secciones' }, enlacesNav());
  const navInferior = h('nav', { class: 'nav-inferior', 'aria-label': 'Secciones' }, enlacesNav());

  const cabecera = h('header', { class: 'cabecera' },
    h('a', { class: 'saltar', href: '#contenido', text: 'Saltar al contenido', on: { click: (ev) => { ev.preventDefault(); contenido.focus(); } } }),
    h('div', { class: 'cabecera-marca' }, h('span', { class: 'logo' }, icono('auto')), h('span', { class: 'marca-texto', text: 'AutoGestión' })),
    navSuperior,
    h('div', { class: 'cabecera-sesion' }, usuario, reloj));

  shell = { usuario, reloj, contenido, banners, cabecera };
  vaciar(raiz, cabecera, banners, contenido, navInferior, app.evidencia ? panelEvidencia() : null);
  actualizarCabecera();
  actualizarBanners();
  if (!location.hash || !RUTAS[location.hash]) location.replace('#/vender');
  renderRuta();
}

function enlacesNav() {
  return Object.entries(RUTAS).map(([ruta, r]) =>
    h('a', { href: ruta + (app.evidencia ? '' : ''), class: 'nav-enlace', 'data-ruta': ruta }, icono(r.ico), h('span', { text: r.titulo })));
}

function renderRuta() {
  if (!shell) return;
  const ruta = RUTAS[location.hash] ? location.hash : '#/vender';
  document.querySelectorAll('.nav-enlace').forEach((a) => {
    const activo = a.dataset.ruta === ruta;
    a.classList.toggle('activo', activo);
    if (activo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `AutoGestión · ${RUTAS[ruta].titulo}`;
  vaciar(shell.contenido, RUTAS[ruta].vista());
}

window.addEventListener('hashchange', () => {
  renderRuta();
  shell?.contenido.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

function actualizarCabecera() {
  if (!shell) return;
  shell.usuario.replaceChildren(icono('usuario'), h('span', { class: 'chip-texto', text: `${sesion.usuario ?? ''} · ${sesion.rol}` }));
  tic();
}

function tic() {
  if (!shell || reautenticando) return;
  const ms = sesion.restanteMs;
  shell.reloj.replaceChildren(icono('reloj'), h('span', { text: duracion(ms) }));
  const pronto = ms > 0 && ms <= 120_000;
  shell.reloj.classList.toggle('por-vencer', pronto);
  if (pronto && !avisoVencimiento) {
    avisoVencimiento = true;
    actualizarBanners();
    anunciar('Su sesión vence en menos de 2 minutos.');
  }
  if (ms === 0 && sesion.expiraEn) reautenticar('Su sesión terminó. Inicie sesión de nuevo para continuar; la venta en preparación se conserva.');
}
setInterval(tic, 1000);

/* ---------------- Avisos globales ---------------- */

let hayActualizacion = false;
pwa.al('actualizacion', () => { hayActualizacion = true; actualizarBanners(); });

function bannerConexion() {
  return app.enLinea ? null : h('div', { class: 'banner banner-sinred', role: 'status' }, icono('sinRed'), h('span', { text: 'Sin conexión: no se pueden registrar ventas. Los datos se muestran solo cuando hay red.' }));
}

function actualizarBanners() {
  const lista = [];
  const sinRed = bannerConexion();
  if (sinRed) lista.push(sinRed);
  if (avisoVencimiento && sesion.restanteMs > 0)
    lista.push(h('div', { class: 'banner banner-advertencia', role: 'status' }, icono('reloj'),
      h('span', { text: 'Su sesión vence en menos de 2 minutos. Termine la venta en curso; luego deberá iniciar sesión otra vez.' })));
  if (hayActualizacion)
    lista.push(h('div', { class: 'banner banner-info', role: 'status' }, icono('descargar'), h('span', { text: 'Nueva versión disponible.' }),
      boton('Actualizar', { variante: 'secundario', onClick: () => pwa.actualizar() })));
  if (shell) vaciar(shell.banners, lista);
  else {
    const viejo = raiz.querySelector('.banner-sinred');
    if (viejo) viejo.remove();
    if (sinRed) raiz.prepend(sinRed);
  }
}

function cambioRed() {
  app.enLinea = navigator.onLine;
  anunciar(app.enLinea ? 'Conexión restablecida' : 'Sin conexión: no se pueden registrar ventas');
  actualizarBanners();
  refrescarVender();
}
window.addEventListener('online', cambioRed);
window.addEventListener('offline', cambioRed);

/* ---------------- Modo evidencia (solo con ?evidencia=1) ---------------- */

function panelEvidencia() {
  const tabla = h('tbody');
  const pintarTabla = () => vaciar(tabla, registroHttp.lista().map((a) => h('tr', {},
    h('td', { text: a.hora.toLocaleTimeString() }),
    h('td', { text: a.metodo }),
    h('td', { class: 'ev-ruta', text: a.ruta }),
    h('td', { class: `ev-status ev-${String(a.status)[0]}`, text: String(a.status) }),
    h('td', { text: `${a.ms} ms` }),
    h('td', { class: 'ev-clave', text: a.clave ?? '' }))));
  registroHttp.suscribir(pintarTabla);
  pintarTabla();

  return h('details', { class: 'panel-evidencia' },
    h('summary', { 'aria-label': 'Actividad HTTP (modo evidencia)', title: 'Actividad HTTP (modo evidencia)' }, icono('actividad'), h('span', { text: 'Actividad HTTP (modo evidencia)' })),
    h('div', { class: 'ev-cuerpo' },
      h('p', { class: 'texto-secundario', text: 'Método, ruta, código, milisegundos e Idempotency-Key de cada petición. Nunca se muestran el token ni la contraseña.' }),
      h('div', { class: 'ev-acciones' },
        boton('Invalidar el token en memoria', { variante: 'evidencia', onClick: () => { sesion.invalidarToken(); anunciar('Token invalidado: la siguiente petición responderá 401.'); } }),
        boton('Limpiar registro', { variante: 'secundario', onClick: () => registroHttp.limpiar() })),
      h('div', { class: 'ev-tabla-contenedor' },
        h('table', { class: 'ev-tabla' },
          h('thead', {}, h('tr', {}, ['Hora', 'Método', 'Ruta', 'HTTP', 'Tiempo', 'Idempotency-Key'].map((t) => h('th', { text: t })))),
          tabla))));
}
