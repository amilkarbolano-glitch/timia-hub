import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser } from '../src/lib/adminStore';
import type { EntregableTym, PlanTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Node', 'Element',
  'localStorage', 'MouseEvent', 'Event', 'navigator', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'DOMParser']) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? w : ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(key)
      ? Reflect.get(w, key).bind(w) : Reflect.get(w, key), configurable: true, writable: true,
  });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';
const usuario = (id: string, role: AdminUser['role'] = 'developer'): AdminUser => ({
  id, name: id, email: `${id}@example.test`, role, projectIds: ['VISIBLE'], active: true,
  initials: id, avatarColor: '#0d9488',
});
const ana = usuario('ana'), bob = usuario('bob'), lt = usuario('lt', 'tech_lead');
const equipo = [ana, bob];
w.localStorage.setItem('timia_admin_users', JSON.stringify([...equipo, lt]));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([{ id: 'VISIBLE', name: 'Visible T&M', tipo: 'tym', active: true }]));
const estructura: EntregableTym[] = [
  { id: 'e', label: 'Entrega', responsableId: 'ana', estado: 'in-progress', activities: [
    { id: 'a', label: 'Actividad', responsableId: 'ana', etapas: [
      { id: 's', label: 'Pendiente', responsableId: 'ana', peso: 40, inicio: '2026-01-01', estado: 'review',
        tipoIncidencia: 'bloqueante', alerta: 'Pendiente de acceso', estadoDesde: '2026-01-01T00:00:00.000Z' },
      { id: 'done', label: 'Terminada', responsableId: 'bob', peso: 60, inicio: '2026-01-01', estado: 'done',
        fin: '2026-11-10', justificacionCierreHtml: '<p>Verificada</p>' },
    ] },
    { id: 'a2', label: 'Vacia', responsableId: 'ana', etapas: [] },
  ] },
  { id: 'empty', label: 'Vacio', responsableId: 'ana', estado: 'backlog', activities: [] },
];
const plan: PlanTym = {
  projectId: 'VISIBLE', bloques: ['Entrega'], historial: { a: [{ fecha: '2026-11-01', de: 50, a: 100, quien: 'ana' }] },
  tareas: ['a', 'a2'].map(id => ({
    id, nombre: id === 'a' ? 'Actividad' : 'Vacia', bloque: 'Entrega', estado: 'in-progress', pct: 100,
    responsable: 'ana', creada: '2026-01-01',
  })),
};
const reset = () => {
  w.localStorage.setItem('timia_plan_configs', JSON.stringify({ VISIBLE: { projectId: 'VISIBLE', entregables: estructura } }));
  w.localStorage.setItem('timia_tym_planes', JSON.stringify({ VISIBLE: plan }));
  w.localStorage.setItem('timia_kanban_tasks', '[]');
};
reset();
const { guardarEstructura, guardarPlan, leerEstructura, leerPlan } = await import('../src/modules/tym/almacen');
const { estadoDerivado, estructuraVisible, normalizarEstadosPadres } = await import('../src/modules/tym/visibilidad');
const { resumenSeguimiento } = await import('../src/modules/tym/etapas');
const { seleccionarHistoricoTym } = await import('../src/modules/tym/reporteTym');
const { seleccionarCorreoTym } = await import('../src/modules/tym/correoTym');
const { resumenesDashboardTym } = await import('../src/modules/tym/resumenDashboard');
const { sincronizarTableroTym, reconciliarProyectoTym, guardarDesdeTableroTym, disponibilidadTym, puedeMoverTym } = await import('../src/modules/tym/tablero');
const { adminStore } = await import('../src/lib/adminStore');
const tree = () => leerEstructura(leerPlan('VISIBLE')).entregables;
const card = (id: string) => {
  const found = adminStore.getKanbanTasks().find(t => t.tym?.nodoId === id);
  assert.ok(found, id); return found;
};
const snapshot = () => JSON.stringify([w.localStorage.getItem('timia_plan_configs'), w.localStorage.getItem('timia_tym_planes')]);
const ids = (ramas: EntregableTym[]) => ramas.flatMap(e => e.activities).flatMap(a => a.etapas ?? []).map(et => et.id);
assert.deepEqual(ids(estructuraVisible(estructura)), ['s', 'done'], 'Ausencia de bandera equivale a visible');
assert.equal(estadoDerivado('backlog', ['done']), 'backlog', 'Sin hijos operativos conserva estado');
assert.equal(estadoDerivado('done', ['done', 'done']), 'done', 'Todo finalizado conserva el cierre manual');
assert.equal(estadoDerivado('in-progress', ['done']), 'in-progress', 'Cerrar la última etapa no finaliza al padre (cierre manual)');
// Bug 1: un padre marcado 'done' al que le llega trabajo activo REABRE a En proceso.
assert.equal(estadoDerivado('done', ['in-progress']), 'in-progress', 'Entregable finalizado reabre si tiene trabajo activo');
assert.equal(estadoDerivado('done', ['in-progress'], false), 'done', 'La actividad conserva su cierre manual aunque le llegue una etapa activa');
assert.equal(estadoDerivado('done', ['in-progress', 'done']), 'in-progress', 'Entregable finalizado con una actividad activa y otra cerrada: En proceso');
assert.equal(estadoDerivado('backlog', ['review', 'done']), 'review', 'Finalizados no impiden todos en Revisión');
assert.equal(estadoDerivado('review', ['review', 'in-progress']), 'in-progress', 'En Progreso domina');
// Regla 1: Revisión + Backlog (mezcla de activos) → En proceso.
assert.equal(estadoDerivado('backlog', ['review', 'backlog']), 'in-progress', 'Mezcla Revisión + Backlog es En proceso');
assert.equal(estadoDerivado('backlog', ['backlog']), 'backlog', 'Una sola etapa en Backlog mantiene Backlog');
assert.equal(estadoDerivado('backlog', ['backlog', 'backlog']), 'backlog', 'Todas en Backlog mantiene Backlog');
const derivados = normalizarEstadosPadres(estructura, plan);
assert.equal(derivados.plan.tareas[0].estado, 'review');
assert.equal(derivados.entregables[0].estado, 'in-progress', 'Otra actividad En Progreso domina el entregable');
let copia = tree();
Reflect.set(copia[0], 'visible', 'no');
assert.throws(() => guardarEstructura('VISIBLE', copia), /no válidos/);
const inicial = snapshot();
assert.throws(() => guardarPlan({ ...plan, tareas: plan.tareas.map(t => ({ ...t, estado: 'done' })) }), /etapa.*pendiente/);
assert.equal(snapshot(), inicial, '100% no sustituye etapas finalizadas');
copia = tree(); copia[0].estado = 'done';
assert.throws(() => guardarEstructura('VISIBLE', copia), /actividad.*pendiente/);
copia = tree(); copia[0].activities[0].visible = false;
assert.throws(() => guardarEstructura('VISIBLE', copia), /etapa.*pendiente/);
copia = tree(); copia[0].activities[0].etapas!.pop();
assert.throws(() => guardarEstructura('VISIBLE', copia), /solo lectura/);
copia = tree(); copia[0].activities[0].etapas![1].visible = false;
assert.throws(() => guardarEstructura('VISIBLE', copia), /solo lectura/, 'Done no permite ni ocultar');
copia = tree(); copia[0].activities[0].etapas!.shift();
assert.throws(() => guardarEstructura('VISIBLE', copia), /físicamente/);

sincronizarTableroTym(plan, tree());
const conEvidencia = { ...card('s'), links: [{ id: 'l', title: 'PR', url: 'https://example.test/pr' }] };
guardarDesdeTableroTym(ana, conEvidencia);
copia = tree();
const etapaOriginal = structuredClone(copia[0].activities[0].etapas![0]);
copia[0].activities[0].etapas![0].visible = false;
guardarEstructura('VISIBLE', copia);
reconciliarProyectoTym('VISIBLE');
assert.deepEqual(tree()[0].activities[0].etapas![0], { ...etapaOriginal, visible: false });
assert.deepEqual(card('s').links, conEvidencia.links, 'Ocultar conserva evidencia de tarjeta');
assert.equal(card('s').tym?.visible, false);
assert.equal(puedeMoverTym(ana, card('s')), false);
assert.match(disponibilidadTym(conEvidencia), /eliminado/);
assert.throws(() => guardarDesdeTableroTym(ana, conEvidencia), /eliminado/, 'Tarjeta obsoleta no elude visibilidad');
copia = tree(); copia[0].activities[0].etapas![0].visible = true;
assert.throws(() => guardarEstructura('VISIBLE', copia), /restaurar/);
const hist = seleccionarHistoricoTym(tree(), equipo, null, '2026-11-01', '2026-11-30', lt, 'VISIBLE');
assert.deepEqual(ids(hist.entregables), ['done']);
assert.equal(hist.grupos[0].entregables[0].activities[0].contexto.length, 0, 'Bloqueante oculto no amplía contexto');
assert.deepEqual(ids(seleccionarCorreoTym(tree(), equipo, null, '2026-11-01', '2026-11-30').entregables), ['done']);
assert.equal(resumenSeguimiento(tree(), new Date('2026-11-30')).bloqueantes.length, 0);
assert.equal(resumenSeguimiento(tree(), new Date('2026-11-30')).estancadas.length, 0);
assert.equal(resumenesDashboardTym(lt)[0].etapas, 1);
guardarPlan({ ...plan, tareas: plan.tareas.map(t => t.id === 'a' ? { ...t, estado: 'done' } : t) });
copia = tree(); copia[0].activities[0].visible = false;
guardarEstructura('VISIBLE', copia);
assert.deepEqual(tree()[0].activities[0].etapas![1], estructura[0].activities[0].etapas![1], 'Ocultar padre no modifica etapa finalizada');
assert.throws(() => guardarPlan({ ...leerPlan('VISIBLE'), tareas: plan.tareas }), /eliminada/);
copia = tree(); copia[0].visible = false;
assert.throws(() => guardarEstructura('VISIBLE', copia), /actividad.*pendiente/);
copia = tree(); copia[0].activities[1].visible = false;
guardarEstructura('VISIBLE', copia);
copia = tree(); copia[0].estado = 'done'; copia[1].estado = 'done';
guardarEstructura('VISIBLE', copia);
copia = tree(); copia[0].visible = false; copia[1].visible = false;
guardarEstructura('VISIBLE', copia);
reconciliarProyectoTym('VISIBLE');
assert.deepEqual(estructuraVisible(tree()), []);
assert.equal(resumenesDashboardTym(lt)[0].actividades, 0);
const ocultos = snapshot();
reconciliarProyectoTym('VISIBLE');
assert.equal(snapshot(), ocultos, 'Reconciliar no resucita ni reescribe ramas eliminadas');
assert.equal(tree()[0].activities.length, 2);
assert.equal(leerPlan('VISIBLE').historial.a.length, 1);
assert.deepEqual(card('s').links, conEvidencia.links);

reset();
sincronizarTableroTym(plan, tree());
const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const Detalle = (await import('../src/modules/tym/DetalleTym')).default;
const container = document.getElementById('root')!;
const root = createRoot(container);
function App() {
  const [actual, setActual] = React.useState(leerPlan('VISIBLE'));
  return <Detalle plan={actual} onGuardarPlan={p => { guardarPlan(p); setActual(p); }}
    equipo={equipo} personaId="ana" personal usuario={ana} onPendiente={() => {}}/>;
}
const select = (label: string) => {
  const el = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  assert.ok(el, label); return el;
};
async function click(label: string) {
  const el = Array.from(container.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  assert.ok(el, label);
  await act(async () => { el.click(); await new Promise(resolve => setTimeout(resolve, 20)); });
}
async function change(el: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
}
try {
  await act(async () => { root.render(<App/>); });
  await click('Desplegar actividad 1.1');
  await click('Ver detalle de la etapa 1.1.1');
  assert.ok(container.querySelector('[aria-label="Comentario T&M"]'), 'Activas comparte detalle interactivo');
  await click('Cerrar');
  await click('Reporte Histórico');
  await click('Ver detalle de la etapa Pendiente');
  assert.equal(!!container.querySelector('form'), false, 'Histórico abre el mismo detalle en solo lectura');
  await click('Cerrar');
  await click('Tareas Activas');
  assert.equal(!!container.querySelector('[aria-label="Eliminar actividad 1.1"]'), false, 'No muestra eliminar si hay etapas pendientes');
  assert.equal(!!container.querySelector('[aria-label="Finalizar de la actividad 1.1"]'), false, 'No muestra finalizar si hay etapas pendientes');
  assert.equal(!!container.querySelector('select[aria-label^="Responsable "]'), false, 'Developer no reasigna desde la jerarquía');
  await click('Actualizar avance de Actividad');
  assert.equal(container.querySelector('[aria-label="Estado actual de la actividad"]')?.textContent, 'En Progreso');
  assert.equal(!!container.querySelector('#tym-estado'), false, 'Actualizar avance no cambia el estado derivado');
  assert.equal(!!container.querySelector('#tym-resp2'), false, 'Developer no selecciona responsable al actualizar avance');
  assert.equal(container.querySelector('[aria-label="Responsable actual de la actividad"]')?.textContent, 'ana');
  await click('Cancelar');
  await click('Eliminar etapa 1.1.1');
  const antes = snapshot();
  assert.ok(container.querySelector('[role="dialog"]')?.textContent?.includes('¿Quieres eliminar Pendiente?'));
  assert.ok(!container.querySelector('[role="dialog"]')?.textContent?.includes('reportes'));
  const confirmarEliminar = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))
    .find(b => b.textContent?.trim() === 'Eliminar etapa')!;
  assert.ok(confirmarEliminar.classList.contains('bg-red-700'));
  assert.ok(confirmarEliminar.classList.contains('text-white'));
  assert.equal(confirmarEliminar.classList.contains('bg-white'), false, 'La variante destructiva no mezcla fondo blanco');
  assert.equal(confirmarEliminar.classList.contains('text-slate-700'), false, 'La variante destructiva no mezcla texto oscuro');
  await click('Cancelar');
  assert.equal(snapshot(), antes);
  await click('Eliminar etapa 1.1.1');
  await click('Eliminar etapa');
  assert.equal(tree()[0].activities[0].etapas![0].visible, false);
  assert.ok(container.textContent?.includes('suman 60%'), 'Peso total incluye la etapa de otro responsable pero no la eliminada');
  await click('Agregar etapa');
  assert.equal(select('Estado de la etapa en formulario').value, 'backlog');
  assert.equal(container.querySelector<HTMLInputElement>('[aria-label="Peso de la nueva etapa"]')!.value, '40');
  // tym.items.create_own/any desaparecieron: un developer ya puede crear a
  // nombre de otra persona, así que el selector de responsable sí aparece.
  assert.ok(container.querySelector('[aria-label="Responsable del nuevo elemento"]'), 'Developer puede crear para otros');
  // Antes el responsable salía fijo ("Responsable: ana") porque no se podía
  // elegir; ahora se elige, y el propio usuario viene preseleccionado.
  assert.equal(select('Responsable del nuevo elemento').value, 'ana');
  assert.ok(!container.textContent?.includes('Selecciona un estado'));
  await click('Cancelar');
  await click('Finalizar de la actividad 1.1');
  assert.equal(leerPlan('VISIBLE').tareas[0].estado, 'done');
  await click('Eliminar actividad 1.1');
  assert.ok(container.querySelector('[role="dialog"]')?.textContent?.includes('¿Quieres eliminar Actividad?'));
  await click('Eliminar actividad');
  assert.equal(tree()[0].activities[0].visible, false);
  assert.equal(!!container.querySelector('[aria-label="Actualizar avance de Actividad"]'), false);
  assert.equal(!!container.querySelector('[aria-label="Eliminar entregable 1"]'), false, 'Actividad vacía pendiente impide eliminar entregable');
  await click('Eliminar actividad 1.1');
  await click('Eliminar actividad');
  await click('Eliminar entregable 1');
  await click('Eliminar entregable');
  assert.equal(tree()[0].visible, false);
  assert.ok(!container.textContent?.includes('Pendiente de acceso'));
  console.log('OK: borrado lógico, confirmación, inmutabilidad, cierre jerárquico, pesos, reportes, tarjetas y Backlog');
} catch (error) {
  // Sin esto, una comprobación fallida muere en silencio. Y se imprime solo el
  // mensaje y la pila: si la aserción llevaba un nodo del DOM dentro, imprimir
  // el objeto recorre medio árbol y mata el proceso antes de decir nada.
  console.error(error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error));
  process.exit(1);
} finally {
  await act(async () => { root.unmount(); });
  dom.window.close();
}
