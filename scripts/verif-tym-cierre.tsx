import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser } from '../src/lib/adminStore';
import type { EntregableTym, EtapaTym, PlanTym } from '../src/modules/tym/tipos';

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
  id, name: id === 'bob' ? 'ana' : id, email: `${id}@example.test`, role, projectIds: ['CLOSE'], active: true,
  initials: id, avatarColor: '#0d9488',
});
const ana = usuario('ana'), bob = usuario('bob'), lt = usuario('lt', 'tech_lead'), pm = usuario('pm', 'pm');
const equipo = [ana, bob, usuario('vacio')];
w.localStorage.setItem('timia_admin_users', JSON.stringify([...equipo, lt, pm]));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([{ id: 'CLOSE', name: 'Cierre T&M', tipo: 'tym', active: true }]));
const et = (id: string, patch: Partial<EtapaTym> = {}): EtapaTym => ({
  id, label: id, inicio: '2026-01-01', peso: 0, responsableId: 'ana', estado: 'in-progress', ...patch,
});
const estructura: EntregableTym[] = [{ id: 'e', label: 'Entrega', responsableId: 'ana', estado: 'in-progress', activities: [
  { id: 'a', label: 'Actividad bloqueada', responsableId: 'ana', etapas: [
    et('abierta'),
    et('bloqueante', { estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Acceso pendiente', fin: '2026-11-15' }),
    et('cerradaAnterior', { estado: 'done', fin: '2026-10-31', justificacionCierreHtml: '<p>Cierre antiguo</p>' }),
    et('otroResponsable', { responsableId: 'bob', estado: 'done', fin: '2026-10-30' }),
    et('sinVigencia', { responsableId: 'inactivo', estado: 'done', fin: '2026-10-30' }),
    et('legado', { estado: 'done' }),
    et('backlog', { estado: 'backlog' }),
    et('otroEnRango', { responsableId: 'bob', fin: '2026-11-15' }),
  ] },
  { id: 'b', label: 'Otra actividad', responsableId: 'bob', etapas: [
    et('bobElegible', { responsableId: 'bob', fin: '2026-11-10' }),
    et('bloqueoFuera', { estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Fuera', fin: '2026-12-01' }),
    et('noDebeAmpliarse', { fin: '2026-10-01' }),
  ] },
] }];
const plan: PlanTym = { projectId: 'CLOSE', bloques: [], tareas: [], historial: {} };
const reset = () => {
  w.localStorage.setItem('timia_plan_configs', JSON.stringify({ CLOSE: { projectId: 'CLOSE', entregables: estructura } }));
  w.localStorage.setItem('timia_tym_planes', JSON.stringify({ CLOSE: plan }));
  w.localStorage.setItem('timia_kanban_tasks', '[]');
};
reset();
const { seleccionarHistoricoTym } = await import('../src/modules/tym/reporteTym');
const { seleccionarCorreoTym, generarCorreoTym } = await import('../src/modules/tym/correoTym');
const { guardarEstructura, leerEstructura } = await import('../src/modules/tym/almacen');
const { datosCierre, fechaLocal } = await import('../src/modules/tym/etapas');
const { guardarDesdeTableroTym, sincronizarTableroTym, puedeMoverTym } = await import('../src/modules/tym/tablero');
const { adminStore } = await import('../src/lib/adminStore');
const { hasPermission } = await import('../src/lib/permissions');
const desde = '2026-11-01', hasta = '2026-11-30';
const ids = (ramas: EntregableTym[]) => ramas.flatMap(e => e.activities).flatMap(a => a.etapas ?? []).map(et => et.id);
const historial = seleccionarHistoricoTym(estructura, equipo, 'ana', desde, hasta, lt, 'CLOSE');
assert.deepEqual(historial.grupos.map(g => g.persona.id), ['ana']);
assert.deepEqual(historial.grupos[0].entregables[0].activities[0].contexto.map(et => et.id),
  ['cerradaAnterior', 'otroResponsable', 'sinVigencia', 'otroEnRango']);
assert.equal(historial.grupos[0].entregables[0].activities.length, 1, 'No amplía otras actividades');
assert.ok(!ids(historial.entregables).includes('cerradaAnterior'), 'Contexto no contamina indicadores');
// tym.history.full_blocked_context desapareció: el contexto completo de lo
// bloqueado lo ve cualquiera que entre al módulo. Lo que sigue filtrando son
// las fechas del bloqueante, no el permiso (se comprueba justo debajo).
for (const user of [ana, pm]) {
  const normal = seleccionarHistoricoTym(estructura, equipo, 'ana', desde, hasta, user, 'CLOSE');
  const contexto = normal.grupos[0].entregables[0].activities[0].contexto;
  assert.ok(contexto.length > 0, `contexto visible para ${user.role}`);
}
const sinDisparador = seleccionarHistoricoTym(estructura, equipo, 'ana', '2026-11-16', hasta, lt, 'CLOSE');
assert.equal(sinDisparador.grupos[0].entregables[0].activities[0].contexto.length, 0, 'Bloqueante debe cumplir fechas');
const global = seleccionarHistoricoTym(estructura, equipo, null, desde, hasta, lt, 'CLOSE');
assert.deepEqual(global.grupos.map(g => g.persona.id), ['ana', 'bob'], 'Agrupa por id, no por nombres repetidos; omite developers sin coincidencias');
const correo = seleccionarCorreoTym(estructura, equipo, 'ana', desde, hasta);
assert.ok(!ids(correo.entregables).includes('cerradaAnterior'));
assert.ok(!ids(correo.entregables).includes('otroResponsable'));
assert.ok(!ids(correo.entregables).includes('otroEnRango'));
assert.ok(!ids(correo.entregables).includes('backlog'));
assert.ok(ids(correo.entregables).includes('legado'), 'Sin fecha fin se incluye sin inventar fechas');
assert.ok(!generarCorreoTym(correo, { proyecto: 'CLOSE', colaborador: 'ana', desde, hasta }).includes('Cierre antiguo'));
assert.throws(() => datosCierre(et('x'), '<p>&nbsp;<br></p>'), /contenido/);
assert.throws(() => datosCierre(et('x', { inicio: '2099-01-01' }), '<p>Terminé</p>'), /antes de la fecha de inicio/);
assert.throws(() => datosCierre(et('x', { inicio: undefined }), '<p>Terminé</p>'), /fecha de inicio válida/);
assert.equal(datosCierre(et('x', { fin: '2027-01-01' }), '<p>Terminé</p>').fin, fechaLocal(), 'Reemplaza el fin anterior por hoy');

let copia = structuredClone(estructura);
copia[0].activities[0].etapas![0] = { ...copia[0].activities[0].etapas![0], estado: 'done' };
const antes = w.localStorage.getItem('timia_plan_configs');
assert.throws(() => guardarEstructura('CLOSE', copia), /justificación/);
assert.equal(w.localStorage.getItem('timia_plan_configs'), antes);
copia[0].activities[0].etapas![0].justificacionCierreHtml = '<p onclick="x()">Terminé <strong>todo</strong><script>mal()</script></p>';
const cerradas = guardarEstructura('CLOSE', copia);
const cerrada = cerradas[0].activities[0].etapas![0];
assert.equal(cerrada.fin, fechaLocal());
assert.ok(cerrada.justificacionCierreHtml?.includes('<strong>todo</strong>'));
assert.ok(!/onclick|script/.test(cerrada.justificacionCierreHtml!));
const cierreGuardado = JSON.stringify(cerrada);
for (const [campo, valor] of [['estado', 'backlog'], ['label', 'Cambio'], ['responsableId', 'bob'], ['peso', 10],
  ['fin', '2026-11-01'], ['justificacionCierreHtml', '<p>Cambio</p>']] as const) {
  copia = structuredClone(cerradas);
  Reflect.set(copia[0].activities[0].etapas![0], campo, valor);
  assert.throws(() => guardarEstructura('CLOSE', copia), /solo lectura/, campo);
}
copia = structuredClone(cerradas);
copia[0].activities[0].etapas = copia[0].activities[0].etapas!.filter(et => et.id !== 'abierta');
assert.throws(() => guardarEstructura('CLOSE', copia), /solo lectura/);
copia = structuredClone(cerradas);
copia[0].label = 'Otro nombre del padre';
assert.equal(JSON.stringify(guardarEstructura('CLOSE', copia)[0].activities[0].etapas![0]), cierreGuardado);
sincronizarTableroTym(plan, leerEstructura(plan).entregables);
const tarjeta = adminStore.getKanbanTasks().find(t => t.tym?.nodoId === 'abierta')!;
assert.equal(puedeMoverTym(ana, tarjeta), false);
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta, status: 'backlog' }), /solo lectura/);
assert.throws(() => guardarDesdeTableroTym(ana, { ...tarjeta, links: [{ id: 'x', title: 'X', url: 'https://example.test' }] }), /solo lectura/);
guardarDesdeTableroTym(ana, tarjeta, undefined, cerrada.justificacionCierreHtml);
assert.equal(JSON.stringify(leerEstructura(plan).entregables[0].activities[0].etapas![0]), cierreGuardado, 'Reintento idempotente');

reset();
sincronizarTableroTym(plan, estructura);
const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const Detalle = (await import('../src/modules/tym/DetalleTym')).default;
const container: HTMLElement = document.getElementById('root')!;
const root = createRoot(container);
const select = (label: string) => {
  const el = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  assert.ok(el, label); return el;
};
async function click(label: string) {
  const el = Array.from(container.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  assert.ok(el, label);
  await act(async () => { el.click(); await new Promise(resolve => setTimeout(resolve, 30)); });
}
async function change(el: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
}
async function editarHtml(label: string, html: string) {
  for (let i = 0; i < 50 && !container.querySelector(`[contenteditable="true"][aria-label="${label}"]`); i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  const el = container.querySelector<HTMLElement & { editor: import('@tiptap/core').Editor }>(`[contenteditable="true"][aria-label="${label}"]`);
  assert.ok(el, label);
  await act(async () => { el.editor.commands.setContent(html); });
}
try {
  await act(async () => { root.render(<Detalle plan={plan} onGuardarPlan={() => {}} equipo={equipo} personaId="ana" personal usuario={ana} onPendiente={() => {}}/>); });
  await click('Desplegar actividad 1.1');
  // Tareas Activas dejó de listar las etapas finalizadas (pedido de Omar por
  // correo, 2 de diciembre): se consultan en el Reporte Histórico. Antes aquí se
  // comprobaba que la 1.1.3 —entonces una etapa cerrada— no tuviera botón Editar;
  // ahora lo que se comprueba es que ninguna cerrada aparezca, y que se avise.
  for (const cerrada of ['cerradaAnterior', 'legado']) {
    assert.ok(!container.textContent?.includes(cerrada), `Etapa finalizada ${cerrada} fuera de Tareas Activas`);
  }
  assert.ok(container.textContent?.includes('no se muestran aquí'), 'Avisa cuántas finalizadas quedaron ocultas');
  assert.ok(!container.textContent?.includes('Cierre anterior sin justificación registrada.'),
    'La evidencia de cierre se consulta en el Reporte Histórico');
  await change(select('Estado de la etapa 1.1.1'), 'done');
  await click('Finalizar etapa');
  assert.ok(container.querySelector('[role="dialog"] [role="alert"]'));
  await editarHtml('Justificación de finalización', '<p>Entrega <strong>verificada</strong></p>');
  const originalSet = w.Storage.prototype.setItem;
  try {
    w.Storage.prototype.setItem = function(key, value) {
      if (key === 'timia_kanban_tasks') throw new w.DOMException('Tarjetas llenas', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await click('Finalizar etapa');
    assert.ok(container.querySelector('[role="dialog"] [role="alert"]')?.textContent?.includes('Tarjetas llenas'));
  } finally { w.Storage.prototype.setItem = originalSet; }
  await click('Reintentar guardado');
  assert.equal(!!container.querySelector('[role="dialog"]'), false);
  // Al finalizarla, la etapa sale de Tareas Activas: antes se quedaba en la lista
  // en modo solo lectura y aquí se comprobaba que perdiera sus controles. Con el
  // cambio pedido por Omar (correo del 2 de diciembre) ya no se lista, así que lo
  // que se comprueba es que la lista encoja y que su justificación no se quede.
  assert.deepEqual(
    Array.from(container.querySelectorAll('[aria-label^="Editar etapa 1.1."]')).map(n => n.getAttribute('aria-label')),
    ['Editar etapa 1.1.1', 'Editar etapa 1.1.2'], 'La etapa recién finalizada deja de listarse');
  assert.ok(!container.textContent?.includes('Entrega verificada'),
    'La justificación de cierre se consulta en el Reporte Histórico');
  await click('Reporte Histórico');
  await change(container.querySelector<HTMLInputElement>('[aria-label="Fecha inicio del reporte"]')!, desde);
  await change(container.querySelector<HTMLInputElement>('[aria-label="Fecha fin del reporte"]')!, hasta);
  assert.ok(container.querySelector('#tym-panel-historico')?.textContent?.includes('bloqueante'));
  await change(container.querySelector<HTMLInputElement>('[aria-label="Fecha inicio del reporte"]')!, '2026-11-16');
  assert.ok(!container.querySelector('#tym-panel-historico')?.textContent?.includes('Acceso pendiente'));
  await click('📋 VER REPORTE PARA CORREO');
  assert.ok(!container.querySelector('[contenteditable="true"]')?.textContent?.includes('Acceso pendiente'), 'Mismo filtro en correo');
  await click('Cerrar reporte');
  await change(container.querySelector<HTMLInputElement>('[aria-label="Fecha inicio del reporte"]')!, '2027-01-01');
  assert.ok(container.querySelector('#tym-panel-historico [role="alert"]'));
  assert.equal(!!container.querySelector('#tym-panel-historico [aria-label^="Histórico de"]'), false);
  await click('Tareas Activas');
  await click('Editar etapa 1.1.2');
  await change(select('Estado de la etapa en formulario'), 'done');
  await click('Guardar cambios');
  assert.ok(container.querySelector('[role="dialog"] [role="alert"]')?.textContent?.includes('justificación'));
  await editarHtml('Justificación de finalización', '<p>Bloqueo <em>resuelto</em></p>');
  await click('Guardar cambios');
  assert.equal(!!container.querySelector('[role="dialog"]'), false);
  // Por id y no por posición: al dejar de listarse las finalizadas, el número que
  // se ve en pantalla (1.1.2) ya no coincide con el índice del arreglo.
  const porId = (id: string) => leerEstructura(plan).entregables[0].activities[0].etapas!.find(e => e.id === id)!;
  assert.equal(porId('backlog').fin, fechaLocal());
  assert.equal(!!container.querySelector('[aria-label="Editar etapa 1.1.2"]'), false);
  await click('Agregar etapa');
  await change(select('Estado de la etapa en formulario'), 'done');
  await click('Crear elemento');
  assert.ok(container.querySelector('[role="dialog"] [role="alert"]')?.textContent?.includes('justificación'));
  await editarHtml('Justificación de finalización', '<p>Cierre desde el <strong>registro</strong></p>');
  await click('Crear elemento');
  const nueva = leerEstructura(plan).entregables[0].activities[0].etapas!.at(-1)!;
  assert.equal(nueva.estado, 'done');
  assert.equal(nueva.fin, fechaLocal());
  assert.ok(nueva.justificacionCierreHtml?.includes('<strong>registro</strong>'));
  const correoCierre = generarCorreoTym(seleccionarCorreoTym(leerEstructura(plan).entregables, equipo, 'ana', fechaLocal(), fechaLocal()),
    { proyecto: 'CLOSE', colaborador: 'ana', desde: fechaLocal(), hasta: fechaLocal() });
  // La justificación de finalización dejó de ir en el correo: es de uso interno
  // (pedido de Omar por correo, 2 de diciembre). La etapa cerrada sí sigue
  // saliendo, marcada como completada, y la justificación se consulta en la
  // aplicación (Reporte Histórico y detalle de la etapa).
  assert.ok(!correoCierre.includes('Justificación de finalización'), 'El correo no lleva la justificación');
  assert.ok(!correoCierre.includes('Cierre desde el'), 'Ni el texto que escribió quien cerró');
  assert.ok(correoCierre.includes('[Completado]'), 'La etapa finalizada sigue saliendo en el correo');
} finally {
  await act(async () => { root.unmount(); });
  w.close();
}
console.log('OK: cierre enriquecido irreversible, fecha automática, legado, reintento, filtros compartidos y contexto exclusivo del líder');
