// El resumen del dashboard y la cabecera del plan tienen que decir el mismo
// número. José vio 29% real / 43% esperado (-14.1) en el resumen del mismo plan
// que en su pantalla decía 47.4 / 46.5 (+0.9). Reportado el 2 de diciembre.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { realPlan, factorGlobal } = await import('../src/lib/avance');
type AvanceFase = Parameters<typeof realPlan>[0][number];

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

// Una fase con actividades de muy distinto tamaño: es donde las dos formas de
// medir se separan. La corta está al 100% y la larga sin empezar.
const FASES = [{
  id: 'f1', label: 'I',
  activities: [
    { weeks: [1], startWeek: 1, endWeek: 1, pct: 100 },
    { weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9], startWeek: 1, endWeek: 9, pct: 0 },
  ],
}] as AvanceFase[];

bloque('Medir por casillas no es medir por actividad');
ok('la media simple diría 50%: una actividad, un voto', () => {
  const acts = FASES.flatMap(f => f.activities);
  assert.equal(acts.reduce((s, a) => s + (a.pct ?? 0), 0) / acts.length, 50);
});
ok('por casillas son 10: una casilla de diez', () => {
  assert.equal(parseFloat(realPlan(FASES, 'actividad-semana').toFixed(1)), 10);
});
ok('y las dos formas no coinciden, por eso importa cuál se usa', () => {
  assert.notEqual(parseFloat(realPlan(FASES, 'actividad-semana').toFixed(1)), 50);
});
ok('el factor global reparte 100 entre todas las casillas',
  () => assert.equal(parseFloat((factorGlobal(FASES) * 10).toFixed(4)), 100));
ok('un plan terminado da 100 por las dos vías',
  () => assert.equal(parseFloat(realPlan(
    [{ ...FASES[0], activities: FASES[0].activities.map(a => ({ ...a, pct: 100 })) }],
    'actividad-semana').toFixed(1)), 100));
ok('un plan sin empezar da 0',
  () => assert.equal(realPlan([{ ...FASES[0], activities: FASES[0].activities.map(a => ({ ...a, pct: 0 })) }],
    'actividad-semana'), 0));

bloque('El resumen usa la misma vara que el plan');
const plan = readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8');
const resumen = plan.slice(plan.indexOf('export function getPlanSummaries'),
                           plan.indexOf('// ─── Detalle para el standup'));
ok('el resumen sale de kpisDelPlan, el mismo cálculo de la cabecera',
  () => assert.ok(resumen.includes('kpisDelPlan(p,')));
ok('el real es el de la cabecera', () => assert.ok(resumen.includes('real: kpis.real')));
ok('y el esperado es el de la línea base, no el replanificado', () => {
  assert.ok(resumen.includes('exp: kpis.esperadoBase'));
  assert.ok(!/exp: se\b/.test(resumen), 'volvió el esperado replanificado');
});
ok('ya no promedia los % de actividad', () => {
  assert.ok(!/real: n \? sr \/ n : 0/.test(resumen), 'volvió la media simple');
  assert.ok(!/sr \+= pct/.test(resumen), 'quedó el acumulador de la media simple');
});
ok('la cabecera del plan sigue midiendo por casillas',
  () => assert.ok(plan.includes("realPlan(fases, 'actividad-semana')")));

bloque('El % de una actividad se resuelve igual en los dos sitios');
const pure = plan.slice(plan.indexOf('function purePct('), plan.indexOf('export interface PlanSummary'));
ok('el % puesto a mano manda sobre el de las subtareas, como en el plan', () => {
  const manual = pure.indexOf('if (pcts[k] !== undefined) return pcts[k];');
  const etapas = pure.indexOf('if (act.etapas?.length)');
  assert.ok(manual > 0 && manual < etapas, 'el override tiene que mirarse primero');
});

console.log(fallas ? `\n${fallas} fallas` : '\nresumen OK');
process.exit(fallas ? 1 : 0);
