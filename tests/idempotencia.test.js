import { describe, it, expect } from 'vitest';
import { crearGestorClaves, esClaveValida, nuevaClave } from '../src/lib/idempotencia.js';

describe('Idempotency-Key', () => {
  it('genera claves con el formato que acepta el servidor', () => {
    for (let i = 0; i < 50; i++) expect(esClaveValida(nuevaClave())).toBe(true);
  });
  it('reutiliza la misma clave mientras no cambie el par vehículo-comprador', () => {
    const g = crearGestorClaves();
    const a = g.obtener(102, 42);
    expect(g.obtener(102, 42)).toBe(a); // reintento: misma clave
  });
  it('cambia la clave si cambia el vehículo o el comprador', () => {
    const g = crearGestorClaves();
    const a = g.obtener(102, 42);
    expect(g.obtener(103, 42)).not.toBe(a);
  });
  it('tras un resultado definitivo la siguiente venta usa otra clave y guarda la anterior', () => {
    const g = crearGestorClaves();
    const a = g.obtener(102, 42);
    g.cerrar();
    expect(g.obtener(102, 42)).not.toBe(a);
    expect(g.anterior().clave).toBe(a);
  });
  it('rechaza formatos inválidos', () => {
    expect(esClaveValida('corta')).toBe(false);
    expect(esClaveValida('con espacio 123')).toBe(false);
    expect(esClaveValida('a'.repeat(101))).toBe(false);
  });
});
