import assert from 'node:assert/strict';
import { filtrarEntregables, reasignarActividad, reasignarEntregable } from '../src/modules/tym/responsables';
import { normalizarEstadosPadres } from '../src/modules/tym/visibilidad';
import type { EntregableTym, PlanTym } from '../src/modules/tym/tipos';

const ids = (es: EntregableTym[]) => es.map(e => e.id);

// ── Bug 2: reasignar un entregable arrastra a sus hijos y lo saca de Tareas
//    Activas del responsable anterior ───────────────────────────────────────
const arbol = (): EntregableTym[] => [{
  id: 'e', label: 'E', responsableId: 'ana', estado: 'in-progress', activities: [
    { id: 'a1', label: 'A1', responsableId: 'ana', etapas: [
      { id: 's1', label: 'S1', peso: 50, estado: 'in-progress', responsableId: 'ana' },
      { id: 's2', label: 'S2', peso: 50, estado: 'backlog', responsableId: 'carla' },  // asignada a un tercero
    ] },
    { id: 'a2', label: 'A2', responsableId: 'bruno', etapas: [                            // actividad de otro
      { id: 's3', label: 'S3', peso: 100, estado: 'backlog', responsableId: 'bruno' },
    ] },
  ],
}];

// Antes de reasignar: aparece para Ana (responsable del entregable y de a1/s1).
assert.deepEqual(ids(filtrarEntregables(arbol(), 'ana')), ['e'], 'Parte: el entregable es de Ana');

const reasignado = arbol().map(e => reasignarEntregable(e, 'diego'));
// El entregable y lo que era de Ana pasan a Diego; lo de terceros se respeta.
assert.equal(reasignado[0].responsableId, 'diego');
assert.equal(reasignado[0].activities[0].responsableId, 'diego', 'a1 (era de Ana) pasa a Diego');
assert.equal(reasignado[0].activities[0].etapas![0].responsableId, 'diego', 's1 (era de Ana) pasa a Diego');
assert.equal(reasignado[0].activities[0].etapas![1].responsableId, 'carla', 's2 (de Carla) se respeta');
assert.equal(reasignado[0].activities[1].responsableId, 'bruno', 'a2 (de Bruno) se respeta');

// Ya NO aparece en Tareas Activas de Ana, y SÍ en las de Diego.
assert.deepEqual(ids(filtrarEntregables(reasignado, 'ana')), [], 'Bug 2: ya no sale en Tareas Activas del anterior');
assert.deepEqual(ids(filtrarEntregables(reasignado, 'diego')), ['e'], 'Sale en las del nuevo responsable');
// Carla y Bruno conservan su trabajo dentro del entregable.
assert.deepEqual(ids(filtrarEntregables(reasignado, 'carla')), ['e'], 'El tercero con una etapa sigue viéndolo');
assert.deepEqual(ids(filtrarEntregables(reasignado, 'bruno')), ['e'], 'El dueño de otra actividad sigue viéndolo');

// Reasignar una actividad arrastra solo sus etapas que eran suyas.
const actReasignada = reasignarActividad(arbol()[0].activities[0], 'elena');
assert.equal(actReasignada.responsableId, 'elena');
assert.equal(actReasignada.etapas![0].responsableId, 'elena', 's1 (era de Ana) pasa a Elena');
assert.equal(actReasignada.etapas![1].responsableId, 'carla', 's2 (de Carla) se respeta');

// ── Bug 1: un entregable finalizado con trabajo activo REABRE a En proceso ───
const plan: PlanTym = {
  projectId: 'P', bloques: [], historial: {},
  tareas: [
    { id: 'a1', nombre: 'A1', bloque: '', estado: 'in-progress', pct: 0, creada: '2026-01-01' },
    { id: 'a2', nombre: 'A2', bloque: '', estado: 'done', pct: 100, creada: '2026-01-01' },
  ],
};
const entregableFinalizado: EntregableTym[] = [{
  id: 'e', label: 'E', responsableId: 'ana', estado: 'done', activities: [
    { id: 'a1', label: 'A1', responsableId: 'ana', etapas: [{ id: 's', label: 'S', peso: 100, estado: 'in-progress', responsableId: 'ana' }] },
    { id: 'a2', label: 'A2', responsableId: 'ana', etapas: [{ id: 'sd', label: 'SD', peso: 100, estado: 'done', responsableId: 'ana' }] },
  ],
}];
const norm = normalizarEstadosPadres(entregableFinalizado, plan);
assert.equal(norm.plan.tareas.find(t => t.id === 'a1')!.estado, 'in-progress', 'La actividad con etapa activa queda En proceso');
assert.equal(norm.plan.tareas.find(t => t.id === 'a2')!.estado, 'done', 'La actividad cerrada permanece Finalizada');
assert.equal(norm.entregables[0].estado, 'in-progress', 'Bug 1: el entregable finalizado reabre a En proceso por la actividad activa');

console.log('OK: Bug 2 (cascada de reasignación + filtro) y Bug 1 (reapertura del entregable) corregidos');
