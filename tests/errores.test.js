import { describe, it, expect } from 'vitest';
import { leerError, separarErroresCampo, TipoError } from '../src/lib/errores.js';

// Cuerpos tomados de las muestras reales de la API.
describe('lector de errores', () => {
  it('404 de Java con problem+json', () => {
    const e = leerError(404, '{"detail":"El vehículo no existe","status":404,"title":"Not Found","codigo":"VEHICULO_NO_ENCONTRADO","traceId":"fa69"}');
    expect(e.tipo).toBe(TipoError.NoEncontrado);
    expect(e.mensaje).toBe('El vehículo no existe');
    expect(e.codigo).toBe('VEHICULO_NO_ENCONTRADO');
    expect(e.traceId).toBe('fa69');
  });
  it('401 del filtro de seguridad (sin detail ni codigo)', () => {
    const e = leerError(401, '{"title":"No autenticado","status":401}');
    expect(e.tipo).toBe(TipoError.NoAutenticado);
    expect(e.mensaje).toMatch(/sesión venció/);
    expect(e.codigo).toBeNull();
  });
  it('403 de rol insuficiente', () => {
    expect(leerError(403, '{"title":"Sin permiso","status":403}').mensaje).toBe('Su rol no permite esta acción.');
  });
  it('login inválido', () => {
    const e = leerError(400, '{"error":"invalid_grant"}', { esLogin: true });
    expect(e.mensaje).toBe('Usuario o contraseña incorrectos.');
  });
  it('409 CLAVE_REUTILIZADA con mensaje en español', () => {
    const e = leerError(409, '{"title":"CLAVE_REUTILIZADA","status":409,"detail":"Idempotency key reused","codigo":"CLAVE_REUTILIZADA"}');
    expect(e.mensaje).toBe('Esta operación ya se usó con otros datos. Inicie una nueva operación.');
  });
  it('VENTA_RECHAZADA usa el detail del servidor', () => {
    const e = leerError(409, '{"status":409,"detail":"Vehículo inexistente o no disponible","codigo":"VENTA_RECHAZADA"}');
    expect(e.mensaje).toBe('Vehículo inexistente o no disponible');
  });
  it('502 de NGINX con HTML', () => {
    const e = leerError(502, '<html><body>502 Bad Gateway</body></html>');
    expect(e.tipo).toBe(TipoError.ServicioNoDisponible);
    expect(e.recuperable).toBe(true);
  });
  it('422 de FastAPI separa campos sin el prefijo body.', () => {
    const r = separarErroresCampo('body.documento: String should have at least 3 characters; body.nombre: String should have at least 2 characters');
    expect(Object.keys(r)).toEqual(['documento', 'nombre']);
  });
});
