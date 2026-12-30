import assert from 'node:assert/strict';
import { desdeSinCambio, tiempoEnEstado, ultimoSeguimiento } from '../src/modules/tym/etapas';
import type { EtapaTym } from '../src/modules/tym/tipos';

const et = (patch: Partial<EtapaTym> = {}): EtapaTym =>
  ({ id: 'x', label: 'x', peso: 0, estado: 'in-progress', ...patch });

const ahora = new Date('2026-12-30T12:00:00.000Z');
const D = 86400000;

// Sin estadoDesde no hay medición.
assert.equal(tiempoEnEstado(et(), ahora), null, 'Sin historial de estado → null');
assert.equal(desdeSinCambio(et()), null);

// Con estadoDesde, mide desde ahí.
const base = et({ estadoDesde: '2026-12-20T12:00:00.000Z' });   // 10 días
assert.equal(Math.round((tiempoEnEstado(base, ahora) ?? 0) / D), 10, 'Diez días desde el último cambio de estado');

// Una justificación posterior reinicia el conteo: mide desde la justificación.
const conJustificacion = et({
  estadoDesde: '2026-12-20T12:00:00.000Z',
  seguimientos: [
    { fecha: '2026-12-22T12:00:00.000Z', texto: 'sigue pendiente proveedor' },
    { fecha: '2026-12-28T12:00:00.000Z', texto: 'reunión agendada' },
  ],
});
assert.equal(Math.round((tiempoEnEstado(conJustificacion, ahora) ?? 0) / D), 2, 'Se cuenta desde la justificación más reciente (28 dic), no desde el estado (20 dic)');
assert.equal(new Date(desdeSinCambio(conJustificacion)!).toISOString(), '2026-12-28T12:00:00.000Z');

// Una justificación anterior al cambio de estado no retrocede el conteo.
const vieja = et({
  estadoDesde: '2026-12-26T12:00:00.000Z',
  seguimientos: [{ fecha: '2026-12-20T12:00:00.000Z', texto: 'nota vieja' }],
});
assert.equal(Math.round((tiempoEnEstado(vieja, ahora) ?? 0) / D), 4, 'Gana el estado (26 dic) sobre una justificación anterior (20 dic)');

// ultimoSeguimiento devuelve la más reciente, sin importar el orden.
assert.equal(ultimoSeguimiento(et()), null);
assert.equal(ultimoSeguimiento(conJustificacion)?.texto, 'reunión agendada');
const desordenado = et({ seguimientos: [
  { fecha: '2026-12-10T00:00:00.000Z', texto: 'a' },
  { fecha: '2026-12-29T00:00:00.000Z', texto: 'b' },
  { fecha: '2026-12-15T00:00:00.000Z', texto: 'c' },
] });
assert.equal(ultimoSeguimiento(desordenado)?.texto, 'b', 'La más reciente aunque llegue desordenada');

// Fechas corruptas en seguimientos no rompen la medición.
const corrupta = et({ estadoDesde: '2026-12-25T12:00:00.000Z', seguimientos: [{ fecha: 'no-es-fecha', texto: 'x' }] });
assert.equal(Math.round((tiempoEnEstado(corrupta, ahora) ?? 0) / D), 5, 'Ignora una fecha inválida y usa el estado');

console.log('OK: sin-cambio con justificación — reinicio del conteo, última justificación y fechas corruptas');
