// El impacto de los bloqueantes se cuenta por calendario, no sumando tareas:
// dos tareas paradas los mismos diez días son diez días, no veinte. Petición de
// José, 2 de diciembre de 2026 ("32 días de holgura es escandaloso").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { diasBloqueados, ventanasDeBloqueo, etiquetaBloqueo } = await import('../src/lib/bloqueos');

// Sin festivos: así los números del guion son solo días de semana.
const SIN_FESTIVOS = new Set<string>();
// 2026-12-02 es miércoles; 05 viernes, 06 sábado, 07 domingo, 08 lunes.
const HOY = '2026-12-11';

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

bloque('Un bloqueante suelto');
ok('abierto y cerrado el mismo día hábil cuenta uno',
  () => assert.equal(diasBloqueados([{ startDate:'2026-12-02', endDate:'2026-12-02' }], SIN_FESTIVOS, HOY), 1));
ok('de miércoles a viernes cuenta tres, con los dos extremos dentro',
  () => assert.equal(diasBloqueados([{ startDate:'2026-12-02', endDate:'2026-12-04' }], SIN_FESTIVOS, HOY), 3));
ok('el fin de semana no cuenta',
  () => assert.equal(diasBloqueados([{ startDate:'2026-12-04', endDate:'2026-12-07' }], SIN_FESTIVOS, HOY), 2));
ok('un festivo tampoco', () => assert.equal(
  diasBloqueados([{ startDate:'2026-12-02', endDate:'2026-12-04' }], new Set(['2026-12-03']), HOY), 2));
ok('sin cerrar, cuenta hasta hoy',
  () => assert.equal(diasBloqueados([{ startDate:'2026-12-09' }], SIN_FESTIVOS, '2026-12-11'), 3));

bloque('Varios bloqueantes: se unen, no se suman');
const MISMA_VENTANA = [
  { startDate:'2026-11-16', endDate:'2026-11-27' },
  { startDate:'2026-11-16', endDate:'2026-11-27' },
];
ok('dos tareas paradas el mismo periodo cuentan una vez', () => {
  const unaSola = diasBloqueados([MISMA_VENTANA[0]], SIN_FESTIVOS, HOY);
  assert.equal(diasBloqueados(MISMA_VENTANA, SIN_FESTIVOS, HOY), unaSola);
  assert.equal(unaSola, 10);
});
ok('dos periodos que se solapan cuentan los días distintos', () => assert.equal(
  diasBloqueados([
    { startDate:'2026-11-16', endDate:'2026-11-20' },   // 5 días
    { startDate:'2026-11-18', endDate:'2026-11-24' },   // solapa 3, añade 2
  ], SIN_FESTIVOS, HOY), 7));
ok('dos periodos pegados se cuentan como uno continuo', () => assert.equal(
  diasBloqueados([
    { startDate:'2026-11-16', endDate:'2026-11-18' },
    { startDate:'2026-11-19', endDate:'2026-11-20' },
  ], SIN_FESTIVOS, HOY), 5));
ok('dos periodos separados sí se suman', () => assert.equal(
  diasBloqueados([
    { startDate:'2026-11-16', endDate:'2026-11-17' },
    { startDate:'2026-11-25', endDate:'2026-11-26' },
  ], SIN_FESTIVOS, HOY), 4));

bloque('Las ventanas que se enseñan');
ok('se unen las solapadas y queda una', () => {
  const v = ventanasDeBloqueo([
    { startDate:'2026-11-18', endDate:'2026-11-24' },
    { startDate:'2026-11-16', endDate:'2026-11-20' },
  ], HOY);
  assert.deepEqual(v, [{ desde:'2026-11-16', hasta:'2026-11-24' }]);
});
ok('las separadas quedan aparte y ordenadas', () => {
  const v = ventanasDeBloqueo([
    { startDate:'2026-11-25', endDate:'2026-11-26' },
    { startDate:'2026-11-16', endDate:'2026-11-17' },
  ], HOY);
  assert.equal(v.length, 2);
  assert.equal(v[0].desde, '2026-11-16');
});
ok('una ventana contenida en otra no alarga la grande', () => {
  const v = ventanasDeBloqueo([
    { startDate:'2026-11-16', endDate:'2026-11-30' },
    { startDate:'2026-11-18', endDate:'2026-11-20' },
  ], HOY);
  assert.deepEqual(v, [{ desde:'2026-11-16', hasta:'2026-11-30' }]);
});

bloque('Datos malos no rompen la cuenta');
ok('sin fecha de inicio se ignora',
  () => assert.equal(diasBloqueados([{ startDate:'' }], SIN_FESTIVOS, HOY), 0));
ok('una fecha que no es ISO se ignora',
  () => assert.equal(diasBloqueados([{ startDate:'02/12/2026' }], SIN_FESTIVOS, HOY), 0));
ok('un cierre anterior a la apertura se ignora, no cuenta al revés',
  () => assert.equal(diasBloqueados([{ startDate:'2026-12-04', endDate:'2026-12-01' }], SIN_FESTIVOS, HOY), 0));
ok('sin bloqueantes no hay impacto',
  () => assert.equal(diasBloqueados([], SIN_FESTIVOS, HOY), 0));

bloque('La etiqueta de la insignia');
ok('no se enseña nada si no hubo bloqueos', () => assert.equal(etiquetaBloqueo(0), undefined));
ok('un día va en singular', () => assert.equal(etiquetaBloqueo(1), '1 d bloqueado'));
ok('varios, en plural', () => assert.equal(etiquetaBloqueo(10), '10 d bloqueados'));

bloque('La pantalla ya no habla de holgura');
const plan = readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8');
ok('no queda ninguna insignia de holgura', () => assert.ok(!/d con holgura/.test(plan)));
ok('la insignia usa los días bloqueados de verdad',
  () => assert.ok(plan.includes('etiquetaBloqueo(changeSummary.diasBloqueo)')));
ok('y la de la fase también',
  () => assert.ok(plan.includes('etiquetaBloqueo(diasBloqueoFase)')));
ok('la tira de resumen dice los mismos días que la insignia, no la suma por tarea', () => {
  assert.ok(/\{changeSummary\.diasBloqueo\} d hábil/.test(plan));
  assert.ok(!/\+\{changeSummary\.blockTotal\} d hábil/.test(plan), 'la tira volvió a la suma por tarea');
});

bloque('El Gantt que se exporta lleva sus divisiones');
const deck = readFileSync('src/lib/deckSeguimiento.ts', 'utf8');
const cuerpo = deck.slice(deck.indexOf('la rejilla de semanas'), deck.indexOf('la línea de hoy'));
ok('el sombreado de las filas se pinta antes que la rejilla', () => {
  const sombreado = cuerpo.indexOf("fill: { color: HUMO }, line: { color: HUMO, width: 0 }");
  const verticales = cuerpo.indexOf('la rejilla, encima del sombreado');
  assert.ok(sombreado > 0 && verticales > sombreado, 'la rejilla tiene que ir después');
});
ok('hay una línea bajo cada fila, no solo bajo la primera',
  () => assert.ok(/for \(let i = 0; i < n - 1; i\+\+\)/.test(cuerpo)));
ok('y las verticales siguen cubriendo todo el cuerpo',
  () => assert.ok(cuerpo.includes('y: Y_TABLA + ALTO_CAB, w: 0, h: altoCuerpo')));

console.log(fallas ? `\n${fallas} fallas` : '\nbloqueos OK');
process.exit(fallas ? 1 : 0);
