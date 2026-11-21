import { h, icono } from '../ui/dom.js';
import { aviso, boton, botonCargando, campoTexto, anunciar } from '../ui/componentes.js';
import { iniciarSesion } from '../api/servicios.js';

/**
 * Pantalla de inicio de sesión. El JWT sale de este login (nunca de Postman) y vive solo en memoria.
 * @param {{ modal?: boolean, aviso?: string, usuarioPrevio?: string, alEntrar: Function, alCancelar?: Function }} op
 */
export function vistaLogin(op) {
  let enCurso = false;
  let control = null;

  const usuario = campoTexto({ id: 'usuario', etiqueta: 'Usuario', ayuda: 'Por ejemplo: usuario_operador', autocomplete: 'username', valor: op.usuarioPrevio ?? '', requerido: true });
  const verClave = h('button', { type: 'button', class: 'btn-icono', 'aria-label': 'Mostrar contraseña', 'aria-pressed': 'false' }, icono('ojo'));
  const clave = campoTexto({ id: 'contrasena', etiqueta: 'Contraseña', ayuda: 'Distingue mayúsculas y minúsculas.', tipo: 'password', autocomplete: 'current-password', requerido: true, extra: verClave });
  const mayus = h('p', { class: 'campo-aviso', hidden: true, text: '⚠ Bloq Mayús está activado' });
  const zonaAviso = h('div', { class: 'zona-aviso', 'aria-live': 'polite' });

  verClave.addEventListener('click', () => {
    const ver = clave.input.type === 'password';
    clave.input.type = ver ? 'text' : 'password';
    verClave.setAttribute('aria-pressed', String(ver));
    verClave.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
    verClave.replaceChildren(icono(ver ? 'ojoCerrado' : 'ojo'));
  });
  clave.input.addEventListener('keyup', (e) => { mayus.hidden = !e.getModifierState?.('CapsLock'); });
  usuario.input.addEventListener('input', () => {
    const limpio = usuario.input.value.replace(/\s/g, '');
    if (limpio !== usuario.input.value) usuario.input.value = limpio; // depura también lo pegado
    usuario.error(null);
  });
  clave.input.addEventListener('input', () => clave.error(null));

  const entrar = boton('Ingresar', { tipo: 'submit', bloque: true });
  const cancelar = op.modal ? boton('Cancelar y salir', { variante: 'secundario', bloque: true, onClick: () => { control?.abort(); op.alCancelar?.(); } }) : null;

  if (op.aviso) zonaAviso.append(aviso({ tipo: 'advertencia', texto: op.aviso }));

  const formulario = h('form', { class: 'login-form', novalidate: true, on: { submit: enviar } },
    h('h1', { id: 'titulo-login', text: op.modal ? 'Vuelva a iniciar sesión' : 'Iniciar sesión' }),
    h('p', { class: 'texto-secundario', text: 'Use su cuenta de operador para registrar ventas.' }),
    zonaAviso, usuario.contenedor, clave.contenedor, mayus, entrar, cancelar,
    h('p', { class: 'login-pie', text: 'Conexión a través de NGINX · la sesión se guarda solo en memoria.' }));

  async function enviar(ev) {
    ev.preventDefault();
    if (enCurso) return; // evita el doble envío
    const u = usuario.input.value.trim();
    const c = clave.input.value;
    usuario.error(u ? null : 'Escriba su usuario.');
    clave.error(c ? null : 'Escriba su contraseña.');
    if (!u) return usuario.input.focus();
    if (!c) return clave.input.focus();

    enCurso = true;
    zonaAviso.replaceChildren();
    actualizarBoton(true);
    clave.input.value = ''; // la contraseña no permanece en el campo
    control = new AbortController();
    const r = await iniciarSesion(u, c, control.signal);
    enCurso = false;
    actualizarBoton(false);

    if (r.ok) {
      anunciar(`Sesión iniciada como ${u}`);
      op.alEntrar();
      return;
    }
    if (r.error.tipo === 'Cancelado') return;
    zonaAviso.append(aviso({
      tipo: 'error', titulo: r.error.titulo, texto: r.error.mensaje, error: r.error,
      acciones: r.error.recuperable ? [boton('Reintentar', { variante: 'secundario', ico: 'recargar', onClick: () => { clave.input.focus(); } })] : []
    }));
    if (r.error.tipo === 'NoAutenticado') clave.error('Verifique el usuario y la contraseña.');
    clave.input.focus();
  }

  function actualizarBoton(cargando) {
    botonCargando(entrar, cargando, cargando ? 'Verificando credenciales…' : 'Ingresar');
    usuario.input.disabled = cargando;
    clave.input.disabled = cargando;
  }

  const marca = h('div', { class: 'login-marca' },
    h('div', { class: 'logo-grande' }, icono('auto')),
    h('p', { class: 'marca-nombre', text: 'AutoGestión' }),
    h('p', { class: 'marca-lema', text: 'Ventas móviles' }));

  const raiz = h('div', { class: `login ${op.modal ? 'login-modal' : ''}`, role: op.modal ? 'dialog' : null, 'aria-modal': op.modal ? 'true' : null, 'aria-labelledby': 'titulo-login' },
    marca, h('div', { class: 'login-tarjeta' }, formulario));

  raiz.enfocar = () => (usuario.input.value ? clave.input : usuario.input).focus();
  raiz.addEventListener('keydown', (e) => { if (e.key === 'Escape' && enCurso) control?.abort(); });
  return raiz;
}
