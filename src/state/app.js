// Estado global de la aplicación (no sensible).
export const app = {
  /** Modo evidencia: solo con ?evidencia=1 en la URL. */
  evidencia: new URLSearchParams(location.search).get('evidencia') === '1',
  enLinea: navigator.onLine
};
