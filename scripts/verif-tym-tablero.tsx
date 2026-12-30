import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser, KanbanTask } from '../src/lib/adminStore';
import type { EstructuraTym, PlanTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Node', 'Element',
  'localStorage', 'MouseEvent', 'Event', 'navigator', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'DOMParser']) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? w : typeof Reflect.get(w, key) === 'function' && ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(key)
      ? Reflect.get(w, key).bind(w) : Reflect.get(w, key), configurable: true, writable: true,
  });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';
const usuario = (id: string, role: AdminUser['role'] = 'developer'): AdminUser => ({
  id, name: id.toUpperCase(), email: `${id}@example.test`, role, projectIds: ['OPEN', 'CLOSED'], active: true, initials: id, avatarColor: '#0d9488',
});
const ana = usuario('ana');
const bob = usuario('bob');
const pm = usuario('pm', 'pm');
const lt = usuario('lt', 'tech_lead');
w.localStorage.setItem('timia_admin_users', JSON.stringify([ana, bob, pm, lt]));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([
  { id: 'OPEN', name: 'Proyecto abierto', client: 'Demo', tipo: 'tym', active: true, color: '#0d9488' },
  { id: 'CLOSED', name: 'Proyecto cerrado', client: 'Demo', tipo: 'cerrado', active: true, color: '#475569' },
]));
const legacy = ['en-curso', 'en-espera', 'finalizada', 'no-se-requiere'];
w.localStorage.setItem('timia_tym_planes', JSON.stringify({ OPEN: {
  projectId: 'OPEN', bloques: [], tareas: legacy.map((estado, i) => ({
    id: `a${i}`, nombre: `Actividad ${i}`, bloque: 'Entrega', estado, pct: 25 + i,
    responsable: 'ANA', creada: '2026-01-01',
  })), historial: { a0: [{ fecha: '2026-01-02', de: 0, a: 25, quien: 'ANA', nota: 'Conservar' }] },
} }));
const estructura: EstructuraTym = { projectId: 'OPEN', entregables: [
  { id: 'e', label: 'Entrega', descripcion: 'Subtítulo T&M', notas: 'Notas locales', responsableId: 'ana', activities: legacy.map((_, i) => ({
    id: `a${i}`, label: `Actividad ${i}`, responsableId: 'ana', etapas: i ? [] : [
      { id: 's', label: 'Etapa propia', peso: 50, responsableId: 'ana', creada: '2026-01-01T10:00:00.000Z', alerta: 'Pendiente de validación' },
      { id: 'foreign', label: 'Etapa ajena', peso: 50, responsableId: 'bob' },
    ],
  })) },
  { id: 'empty', label: 'Entrega sin asignar', activities: [] },
] };
const cerrado = { projectId: 'CLOSED', totalWeeks: 2, generatedAt: '2026-01-01', entregables: [] };
w.localStorage.setItem('timia_plan_configs', JSON.stringify({ OPEN: estructura, CLOSED: cerrado }));

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { adminStore } = await import('../src/lib/adminStore');
const { leerPlan, leerEstructura, guardarEstructura, guardarPlan } = await import('../src/modules/tym/almacen');
const { ESTADOS, migrarEstado } = await import('../src/modules/tym/tipos');
const { reconciliarProyectoTym, sincronizarTableroTym, guardarDesdeTableroTym, disponibilidadTym, avisarCambioTym, puedeMoverTym } = await import('../src/modules/tym/tablero');
const { currentMatrix, saveMatrix } = await import('../src/lib/permissions');
const { persist } = await import('../src/lib/persist');
// El espejo de permisos del servidor solo se consulta cuando se guarda contra
// el API; en modo local no aplica, así que se finge para probarlo.
const conApi = (fn: () => void) => {
  Object.defineProperty(persist, 'mode', { get: () => 'api', configurable: true });
  try { fn(); } finally { Object.defineProperty(persist, 'mode', { get: () => 'local', configurable: true }); }
};
const { AuthProvider, useAuth } = await import('../src/contexts/AuthContext');
const ProyectoTym = (await import('../src/modules/tym/ProyectoTym')).default;
const CrearTareas = (await import('../src/modules/tym/CrearTareas')).default;
const KanbanBoard = (await import('../src/components/KanbanBoard')).default;
const tarjetas = () => adminStore.getKanbanTasks();
const tarjeta = (id: string) => {
  const t = tarjetas().find(t => t.tym?.nodoId === id);
  assert.ok(t, `Falta tarjeta ${id}`);
  return t;
};
const arbol = () => leerEstructura(leerPlan('OPEN'));
const snapshot = () => JSON.stringify(Object.fromEntries(
  Array.from({ length: w.localStorage.length }, (_, i) => w.localStorage.key(i)!).sort().map(k => [k, w.localStorage.getItem(k)]),
));
const manual: KanbanTask = {
  id: 'manual', title: 'Manual', description: '', projectId: 'OPEN', status: 'review', assigneeIds: ['ana'],
  priority: 'Alta', startDate: '2026-01-01', endDate: '2026-02-01', links: [], comments: [],
};
adminStore.saveKanbanTasks([manual, { ...manual, id: 'closed', projectId: 'CLOSED', fromPlan: true }]);
reconciliarProyectoTym('OPEN');
assert.deepEqual(leerPlan('OPEN').tareas.map(t => t.estado), ['in-progress', 'backlog', 'done', 'backlog']);
assert.deepEqual(leerPlan('OPEN').tareas.map(t => t.pct), [25, 26, 27, 28]);
assert.equal(tarjetas().length, 10, 'Ocho nodos y dos tarjetas previas');
assert.equal(arbol().entregables[0].estado, 'backlog');
assert.equal(arbol().entregables[0].activities[0].etapas![0].estado, 'backlog');
assert.deepEqual(tarjetas().find(t => t.id === 'manual'), manual);
assert.deepEqual(JSON.parse(w.localStorage.getItem('timia_plan_configs')!).CLOSED, cerrado);
const migrated = snapshot();
reconciliarProyectoTym('OPEN');
assert.equal(snapshot(), migrated, 'Reconciliar dos veces no vuelve a escribir ni duplica');
assert.throws(() => migrarEstado('desconocido'), /no válido/);

const seguimiento = leerPlan('OPEN');
const antesRevisionInvalida = snapshot();
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta('s'), status: 'review' }), /justificación/);
assert.equal(snapshot(), antesRevisionInvalida, 'No escribe transiciones sin justificación y tipo');
for (const id of ['e', 'a0']) {
  assert.equal(puedeMoverTym(ana, tarjeta(id)), false);
  assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta(id), status: 'review' }), /calcula/);
}
for (const estado of ESTADOS) {
  guardarDesdeTableroTym(ana, { ...tarjeta('s'), status: estado.id },
    estado.id === 'review' ? { alerta: 'Pendiente de validación', tipoIncidencia: 'alerta' } : undefined,
    estado.id === 'done' ? '<p>Validación completada</p>' : undefined);
  assert.equal(tarjeta('s').status, estado.id);
  assert.equal(arbol().entregables[0].activities[0].etapas![0].estado, estado.id);
  assert.equal(leerPlan('OPEN').tareas[0].pct, 25);
  assert.deepEqual(leerPlan('OPEN').historial, seguimiento.historial);
}
assert.equal(tarjeta('foreign').status, 'backlog', 'No propaga estado a hermanos');
assert.equal(tarjeta('a1').status, 'backlog', 'No propaga estado a actividades');
assert.equal(tarjeta('e').status, 'backlog');
assert.equal(tarjeta('s').status, 'done');
assert.equal(arbol().entregables[0].descripcion, estructura.entregables[0].descripcion);
assert.equal(arbol().entregables[0].notas, estructura.entregables[0].notas);
assert.equal(arbol().entregables[0].activities[0].etapas![0].creada, estructura.entregables[0].activities[0].etapas![0].creada);
assert.equal(arbol().entregables[0].activities[0].etapas![0].alerta, estructura.entregables[0].activities[0].etapas![0].alerta);
assert.equal(JSON.stringify(tarjetas()).includes('Notas locales'), false, 'Notas locales no se copian al tablero');
assert.ok(tarjetas().filter(t => t.tym).every(t => !t.startDate && !t.endDate));
// Una actividad no se mueve ni siendo de quien la mueve: su estado sale de
// las etapas que tiene debajo.
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta('a0'), status: 'review' }),
  /se calcula desde sus elementos asociados/);
// tym.status.update_own/any desaparecieron: mover una etapa ajena ya no se
// bloquea por dueño. Lo que sigue en pie es la regla de contenido: pasar a
// Revisión exige alerta o bloqueante con justificación.
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta('foreign'), status: 'review' }),
  /Alerta o Bloqueante/);
assert.equal(puedeMoverTym(ana, tarjeta('foreign')), true);
assert.equal(puedeMoverTym(lt, tarjeta('e')), false, 'Los padres tienen estado operativo derivado');
assert.equal(puedeMoverTym(pm, tarjeta('empty')), false, 'Sin asignar no es editable');
const matrix = currentMatrix();
saveMatrix({ ...matrix, developer: [...matrix.developer, 'tym.developers.view_all'] });
// Con o sin ese permiso de lectura, mover lo ajeno ya está permitido: la que
// manda es la regla de contenido de Revisión.
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta('foreign'), status: 'review' }),
  /Alerta o Bloqueante/);
// Dentro de un frente T&M la puerta es tym.access, no los permisos del tablero
// clásico. Antes aquí se quitaba tasks.update_status y se esperaba un fallo:
// esa dependencia es justamente la que dejaba al líder T&M sin poder mover una
// etapa, comentar ni enlazar, porque nadie le había dado permisos del módulo
// clásico. Quitarlo ya no puede estorbar.
saveMatrix({ ...matrix, developer: matrix.developer.filter(p => p !== 'tasks.update_status') });
conApi(() => guardarDesdeTableroTym(bob, { ...tarjeta('foreign'), status: 'review' },
  { alerta: 'Sin permiso clásico', tipoIncidencia: 'alerta' }));
// Y se devuelve a su sitio: el estado de la actividad padre se deriva de sus
// etapas, así que dejarla en Revisión cambiaría lo que comprueba lo que sigue.
conApi(() => guardarDesdeTableroTym(bob, { ...tarjeta('foreign'), status: 'backlog' }));
// Lo que sí cierra la puerta es quedarse sin tym.access.
saveMatrix({ ...matrix, developer: matrix.developer.filter(p => p !== 'tym.access') });
conApi(() => assert.throws(() => guardarDesdeTableroTym(bob, { ...tarjeta('foreign'), status: 'backlog' }),
  /No tienes acceso a este proyecto T&M/));
saveMatrix(matrix);
const documentada = { ...tarjeta('a0'), comments: [{
  id: 'comment', userId: 'ana', userName: 'ANA', userInitials: 'AN', userColor: '#0d9488', date: '2026-01-02', text: 'Evidencia',
}], links: [{ id: 'link', title: 'PR', url: 'https://example.test/pr' }] };
guardarDesdeTableroTym(ana, documentada);
let actual = arbol();
actual.entregables[0].activities[0].label = 'Renombrada';
actual.entregables[0].activities[0].responsableId = 'bob';
guardarEstructura('OPEN', actual.entregables);
reconciliarProyectoTym('OPEN');
assert.deepEqual(tarjeta('a0').assigneeIds, ['bob']);
assert.equal(tarjeta('a0').title, 'Renombrada');
assert.deepEqual(tarjeta('a0').comments, documentada.comments);
assert.deepEqual(tarjeta('a0').links, documentada.links);
assert.equal(tarjeta('a0').status, 'backlog');
assert.equal(tarjeta('e').assigneeIds[0], 'ana');
assert.equal(tarjeta('s').assigneeIds[0], 'ana');
actual = arbol();
actual.entregables[0].activities[0].responsableId = 'ana';
guardarEstructura('OPEN', actual.entregables);
reconciliarProyectoTym('OPEN');

const configBackup = w.localStorage.getItem('timia_plan_configs')!;
const cardsBackup = w.localStorage.getItem('timia_kanban_tasks')!;
w.localStorage.setItem('timia_plan_configs', JSON.stringify({ CLOSED: cerrado }));
assert.match(disponibilidadTym(tarjeta('a0')), /no está en este navegador/);
// El mensaje cambió cuando las estructuras pasaron a viajar: ya no se le dice
// a nadie que falta "su estructura local", sino que ese frente todavía no se
// ha sincronizado desde donde se creó, que es accionable.
assert.throws(() => reconciliarProyectoTym('OPEN'), /todavía no se ha sincronizado/);
assert.equal(w.localStorage.getItem('timia_kanban_tasks'), cardsBackup);
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta('a0'), status: 'backlog' }), /no está en este navegador/);
w.localStorage.setItem('timia_plan_configs', configBackup);
w.localStorage.setItem('timia_kanban_tasks', '{');
assert.throws(() => reconciliarProyectoTym('OPEN'));
assert.equal(w.localStorage.getItem('timia_kanban_tasks'), '{', 'Corrupción no se reemplaza por vacío');
w.localStorage.setItem('timia_kanban_tasks', cardsBackup);
actual = arbol();
const tarjetasConservadas = tarjetas().filter(t => t.tym?.nodoId !== 'foreign');
actual.entregables[0].activities[0].etapas!.find(e => e.id === 'foreign')!.visible = false;
guardarEstructura('OPEN', actual.entregables);
reconciliarProyectoTym('OPEN');
assert.equal(tarjeta('foreign').tym?.visible, false);
assert.deepEqual(tarjetas().filter(t => t.tym?.nodoId !== 'foreign'), tarjetasConservadas, 'Eliminar una etapa conserva las demás tarjetas, enlaces y comentarios');
console.log('OK: migración, tres niveles, cuatro estados, aislamiento, reconciliación e integridad de tarjetas');

const container: HTMLElement = w.document.getElementById('root')!;
const root = createRoot(container);
const errors: unknown[] = [];
const previousError = console.error;
console.error = (...args) => { errors.push(args); previousError(...args); };
let current = ana;
function Session({ inicial = false }: { inicial?: boolean }) {
  const { login } = useAuth();
  React.useEffect(() => { login(current); }, []);
  return inicial ? <CrearTareas projectId="OPEN" onListo={() => {}}/> : <>
    <div id="proyecto"><ProyectoTym projectId="OPEN"/></div>
    <div id="tablero"><KanbanBoard userRole={current.role} setUserRole={() => {}}/></div>
  </>;
}
const project = () => container.querySelector('#proyecto')!;
const board = () => container.querySelector('#tym-panel-kanban')!;
const closedBoard = () => container.querySelector('#tablero')!;
async function settle() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
}
async function render(user = ana, inicial = false) {
  await act(async () => { root.render(null); });
  current = user;
  await act(async () => { root.render(<AuthProvider><Session inicial={inicial}/></AuthProvider>); });
  await settle();
}
async function click(label: string, scope: ParentNode = container) {
  const b = Array.from(scope.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  assert.ok(b, `Falta botón ${label}`);
  await act(async () => { b.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
  await settle();
}
async function change(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
  await settle();
}
const select = (label: string, scope: ParentNode = container) => {
  const el = scope.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  assert.ok(el, `Falta selector ${label}`);
  return el;
};
async function crear(label: string, scope: ParentNode = project()) {
  await click(label, scope);
  const before = snapshot();
  const estadoLabel = label === 'Agregar etapa' ? 'Estado de la etapa en formulario' : 'Estado del nuevo elemento';
  assert.equal(select(estadoLabel).value, 'backlog');
  const enviar = () => container.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!;
  // La descripción del entregable es obligatoria al crear (pedido de Omar por
  // correo, 2 de diciembre): el botón nace deshabilitado y solo se habilita al
  // escribirla. Los otros dos tipos no la piden y arrancan habilitados.
  if (label === 'Agregar entregable') {
    assert.equal(enviar().disabled, true, 'Entregable sin descripción no se puede crear');
    await change(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Descripción del entregable"]')!,
      'Alcance del entregable de prueba');
  }
  assert.equal(enviar().disabled, false);
  assert.equal(snapshot(), before, 'Abrir formulario no escribe');
  await change(select(estadoLabel), 'review');
  if (label === 'Agregar etapa') {
    await change(select('Tipo de incidencia'), 'alerta');
    await change(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Justificación de Revisión"]')!, 'Validar con cliente');
  }
  await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
  await settle();
}
try {
  await render();
  const before = snapshot();
  await click('Agregar entregable', project());
  await click('Cancelar', project());
  assert.equal(snapshot(), before, 'Cancelar no escribe');
  await crear('Agregar entregable');
  const nuevo = arbol().entregables.at(-1)!;
  assert.equal(tarjeta(nuevo.id).status, 'review');
  const entScope = project().querySelector('section[aria-label="Entregable 2"]')!;
  await click('Agregar actividad', entScope);
  await change(select('Estado del nuevo elemento'), 'done');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
  await settle();
  const nueva = arbol().entregables.at(-1)!.activities[0];
  assert.equal(tarjeta(nueva.id!).status, 'done');
  assert.equal(leerPlan('OPEN').tareas.find(t => t.id === nueva.id)?.pct, 0, 'Finalizado no cambia el avance inicial');
  await crear('Agregar etapa', project().querySelector('section[aria-label="Actividad 2.1"]')!);
  const etapa = arbol().entregables.at(-1)!.activities[0].etapas![0];
  assert.equal(tarjeta(etapa.id).status, 'review');
  assert.equal(project().querySelector('[aria-label="Estado del entregable 2"]')?.textContent, 'Revisión');
  assert.equal(tarjeta(nuevo.id).status, 'review');
  assert.equal(tarjeta(nueva.id!).status, 'done', 'Padre Finalizado permanece manual (una etapa en Revisión no lo reabre)');
  assert.equal(closedBoard().querySelector('[data-rfd-draggable-id^="tym:"]'), null, 'Tablero cerrado no muestra tarjetas T&M');
  await click('Kanban T&M', project());
  const cardElement = board().querySelector<HTMLElement>(`[data-rfd-draggable-id="${tarjeta(etapa.id).id}"]`)!;
  assert.ok(cardElement, 'La etapa propia aparece en el tablero developer');
  assert.equal(board().querySelectorAll('[data-rfd-draggable-id*=":entregable:"],[data-rfd-draggable-id*=":actividad:"]').length, 0,
    'No hay post-its de entregables ni actividades');
  assert.ok(cardElement.textContent?.includes(`Entregable: ${nuevo.label}`));
  assert.ok(cardElement.textContent?.includes(`Actividad: ${nueva.label}`));
  assert.ok(project().querySelector('[aria-label="Seguimiento operativo T&M"]'), 'Resumen también en Kanban');
  const originalEstadoDesde = arbol().entregables.at(-1)!.activities[0].etapas![0].estadoDesde!;
  assert.ok(originalEstadoDesde);
  await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'in-progress');
  const estadoDesdeProgreso = arbol().entregables.at(-1)!.activities[0].etapas![0].estadoDesde!;
  assert.notEqual(estadoDesdeProgreso, originalEstadoDesde);
  assert.ok(board().querySelector(`[data-rfd-draggable-id="${tarjeta(etapa.id).id}"]`)?.textContent?.includes('En este estado'),
    'Una transición reciente muestra su reloj sin esperar al siguiente minuto');
  const antesDialogoRevision = snapshot();
  await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'review');
  assert.ok(container.querySelector('[role="dialog"]'));
  assert.equal(snapshot(), antesDialogoRevision, 'Mover a Revisión solicita incidencia antes de escribir');
  await click('Cancelar', board());
  assert.equal(snapshot(), antesDialogoRevision);
  await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'review');
  await change(select('Tipo de incidencia', board()), 'bloqueante');
  await change(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Justificación de Revisión"]')!, 'Cliente no ha entregado acceso');
  await click('Confirmar Revisión', board());
  assert.equal(tarjeta(etapa.id).status, 'review');
  assert.equal(arbol().entregables.at(-1)!.activities[0].etapas![0].tipoIncidencia, 'bloqueante');
  const estadoDesdeRevision = arbol().entregables.at(-1)!.activities[0].etapas![0].estadoDesde;
  const docPadres = tarjetas().filter(t => t.tym?.tipo === 'entregable' || t.tym?.tipo === 'actividad');
  await click(`Detalle tarjeta T&M ${etapa.id}`, board());
  await change(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Comentario T&M"]')!, 'Comentario desde tablero propio');
  await click('Agregar comentario', board());
  assert.equal(tarjeta(etapa.id).comments.at(-1)?.text, 'Comentario desde tablero propio');
  await change(container.querySelector<HTMLInputElement>('input[aria-label="Título del enlace T&M"]')!, 'Evidencia');
  await change(container.querySelector<HTMLInputElement>('input[aria-label="URL del enlace T&M"]')!, 'https://example.test/evidencia');
  await click('Agregar enlace', board());
  assert.equal(tarjeta(etapa.id).links.at(-1)?.url, 'https://example.test/evidencia');
  assert.equal(arbol().entregables.at(-1)!.activities[0].etapas![0].estadoDesde, estadoDesdeRevision,
    'Documentar no reinicia reloj de estado');
  assert.deepEqual(tarjetas().filter(t => t.tym?.tipo === 'entregable' || t.tym?.tipo === 'actividad'), docPadres);
  await click('Cerrar', board());
  const antesCierre = snapshot();
  await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'done');
  assert.ok(container.querySelector('[role="dialog"][aria-label="Finalizar etapa"]'));
  assert.equal(snapshot(), antesCierre, 'Solicitar cierre no escribe antes de justificar');
  await click('Finalizar etapa', board());
  assert.ok(board().textContent?.includes('justificación de finalización con contenido'));
  await click('Cancelar', board());
  assert.equal(snapshot(), antesCierre, 'Cancelar cierre conserva estado y fechas');
  assert.equal(arbol().entregables.at(-1)!.estado, 'review', 'Las etapas no cierran automáticamente el entregable');
  assert.equal(leerPlan('OPEN').tareas.find(t => t.id === nueva.id)?.estado, 'done', 'Actividad finalizada permanece manual');
  await click('Tareas Activas', project());
  assert.equal(select('Estado de la etapa 2.1.1', project()).value, 'review', 'Cancelar cierre conserva Revisión');
  await click('Finalizar del entregable 2', project());
  assert.equal(arbol().entregables.at(-1)!.estado, 'done', 'El cierre del entregable sigue siendo manual');
  await render();
  // El entregable está finalizado pero conserva una etapa en Revisión, así que
  // sigue en Tareas Activas (no se esconde trabajo pendiente) con su badge.
  assert.equal(project().querySelector('[aria-label="Estado del entregable 2"]')?.textContent, 'Finalizado');
  await click('Reporte Histórico', project());
  const report = project().querySelector('#tym-panel-historico')!;
  assert.equal(report.querySelectorAll('input,select,textarea,form').length, 0);
  assert.ok(report.querySelector('button[aria-label^="Ver detalle"]'), 'Histórico permite abrir detalle de solo lectura');
  assert.ok(report.textContent?.includes('Finalizado'));

  await render(pm, true);
  await change(container.querySelector<HTMLInputElement>('#tym-nombre')!, 'Alta alternativa');
  assert.equal(Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Agregar tarea')!.disabled, false);
  assert.equal(container.querySelector<HTMLSelectElement>('#tym-estado-nueva')!.value, 'backlog');
  await change(container.querySelector<HTMLSelectElement>('#tym-estado-nueva')!, 'review');
  await change(select('Estado del nuevo bloque'), 'backlog');
  await change(container.querySelector<HTMLSelectElement>('#tym-resp')!, 'ana');
  await click('Agregar tarea');
  const alternativa = leerPlan('OPEN').tareas.find(t => t.nombre === 'Alta alternativa')!;
  assert.equal(tarjeta(alternativa.id).status, 'review');
  await click('Quitar Alta alternativa');
  await click('Eliminar actividad');
  assert.equal(tarjeta(alternativa.id).tym?.visible, false);
  assert.equal(leerEstructura(leerPlan('OPEN')).entregables.flatMap(e => e.activities).find(a => a.id === alternativa.id)?.visible, false);

  await render();
  const storagePrototype = w.Storage.prototype;
  const originalSet = storagePrototype.setItem;
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_kanban_tasks') throw new w.DOMException('Tablero lleno', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await click('Editar entregable 2', project());
    await change(container.querySelector<HTMLInputElement>('[aria-label="Nombre del entregable 2"]')!, 'Entregable renombrado');
    await click('Guardar cambios');
    assert.ok(project().querySelector('[role="alert"]')?.textContent?.includes('Tablero lleno'));
  } finally { storagePrototype.setItem = originalSet; }
  await click('Reintentar guardado', project());
  assert.equal(tarjeta(nuevo.id).status, 'done');
  assert.equal(tarjeta(nuevo.id).title, 'Entregable renombrado');
  assert.equal(new Set(tarjetas().map(t => t.id)).size, tarjetas().length);
  await click('Kanban T&M', project());
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_plan_configs') throw new w.DOMException('Origen lleno', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'backlog');
    assert.ok(board().querySelector('[role="alert"]')?.textContent?.includes('Origen lleno'));
    assert.equal(tarjeta(etapa.id).status, 'review', 'Un error no simula un cambio guardado');
    assert.equal(select(`Estado de tarjeta T&M ${etapa.id}`, board()).disabled, true, 'Bloquea nuevos cambios mientras hay un pendiente');
  } finally { storagePrototype.setItem = originalSet; }
  await click('Reintentar guardado', board());
  assert.equal(tarjeta(etapa.id).status, 'backlog');
  assert.equal(arbol().entregables.find(e => e.id === nuevo.id)!.activities[0].etapas![0].estado, 'backlog');
  assert.equal(board().querySelector('[role="alert"]'), null);
  let instanteParcial: string | undefined;
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_kanban_tasks') throw new w.DOMException('Tarjetas llenas', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'in-progress');
    const etapaParcial = arbol().entregables.find(e => e.id === nuevo.id)!.activities[0].etapas![0];
    assert.equal(etapaParcial.estado, 'in-progress', 'Origen persistido antes del fallo de tarjetas');
    instanteParcial = etapaParcial.estadoDesde;
    assert.ok(instanteParcial);
    assert.equal(tarjeta(etapa.id).status, 'backlog');
  } finally { storagePrototype.setItem = originalSet; }
  await click('Reintentar guardado', board());
  assert.equal(arbol().entregables.find(e => e.id === nuevo.id)!.activities[0].etapas![0].estadoDesde, instanteParcial,
    'Reintentar una escritura parcial no reinicia reloj');
  assert.equal(tarjeta(etapa.id).status, 'in-progress');
  await change(select(`Estado de tarjeta T&M ${etapa.id}`, board()), 'done');
  for (let i = 0; i < 50 && !container.querySelector('[contenteditable="true"]'); i++) await settle();
  const cierreEditor = container.querySelector<HTMLElement & { editor: import('@tiptap/core').Editor }>('[aria-label="Justificación de finalización"]')!;
  await act(async () => { cierreEditor.editor.commands.setContent('<p>Pruebas <strong>completadas</strong></p>'); });
  await click('Finalizar etapa', board());
  assert.equal(tarjeta(etapa.id).status, 'done');
  assert.equal(select(`Estado de tarjeta T&M ${etapa.id}`, board()).disabled, true);
  await click(`Detalle tarjeta T&M ${etapa.id}`, board());
  assert.ok(board().textContent?.includes('Pruebas completadas'));
  assert.equal(board().querySelector('[aria-label="Comentario T&M"]'), null, 'No documenta etapas cerradas');
  await click('Cerrar', board());
  assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta(etapa.id), status: 'backlog' }), /solo lectura/);
  await act(async () => {
    const p = leerPlan('OPEN');
    guardarPlan({ ...p, tareas: p.tareas.map(t => t.id === nueva.id ? { ...t, estado: 'backlog' } : t) });
    sincronizarTableroTym(leerPlan('OPEN'), arbol().entregables);
    avisarCambioTym();
  });
  await settle();
  assert.equal(tarjeta(nueva.id!).status, 'backlog');
  assert.equal(leerPlan('OPEN').tareas.find(t => t.id === nueva.id)?.pct, 0);
  await render(pm);
  await click('Nueva tarea', closedBoard());
  const tituloCerrado = closedBoard().querySelector<HTMLInputElement>('input[placeholder="Título de la tarea"]')!;
  await change(tituloCerrado, 'Tarea exclusiva del cerrado');
  const proyectoCerrado = Array.from(tituloCerrado.parentElement!.parentElement!.querySelectorAll<HTMLSelectElement>('select'))
    .find(el => Array.from(el.options).some(op => op.value === 'CLOSED'))!;
  await change(proyectoCerrado, 'CLOSED');
  const actualizadas = tarjetas().map(t => t.tym?.nodoId === 's' ? { ...t, comments: [...t.comments, {
    id: 'reciente', userId: 'ana', userName: 'ANA', userInitials: 'AN', userColor: '#0d9488',
    date: '2026-02-01', text: 'Comentario posterior al montaje del tablero cerrado',
  }] } : t);
  w.localStorage.setItem('timia_kanban_tasks', JSON.stringify(actualizadas));
  const tymRecientes = actualizadas.filter(t => t.tym || t.projectId === 'OPEN');
  await click('Crear tarea', closedBoard());
  assert.equal(tarjetas().find(t => t.title === 'Tarea exclusiva del cerrado')?.projectId, 'CLOSED');
  assert.deepEqual(tarjetas().filter(t => t.tym || t.projectId === 'OPEN'), tymRecientes,
    'Guardar desde el tablero cerrado conserva todas las tarjetas T&M, incluidos comentarios posteriores a su montaje');
  assert.equal(errors.length, 0, 'Sin errores React');
  console.log('OK: altas requeridas/cancelación, sincronización UI bidireccional, recarga, reporte y reintento');
} finally {
  await act(async () => { root.unmount(); });
  console.error = previousError;
  dom.window.close();
}
