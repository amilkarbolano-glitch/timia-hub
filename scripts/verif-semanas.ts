// Un plan cuadrado a 6 semanas no puede salir con fases de 14. Las casillas que
// quedan más allá del cronograma no se ven en la matriz —solo dibuja tantas
// columnas como semanas— pero el Plan de Trabajo sí las lee. Lo reportó Juan el
// 2 de diciembre de 2026 sobre RDA---COMP.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { recortarActividad, recortarEntregables, casillasFuera, ultimaSemanaMarcada } =
  await import('../src/lib/planSemanas');
const { marcasFase, factorFase } = await import('../src/lib/avance');

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

const act = (weeks: number[]) => ({ startWeek: weeks[0], endWeek: weeks[weeks.length - 1], weeks });

bloque('Qué queda fuera del cronograma');
ok('una actividad dentro no deja nada fuera',
  () => assert.deepEqual(casillasFuera(act([1, 2, 3]), 6), []));
ok('las casillas pasadas la última semana sí',
  () => assert.deepEqual(casillasFuera(act([5, 6, 7, 8]), 6), [7, 8]));
ok('un rango continuo sin `weeks` también se mira',
  () => assert.deepEqual(casillasFuera({ startWeek: 5, endWeek: 9 }, 6), [7, 8, 9]));
ok('la última semana marcada de todo el cronograma', () => assert.equal(
  ultimaSemanaMarcada([{ activities: [act([1, 2]), act([3, 14])] }, { activities: [act([4])] }]), 14));

bloque('El recorte de una actividad');
ok('se queda con lo que cabe', () => {
  const r = recortarActividad(act([4, 5, 6, 7, 8]), 6);
  assert.deepEqual(r.weeks, [4, 5, 6]);
  assert.equal(r.startWeek, 4); assert.equal(r.endWeek, 6);
});
ok('lo que ya cabía no se toca', () => {
  const r = recortarActividad(act([2, 3]), 6);
  assert.deepEqual(r.weeks, [2, 3]);
});
ok('una actividad entera fuera no se borra: se trae a la última semana', () => {
  const r = recortarActividad(act([9, 10]), 6);
  assert.deepEqual(r.weeks, [6]);
  assert.equal(r.startWeek, 6); assert.equal(r.endWeek, 6);
});
ok('los tramos discontinuos conservan los huecos de dentro', () => {
  const r = recortarActividad(act([1, 2, 5, 9]), 6);
  assert.deepEqual(r.weeks, [1, 2, 5]);
});
ok('el resto de campos de la actividad sobrevive', () => {
  const r = recortarActividad({ ...act([1, 9]), label: 'Pruebas', resp: 'bbva' } as never, 6) as never as
    { label: string; resp: string };
  assert.equal(r.label, 'Pruebas'); assert.equal(r.resp, 'bbva');
});

bloque('El recorte de todo el cronograma');
const CASO_JUAN = [
  { activities: [act([1]), act([1, 2]), act([3]), act([6])] },                    // fase I: cabe
  { activities: [act([1, 2, 3, 4, 5, 6, 7, 8, 9]), act([2, 3, 10]), act([4])] },  // fase II: se sale
];
ok('cuenta las actividades y las casillas que se van', () => {
  const r = recortarEntregables(CASO_JUAN, 6);
  assert.equal(r.actividades, 2);
  assert.equal(r.casillas, 4);        // 7, 8, 9 de la primera y 10 de la segunda
});
ok('después del recorte nada pasa de la última semana',
  () => assert.equal(ultimaSemanaMarcada(recortarEntregables(CASO_JUAN, 6).entregables), 6));
ok('no toca las fases que ya cabían', () => {
  const r = recortarEntregables(CASO_JUAN, 6);
  assert.deepEqual(r.entregables[0], CASO_JUAN[0]);
});
ok('no muta el original',
  () => { recortarEntregables(CASO_JUAN, 6); assert.equal(ultimaSemanaMarcada(CASO_JUAN), 10); });
ok('un cronograma que ya cabe no reporta nada', () => {
  const r = recortarEntregables([CASO_JUAN[0]], 6);
  assert.equal(r.casillas, 0); assert.equal(r.actividades, 0);
});

bloque('Por qué importa: el factor de la fase');
ok('el factor se repartía entre casillas que el plan no tiene', () => {
  const faseFuera = { id: 'f', label: 'II', activities: CASO_JUAN[1].activities };
  const faseDentro = { id: 'f', label: 'II', activities: recortarEntregables(CASO_JUAN, 6).entregables[1].activities };
  assert.equal(marcasFase(faseFuera), 13);
  assert.equal(marcasFase(faseDentro), 9);
  assert.notEqual(factorFase(faseFuera).toFixed(4), factorFase(faseDentro).toFixed(4));
});

bloque('Dónde se aplica');
const est = readFileSync('src/components/Estimaciones.tsx', 'utf8');
ok('al cambiar las semanas se recorta y se avisa antes', () => {
  const campo = est.slice(est.indexOf('const weeks = Math.max(4, Math.min(52'));
  assert.ok(campo.includes('recortarEntregables(currentConfig.entregables, weeks)'));
  assert.ok(campo.slice(0, 1200).includes('confirm('), 'el recorte es destructivo: hay que preguntar');
});
ok('generar el plan recorta aunque el config viniera torcido', () => {
  const gen = est.slice(est.indexOf('function generatePlan()'), est.indexOf('function updateEntregable'));
  assert.ok(gen.includes('recortarEntregables(currentConfig.entregables, currentConfig.totalWeeks)'));
  assert.ok(gen.includes('entregables: recorte.entregables'), 'hay que guardar lo recortado');
});
ok('la matriz avisa de las casillas que no dibuja',
  () => assert.ok(readFileSync('src/components/MatrizCronograma.tsx', 'utf8')
    .includes('casilla{desbordadas !== 1')));
ok('y el plan avisa en la fase desbordada',
  () => assert.ok(readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8')
    .includes('faseDesbordada &&')));

console.log(fallas ? `\n${fallas} fallas` : '\nsemanas OK');
process.exit(fallas ? 1 : 0);
