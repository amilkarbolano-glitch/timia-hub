import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser } from '../src/lib/adminStore';
import type { EstructuraTym, EtapaTym, PlanTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'localStorage', 'MouseEvent', 'Event', 'navigator', 'MutationObserver', 'DOMParser', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? w : Reflect.get(w, key), configurable: true, writable: true,
  });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });

const dev = (id: string, name: string, patch: Partial<AdminUser> = {}): AdminUser => ({
  id, name, email: `${id}@example.test`, role: 'developer', projectIds: ['DEMO'],
  active: true, initials: id, avatarColor: '#0d9488', ...patch,
});
const ana = dev('ana', 'Ana');
const bob = dev('bob', 'Bob', { role: 'tech_lead' });
const pm = dev('pm', 'PM', { role: 'pm' });
const lt = dev('lt', 'LT', { role: 'tech_lead' });
const equipo = [ana, bob, pm, lt, dev('inactivo', 'Inactivo', { active: false }),
  dev('externo', 'Externo', { projectIds: ['OTRO'] }), dev('elevado', 'Elevado')];
w.localStorage.setItem('timia_admin_users', JSON.stringify(equipo));
w.localStorage.setItem('timia_project_roles', JSON.stringify({ 'bob:DEMO': 'developer', 'elevado:DEMO': 'tech_lead' }));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([
  { id: 'DEMO', name: 'Proyecto de prueba', client: 'Demo', active: true, tipo: 'tym' },
]));
const original: PlanTym = {
  projectId: 'DEMO', bloques: ['Compartido', 'Vacío'],
  tareas: [
    { id: 'a1', nombre: 'Trabajo Ana', bloque: 'Compartido', responsable: 'Ana', pct: 25, estado: 'in-progress', creada: '2026-01-01' },
    { id: 'b1', nombre: 'Trabajo Bob', bloque: 'Compartido', responsable: 'Bob', pct: 60, estado: 'in-progress', creada: '2026-01-01' },
    { id: 'u1', nombre: 'Tarea sin asignar', bloque: 'General', pct: 100, estado: 'done', creada: '2026-01-01' },
  ],
  historial: {
    a1: [{ fecha: '2026-01-02', de: 0, a: 25, quien: 'Demo' }],
    b1: [{ fecha: '2026-01-02', de: 0, a: 60, quien: 'Bob' }],
  },
};
const inicial: EstructuraTym = { projectId: 'DEMO', entregables: [
  { id: 'e1', label: 'Entrega de Bob', responsableId: 'bob', activities: [
    { id: 'a1', label: 'Trabajo Ana', etapas: [
      { id: 's1', label: 'Etapa Ana', peso: 40, responsableId: 'ana', estado: 'review', tipoIncidencia: 'alerta', alerta: 'Validación pendiente' },
      { id: 's2', label: 'Etapa Bob', peso: 60, responsableId: 'bob', estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Acceso pendiente' },
    ] },
    { id: 'b1', label: 'Trabajo Bob', responsableId: 'bob', etapas: [
      { id: 's3', label: 'Etapa de Ana en actividad ajena', peso: 100, responsableId: 'ana' },
    ] },
  ] },
  { id: 'e2', label: 'Entrega sin asignar', activities: [{ id: 'u1', label: 'Tarea sin asignar', etapas: [] }] },
  { id: 'e3', label: 'Entrega vacía Ana', responsableId: 'ana', activities: [] },
  { id: 'e4', label: 'Entrega solo Bob', responsableId: 'bob', activities: [{ id: 'local', label: 'Local sin seguimiento', responsableId: 'bob', etapas: [] }] },
] };
const closed = { projectId: 'CERRADO', totalWeeks: 4, generatedAt: '2026-01-01', entregables: [
  { id: 'c1', label: 'Entrega cerrada', activities: [{ label: 'Trabajo cerrado', startWeek: 1, endWeek: 4 }] },
] };
w.localStorage.setItem('timia_tym_planes', JSON.stringify({ DEMO: original }));
w.localStorage.setItem('timia_plan_configs', JSON.stringify({ DEMO: inicial, CERRADO: closed }));

let sesion: AdminUser | null = pm;
const requests: { url: string; method: string; body: unknown }[] = [];
let remoteConfigs: Record<string, unknown> = { CERRADO: closed };
let denyNextWrite = false;
let denyNextKanban = false;
let remoteCards: unknown[] = [];
const previousFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.endsWith('/api/auth/config')) return Response.json({ demo: true, google: false, allowedDomains: [] });
  if (url.endsWith('/api/auth/me')) return Response.json({ user: sesion });
  requests.push({ url, method: init?.method ?? 'GET', body: init?.body });
  if (url.endsWith('/api/state') && !init?.method) return Response.json({ timia_plan_configs: remoteConfigs });
  if (url.endsWith('/api/state/timia_plan_configs')) {
    if (init?.method !== 'PUT') return Response.json(remoteConfigs);
    if (denyNextWrite) {
      denyNextWrite = false;
      return Response.json({ detail: 'Prueba de permisos' }, { status: 403 });
    }
    return Response.json({ ok: true });
  }
  if (url.endsWith('/api/state/timia_role_permissions') && init?.method === 'PUT') return Response.json({ ok: true });
  if (url.endsWith('/api/state/timia_kanban_tasks')) {
    if (init?.method !== 'PUT') return Response.json(remoteCards);
    if (denyNextKanban) {
      denyNextKanban = false;
      return Response.json({ detail: 'Prueba de permisos Kanban' }, { status: 403 });
    }
    remoteCards = JSON.parse(String(init.body)).value;
    return Response.json({ ok: true });
  }
  assert.equal(init?.method, 'PUT', `Solicitud inesperada: ${url}`);
  assert.ok(url.endsWith('/api/state/timia_tym_planes'), `Clave inesperada: ${url}`);
  return Response.json({ ok: true });
};

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { AuthProvider } = await import('../src/contexts/AuthContext');
const { probeApi, persist, loadStateFromApi, persistRefresh } = await import('../src/lib/persist');
const { adminStore } = await import('../src/lib/adminStore');
const { leerEstructura, guardarEstructura, leerPlan } = await import('../src/modules/tym/almacen');
const { metadatosFecha } = await import('../src/modules/tym/PresentacionTym');
const { errorEtapa, fechaValida, resumenIncidencias, resumenSeguimiento, tiempoEnEstado, UMBRAL_ESTANCAMIENTO, sanearNombre, textoDeHtml, htmlDeTexto } = await import('../src/modules/tym/etapas');
const { developersDelProyecto, estructuraConResponsables } = await import('../src/modules/tym/responsables');
const { currentMatrix, saveMatrix } = await import('../src/lib/permissions');
const ProyectoTym = (await import('../src/modules/tym/ProyectoTym')).default;
const CrearTareas = (await import('../src/modules/tym/CrearTareas')).default;
const KanbanBoard = (await import('../src/components/KanbanBoard')).default;
await probeApi();
assert.equal(persist.mode, 'api');
requests.length = 0;
const container: HTMLElement = w.document.getElementById('root')!;
const root = createRoot(container);
const errors: unknown[] = [];
const previousError = console.error;
console.error = (...args: unknown[]) => { errors.push(args); previousError(...args); };
const snapshot = () => w.localStorage.getItem('timia_plan_configs');
const stored = (): EstructuraTym => JSON.parse(snapshot()!).DEMO;
const tracking = (): PlanTym => JSON.parse(w.localStorage.getItem('timia_tym_planes')!).DEMO;
const waitWrites = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 450)); });
const select = (label: string) => {
  const el = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  assert.ok(el, `Falta selector ${label}`);
  return el;
};
const input = (label: string) => {
  const el = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  assert.ok(el, `Falta campo ${label}`);
  return el;
};
async function click(label: string, scope: ParentNode = container, crearAutomaticamente = true) {
  const b = Array.from(scope.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  assert.ok(b, `Falta botón ${label}`);
  await act(async () => { b.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
  if (crearAutomaticamente && label.startsWith('Agregar ')) {
    const estado = container.querySelector<HTMLSelectElement>('select[aria-label="Estado del nuevo elemento"],select[aria-label="Estado de la etapa en formulario"]');
    if (estado) {
      assert.equal(estado.value, 'backlog', 'Las altas preseleccionan Backlog');
      assert.equal(container.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')?.disabled, false);
      await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
    }
  }
}
async function renombrar(tipo: string, numero: string, nombre: string) {
  await click(`Editar ${tipo} ${numero}`);
  if (tipo === 'etapa') {
    await editarHtml(`<p>${nombre}</p>`);
    if (!input('Fecha de inicio de la etapa').value) await change(input('Fecha de inicio de la etapa'), '2026-01-01');
  } else await change(input(`Nombre ${tipo === 'entregable' ? 'del' : 'de la'} ${tipo} ${numero}`), nombre);
  await click('Guardar cambios');
}
async function editarHtml(html: string) {
  for (let i = 0; i < 50 && !container.querySelector('[contenteditable]'); i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  const el = container.querySelector<HTMLElement & { editor: import('@tiptap/core').Editor }>('[contenteditable]');
  assert.ok(el, 'Editor TipTap disponible');
  await act(async () => { el.editor.commands.setContent(html); });
}
const boton = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const textarea = (label: string) => {
  const el = container.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`);
  assert.ok(el, `Falta textarea ${label}`);
  return el;
};
async function change(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const prototype = el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype
    : el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
}
async function render(user: AdminUser | null = pm, projectId = 'DEMO') {
  await act(async () => { root.render(null); });
  sesion = user;
  await act(async () => { root.render(<AuthProvider><ProyectoTym projectId={projectId}/></AuthProvider>); });
}
const section = (label: string) => {
  const el = container.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
  assert.ok(el, `Falta sección ${label}`);
  return el;
};
async function report() {
  await click('Reporte Histórico');
  const panel = container.querySelector<HTMLElement>('#tym-panel-historico')!;
  assert.equal(panel.querySelectorAll('input, select, textarea, form, [contenteditable]').length, 0);
  return panel;
}

try {
  assert.equal(fechaValida('2026-02-30'), false);
  assert.equal(fechaValida('2028-02-29'), true);
  assert.equal(textoDeHtml('<p>&nbsp;<br></p>'), '');
  const saneado = sanearNombre('<p onclick="alert(1)"><strong>Seguro</strong><img src="https://example.test/spy"><a href="javascript:alert(1)">No</a><script>alert(1)</script></p>');
  assert.equal(/onclick|<img|<script|javascript:/i.test(saneado), false);
  assert.ok(saneado.includes('<strong>Seguro</strong>'));
  assert.ok(htmlDeTexto('<b>Texto legado literal</b>').includes('&lt;b&gt;'));
  const baseEtapa = { id: 'check', label: 'Etapa', peso: 100, inicio: '2026-01-02' };
  assert.match(errorEtapa({ ...baseEtapa, fin: '2026-01-01' }), /no anterior/);
  assert.match(errorEtapa({ ...baseEtapa, nombreHtml: '<p><br></p>' }), /contenido/);
  assert.deepEqual(resumenIncidencias([
    { ...baseEtapa, estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Bloqueada' },
    { ...baseEtapa, estado: 'review', tipoIncidencia: 'alerta', alerta: 'Atención' },
    { ...baseEtapa, estado: 'done', tipoIncidencia: 'bloqueante', alerta: 'Resuelta' },
    { ...baseEtapa, estado: 'review' },
  ]), { alertas: 1, bloqueantes: 1, pendientes: 1 });
  const reloj = new Date('2026-11-30T12:00:00.000Z');
  const timestamp = (desfase: number) => new Date(reloj.getTime() - desfase).toISOString();
  const lista: EtapaTym[] = [
    { ...baseEtapa, id: 'antes', estadoDesde: timestamp(UMBRAL_ESTANCAMIENTO - 1) },
    { ...baseEtapa, id: 'exacto', estadoDesde: timestamp(UMBRAL_ESTANCAMIENTO) },
    { ...baseEtapa, id: 'despues', estadoDesde: timestamp(UMBRAL_ESTANCAMIENTO + 1) },
    { ...baseEtapa, id: 'antigua', estadoDesde: timestamp(10 * 86400000), estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Bloqueo' },
    { ...baseEtapa, id: 'fin', estadoDesde: timestamp(20 * 86400000), estado: 'done' },
    { ...baseEtapa, id: 'futura', estadoDesde: timestamp(-86400000) },
    { ...baseEtapa, id: 'legado', creada: '2020-01-01', inicio: '2020-01-01' },
    { ...baseEtapa, id: 'alerta', estado: 'review', tipoIncidencia: 'alerta', alerta: 'Validar' },
    { ...baseEtapa, id: 'pendiente', estado: 'review' },
  ];
  const resumen = resumenSeguimiento([
    { id: 'activo', label: 'Entrega', activities: [{ id: 'act', label: 'Actividad', etapas: lista }] },
    { id: 'cerrado', label: 'Cerrado', estado: 'done', activities: [] },
  ], reloj);
  assert.equal(resumen.activos, 1);
  assert.deepEqual(resumen.estancadas.map(x => x.etapa.id), ['antigua', 'despues'], 'Umbral estricto y orden por mayor tiempo');
  assert.equal(resumen.alertas.length, 1);
  assert.equal(resumen.bloqueantes.length, 1);
  assert.equal(resumen.pendientes, 1);
  assert.equal(resumen.sinHistorial, 4);
  assert.equal(tiempoEnEstado(lista[5], reloj), null, 'Fecha futura no genera tiempo negativo');
  assert.equal(resumen.estancadas[0].entregable, 'Entrega');
  assert.equal(resumen.estancadas[0].actividad, 'Actividad');

  const configuracionesAntes = snapshot()!;
  try {
    const seed: EstructuraTym = { projectId: 'CLOCK', entregables: [
      { id: 'e', label: 'Entrega', activities: [{ id: 'a', label: 'Actividad', etapas: [
        { ...baseEtapa, id: 'conFecha', estado: 'backlog', estadoDesde: timestamp(10 * 86400000) },
        { ...baseEtapa, id: 'sinFecha' },
      ] }] },
    ] };
    w.localStorage.setItem('timia_plan_configs', JSON.stringify({ ...JSON.parse(configuracionesAntes), CLOCK: seed }));
    let guardadas = guardarEstructura('CLOCK', seed.entregables);
    assert.equal(guardadas[0].activities[0].etapas![1].estadoDesde, undefined, 'Guardar legado no inventa fecha');
    let etapaReloj = guardadas[0].activities[0].etapas![0];
    etapaReloj.label = 'Editada'; etapaReloj.fin = '2027-01-01'; etapaReloj.peso = 50;
    etapaReloj.estadoDesde = reloj.toISOString();
    guardadas = guardarEstructura('CLOCK', guardadas);
    assert.equal(guardadas[0].activities[0].etapas![0].estadoDesde, timestamp(10 * 86400000), 'Texto, fecha, peso o timestamp de borrador no reinician reloj');
    guardadas[0].activities[0].etapas![1].estado = 'backlog';
    guardadas = guardarEstructura('CLOCK', guardadas);
    assert.equal(guardadas[0].activities[0].etapas![1].estadoDesde, undefined, 'Normalizar Backlog no es transicion');
    guardadas[0].activities[0].etapas![1].estado = 'in-progress';
    const antesTransicion = Date.now();
    guardadas = guardarEstructura('CLOCK', guardadas);
    const transicion = guardadas[0].activities[0].etapas![1].estadoDesde;
    assert.ok(transicion && Date.parse(transicion) >= antesTransicion && Date.parse(transicion) <= Date.now());
    const reintento = guardarEstructura('CLOCK', guardadas);
    assert.equal(reintento[0].activities[0].etapas![1].estadoDesde, transicion, 'Reintento preserva instante persistido');
    guardadas[0].activities[0].etapas!.push({ ...baseEtapa, id: 'nueva' });
    guardadas = guardarEstructura('CLOCK', guardadas);
    assert.ok(guardadas[0].activities[0].etapas![2].estadoDesde, 'Nueva etapa registra estado inicial');
    const invalida = structuredClone(guardadas);
    invalida[0].activities[0].etapas![0].estadoDesde = '2026-02-30T00:00:00.000Z';
    assert.throws(() => guardarEstructura('CLOCK', invalida), /fechas/);
  } finally { w.localStorage.setItem('timia_plan_configs', configuracionesAntes); }
  // tym.work.participate desapareció: ahora es responsable asignable cualquiera
  // del proyecto que tenga acceso al módulo, no solo quien tenía ese permiso.
  assert.deepEqual(developersDelProyecto('DEMO').map(u => u.id), ['ana', 'bob', 'pm', 'lt', 'elevado']);
  const ambiguous = estructuraConResponsables(inicial.entregables, original, [ana, dev('duplicada', 'Ana'), bob]);
  assert.equal(ambiguous[0].activities[0].responsableId, undefined, 'Nombre duplicado no inventa responsable');
  await render();
  const seguimiento = () => container.querySelector<HTMLElement>('[aria-label="Seguimiento operativo T&M"]')!;
  assert.ok(seguimiento().textContent?.includes('Entregables activos'));
  assert.equal(container.textContent?.includes('Almacenamiento local.'), false);
  // Al entrar, el PM —que es integrante del proyecto— arranca en "Mi trabajo",
  // no en Panorama General.
  assert.equal(select('Visualizar trabajo de').value, '__mio');
  assert.deepEqual(Array.from(select('Visualizar trabajo de').options).map(o => o.textContent),
    ['Panorama General', 'Mi trabajo', 'Ana', 'Bob', 'LT', 'Elevado']);
  // El Foco de seguimiento se quitó: el desglose de bloqueantes vive ahora en el
  // modal que abre su tarjeta. En Panorama se ve la etapa de Bob.
  await change(select('Visualizar trabajo de'), '');
  await click('Ver desglose: Etapas bloqueadas');
  const modalBloq = container.querySelector<HTMLElement>('[role="dialog"][aria-label="Etapas bloqueadas"]');
  assert.ok(modalBloq?.textContent?.includes('Etapa Bob'), 'El desglose de bloqueadas muestra la etapa de Bob');
  await click('Cerrar', modalBloq!);
  const before = snapshot();
  assert.equal(container.querySelectorAll('#tym-panel-activas input').length, 0, 'Panorama sin edición de nombres/pesos');
  assert.equal(section('Entregable 1').style.borderLeftColor, 'rgb(220, 38, 38)', 'Bloqueante domina a alerta en panorama');
  assert.ok(section('Entregable 1').textContent?.includes('Alertas: 1'));
  assert.ok(section('Entregable 1').textContent?.includes('Bloqueantes: 1'));
  assert.equal(container.querySelector('[aria-label^="Actualizar avance"]') === null, true);
  await click('Desplegar actividad 1.1');
  assert.equal(container.querySelector('[aria-label^="Eliminar etapa"]') === null, true, 'Panorama no elimina etapas');
  await click('Desplegar actividad 1.1');
  await click('Desplegar entregable 2');
  assert.ok(select('Responsable del entregable 2'));
  await change(select('Responsable del entregable 2'), 'ana');
  assert.equal(stored().entregables[1].responsableId, 'ana');
  assert.ok(select('Responsable del entregable 2'), 'El permiso tym.assign conserva la reasignación en panorama');
  await change(select('Responsable de la actividad 2.1'), 'ana');
  assert.equal(tracking().tareas.find(t => t.id === 'u1')?.responsable, 'Ana');
  await waitWrites();
  // Esto afirmaba lo contrario —"estructura nunca se envía al servidor"— y se
  // quedó afirmándolo después de que cambiáramos justo eso. Mientras la
  // estructura vivía solo en el navegador, el frente no era compartido: lo que
  // montaba una persona no existía para su equipo, y a Omar no le aparecía
  // nada de lo que hacía Yudy. Ahora viaja, y esta prueba lo vigila.
  assert.ok(requests.some(r => r.url.endsWith('timia_plan_configs')), 'La estructura del frente T&M viaja al servidor');
  requests.length = 0;
  const afterAssignment = snapshot();
  const tab = container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!;
  await act(async () => { tab.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'End', bubbles: true })); });
  assert.equal(w.document.activeElement, container.querySelector('#tym-tab-kanban'));
  await act(async () => {
    container.querySelector('#tym-tab-kanban')!.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  });
  assert.equal(w.document.activeElement, container.querySelector('#tym-tab-activas'));
  const panel = await report();
  assert.ok(seguimiento(), 'Resumen compartido en Reporte Histórico');
  assert.equal(panel.querySelectorAll('section[aria-label^="Entregable "]').length, 2, 'Un árbol por developer con etapas, sin padres vacíos');
  assert.equal(panel.querySelectorAll('section[aria-label^="Actividad "]').length, 3);
  assert.equal(snapshot(), afterAssignment);
  assert.ok(panel.textContent?.includes('Peso: 60%'));
  assert.ok(panel.textContent?.includes('no versiones históricas guardadas'));
  await click('Tareas Activas');
  await change(select('Visualizar trabajo de'), 'ana');
  assert.equal(seguimiento().textContent?.includes('Etapa Bob'), false, 'Seguimiento no revela etapas de terceros');
  assert.equal(section('Entregable 1').style.borderLeftColor, 'rgb(217, 119, 6)', 'Criticidad respeta las etapas visibles');
  assert.ok(section('Entregable 1').textContent?.includes('Bloqueantes: 0'), 'No filtra al usuario incidencias ajenas');
  assert.ok(boton('Editar entregable 2'));
  assert.equal(boton('Editar entregable 1') === null, true, 'Contenedor de Bob no editable');
  assert.ok(boton('Editar actividad 1.1'));
  assert.equal(boton('Editar actividad 1.2') === null, true, 'Actividad ajena solo contexto');
  assert.equal(container.querySelectorAll('section[aria-label^="Entregable "]').length, 3, 'No muestra entrega exclusiva de Bob');
  await click('Desplegar actividad 1.1');
  assert.ok(boton('Editar etapa 1.1.1'));
  assert.equal(boton('Editar etapa 1.1.2') === null, true);
  assert.ok(section('Actividad 1.1').textContent?.includes('Sin fecha registrada'));
  assert.ok(container.textContent?.includes('Suma correcta: 100%'));
  assert.ok(container.textContent?.includes('total de toda la actividad'));
  const bobOriginal = structuredClone(stored().entregables[0].activities[1]);
  const foreignStage = structuredClone(stored().entregables[0].activities[0].etapas![1]);
  await renombrar('actividad', '1.1', 'Trabajo Ana renombrado');
  await change(input('Peso de la etapa 1.1.1'), '35');
  assert.deepEqual(stored().entregables[0].activities[1], bobOriginal);
  assert.deepEqual(stored().entregables[0].activities[0].etapas![1], foreignStage);
  assert.equal(tracking().tareas.find(t => t.id === 'a1')?.nombre, 'Trabajo Ana renombrado');
  assert.deepEqual(tracking().historial.b1, original.historial.b1);
  await waitWrites();
  requests.length = 0;
  await renombrar('etapa', '1.1.1', 'Etapa propia editada');
  await waitWrites();
  // Renombrar cambia la estructura, así que la estructura también viaja. Antes
  // solo se sincronizaba la tarjeta y el nombre nuevo se quedaba en el
  // navegador de quien renombró: el resto del equipo seguía viendo el viejo.
  const destinos = [...new Set(requests.filter(r => r.method === 'PUT').map(r => r.url.split('/').pop()))].sort();
  assert.deepEqual(destinos, ['timia_kanban_tasks', 'timia_plan_configs'],
    'Renombrar sincroniza la tarjeta y la estructura');
  const current = snapshot();
  await report();
  await change(select('Visualizar trabajo de'), 'bob');
  assert.equal(container.querySelectorAll('#tym-panel-historico input, #tym-panel-historico select, #tym-panel-historico textarea, #tym-panel-historico form').length, 0);
  await change(select('Visualizar trabajo de'), '');
  assert.equal(snapshot(), current, 'Filtrar y consultar no guarda');
  assert.notEqual(current, before);
  console.log('OK: equipo por rol efectivo, panorama, regularización, filtros y contenedores mixtos');

  await render(ana);
  assert.equal(!!container.querySelector('select[aria-label="Visualizar trabajo de"]'), false);
  assert.equal(boton('Editar entregable 1'), null);
  await click('Notas del entregable 1');
  assert.equal(!!container.querySelector('textarea[aria-label="Notas del entregable"]'), false, 'Notas de contexto solo lectura');
  assert.equal(!!container.querySelector('[role="dialog"] button[type="submit"]'), false);
  await click('Cerrar');
  assert.ok(section('Actividad 1.1').textContent?.includes('Trabajo Ana renombrado'));
  assert.equal(!!container.querySelector('select[aria-label="Responsable de la actividad 1.1"]'), false, 'Developer no ve selector de responsable');
  assert.ok(section('Actividad 1.1').textContent?.includes('Responsable: Ana'));
  assert.equal(section('Actividad 1.2').querySelector('[aria-label^="Actualizar avance"]'), null, 'Etapa propia no permite avance de actividad ajena');
  await click('Desplegar actividad 1.2');
  assert.ok(boton('Editar etapa 1.2.1'));
  await renombrar('etapa', '1.2.1', 'Etapa propia bajo Bob');
  await click('Agregar etapa', section('Actividad 1.2'));
  assert.equal(stored().entregables[0].activities[1].etapas!.at(-1)!.responsableId, 'ana');
  assert.equal(stored().entregables[0].activities[1].responsableId, 'bob', 'Crear etapa propia no cambia dueño de actividad ajena');
  await click('Actualizar avance de Trabajo Ana renombrado');
  const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
  assert.equal(dialog.querySelector('#tym-resp2'), null, 'Developer no reasigna al actualizar avance');
  assert.equal(dialog.querySelector('[aria-label="Responsable actual de la actividad"]')?.textContent, 'Ana');
  await click('75%', dialog);
  await change(dialog.querySelector('textarea')!, 'Avance conservado');
  await click('Guardar avance', dialog);
  assert.equal(tracking().tareas.find(t => t.id === 'a1')?.pct, 75);
  assert.equal(tracking().historial.a1[0].nota, 'Avance conservado');
  assert.equal(tracking().historial.a1[0].de, 25);
  assert.deepEqual(tracking().historial.b1, original.historial.b1);

  const sinCrear = snapshot();
  await click('Agregar entregable', container, false);
  await change(textarea('Descripción del entregable'), 'Borrador cancelado');
  await click('Cancelar');
  assert.equal(snapshot(), sinCrear);
  await click('Agregar entregable', container, false);
  await change(textarea('Descripción del entregable'), 'Alcance del nuevo entregable\nDescripción secundaria');
  await change(select('Estado del nuevo elemento'), 'backlog');
  await click('Crear elemento');
  const nuevo = stored().entregables.at(-1)!;
  assert.equal(nuevo.responsableId, 'ana');
  assert.equal(nuevo.descripcion, 'Alcance del nuevo entregable\nDescripción secundaria');
  const entregaNueva = section('Entregable 4');
  assert.ok(entregaNueva.textContent?.includes(nuevo.descripcion!));
  const editarEntrega = boton('Editar entregable 4')!;
  editarEntrega.focus();
  await click('Editar entregable 4');
  assert.ok(w.document.activeElement === input('Nombre del entregable 4'), 'Foco inicial en el editor');
  await change(textarea('Descripción del entregable'), 'No guardar');
  // El último control enfocable del diálogo es ahora el botón de cerrar; desde
  // él, Tab vuelve al primero (el foco no se sale del diálogo).
  const ultimoControl = container.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Cerrar"]')!;
  ultimoControl.focus();
  await act(async () => { ultimoControl.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); });
  assert.ok(w.document.activeElement === input('Nombre del entregable 4'), 'El foco no sale del diálogo');
  await act(async () => { w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.ok(w.document.activeElement === editarEntrega, 'Restauración de foco');
  assert.equal(stored().entregables.at(-1)!.descripcion, nuevo.descripcion);
  await click('Editar entregable 4');
  await change(textarea('Descripción del entregable'), '');
  await click('Guardar cambios');
  assert.equal(stored().entregables.at(-1)!.descripcion, '');
  assert.equal(entregaNueva.querySelector('h3')!.parentElement!.parentElement!.querySelector('p'), null, 'Sin párrafo vacío de subtítulo');
  await click('Editar entregable 4');
  await change(textarea('Descripción del entregable'), 'Descripción editada');
  await click('Guardar cambios');
  await click('Notas del entregable 4');
  await change(textarea('Notas del entregable'), 'Nota local del entregable');
  await click('Guardar cambios');
  await click('Notas del entregable 4');
  await change(textarea('Notas del entregable'), 'Nota cancelada');
  await click('Cerrar');
  assert.equal(stored().entregables.at(-1)!.notas, 'Nota local del entregable');
  await click('Agregar actividad', entregaNueva);
  const actNueva = stored().entregables.at(-1)!.activities[0];
  assert.equal(actNueva.responsableId, 'ana');
  assert.equal(tracking().tareas.find(t => t.id === actNueva.id)?.pct, 0);
  assert.equal(tracking().tareas.find(t => t.id === actNueva.id)?.responsable, 'Ana');
  await click('Agregar etapa', section('Actividad 4.1'), false);
  assert.ok(input('Fecha de inicio de la etapa').value);
  assert.equal(!!container.querySelector('textarea[aria-label="Justificación de Revisión"]'), false, 'Incidencia solo en Revisión');
  const antesRevision = snapshot();
  await change(select('Estado de la etapa en formulario'), 'review');
  assert.equal(select('Tipo de incidencia').value, '', 'No se inventa el tipo de incidencia');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
  assert.equal(snapshot(), antesRevision, 'Revisión sin campos obligatorios no guarda');
  await change(textarea('Justificación de Revisión'), 'Esperando revisión del cliente');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
  assert.equal(snapshot(), antesRevision, 'Justificación sin tipo no guarda');
  await change(select('Tipo de incidencia'), 'alerta');
  await click('Crear elemento');
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![0].responsableId, 'ana');
  const creada = stored().entregables.at(-1)!.activities[0].etapas![0].creada!;
  const estadoInicial = stored().entregables.at(-1)!.activities[0].etapas![0].estadoDesde;
  assert.ok(estadoInicial);
  assert.ok(Number.isFinite(new Date(creada).getTime()));
  assert.ok(container.querySelector(`time[datetime="${creada}"]`));
  assert.ok(section('Actividad 4.1').textContent?.includes('Alerta: Esperando revisión del cliente'));
  assert.ok(section('Entregable 4').textContent?.includes('Alertas: 1'));
  assert.equal(stored().entregables[0].activities[0].etapas![0].creada, undefined, 'No fecha retrospectiva');
  assert.deepEqual(metadatosFecha('2026-01-01', new Date(2026, 2, 2, 23)), { fecha: '2026-01-01', dias: 60 });
  assert.equal(metadatosFecha('2026-03-09', new Date(2026, 2, 10)).dias, 1, 'Días naturales incluso con cambios de horario');
  assert.equal(metadatosFecha('2027-01-01', new Date(2026, 2, 2)).dias, 0, 'Sin antigüedad negativa');
  await click('Editar etapa 4.1.1');
  await editarHtml('<p>Revisar <a href="https://example.test/pr">PR</a><script>alert(1)</script><a href="javascript:alert(1)">No</a></p>');
  await change(textarea('Justificación de Revisión'), 'Bloqueo actualizado');
  await change(select('Tipo de incidencia'), 'bloqueante');
  const antesFechas = snapshot();
  await change(input('Fecha fin de la etapa'), '2020-01-01');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
  assert.equal(snapshot(), antesFechas, 'No guarda fecha fin anterior al inicio');
  await change(input('Fecha fin de la etapa'), '2027-01-01');
  await click('Guardar cambios');
  assert.ok(section('Entregable 4').textContent?.includes('Bloqueantes: 1'));
  assert.equal(section('Entregable 4').style.borderLeftColor, 'rgb(220, 38, 38)');
  assert.ok(section('Actividad 4.1').textContent?.includes('Bloqueante: Bloqueo actualizado'));
  assert.ok(section('Actividad 4.1').textContent?.includes('2027-01-01'));
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![0].creada, creada);
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![0].estadoDesde, estadoInicial,
    'Editar nombre, fechas y tipo dentro de Revisión conserva reloj');
  const enlace = section('Actividad 4.1').querySelector<HTMLAnchorElement>('a')!;
  assert.equal(enlace.href, 'https://example.test/pr');
  assert.equal(enlace.textContent, 'PR');
  assert.equal(enlace.rel, 'noopener noreferrer');
  assert.equal(section('Actividad 4.1').querySelectorAll('script, a[href^="javascript:"]').length, 0);
  await click('Editar etapa 4.1.1');
  await change(select('Estado de la etapa en formulario'), 'in-progress');
  await click('Guardar cambios');
  assert.equal(section('Actividad 4.1').querySelector('[role="note"]'), null, 'Alerta vacía no se dibuja');
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![0].alerta, 'Bloqueo actualizado', 'Salir de Revisión conserva detalle');
  assert.ok(section('Entregable 4').textContent?.includes('Bloqueantes: 0'));
  const antesCambioRapido = snapshot();
  await change(select('Estado de la etapa 4.1.1'), 'review');
  assert.ok(container.querySelector('[role="dialog"]'));
  assert.equal(snapshot(), antesCambioRapido, 'El selector no persiste Revisión sin confirmación');
  assert.equal(textarea('Justificación de Revisión').value, 'Bloqueo actualizado');
  await click('Cancelar');
  assert.equal(snapshot(), antesCambioRapido);
  await click('Agregar etapa', section('Actividad 4.1'));
  const etapaExtra = stored().entregables.at(-1)!.activities[0].etapas![1];
  const antesEliminar = snapshot();
  await click('Eliminar etapa 4.1.2');
  await click('Cancelar');
  assert.equal(snapshot(), antesEliminar, 'Cancelar eliminación no modifica datos');
  await click('Eliminar etapa 4.1.2');
  const protoBorrado = w.Storage.prototype;
  const guardarAntesBorrado = protoBorrado.setItem;
  try {
    protoBorrado.setItem = function(key, value) {
      if (key === 'timia_plan_configs') throw new w.DOMException('No se pudo eliminar', 'QuotaExceededError');
      guardarAntesBorrado.call(this, key, value);
    };
    await click('Eliminar etapa');
    assert.ok(container.querySelector('[role="dialog"] [role="alert"]'));
    assert.equal(snapshot(), antesEliminar, 'No simula eliminación guardada');
    assert.ok(adminStore.getKanbanTasks().some(t => t.tym?.nodoId === etapaExtra.id));
  } finally { protoBorrado.setItem = guardarAntesBorrado; }
  await click('Reintentar guardado', container.querySelector('[role="dialog"]')!);
  assert.equal(!!container.querySelector('[role="dialog"]'), false);
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas!.length, 2);
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![1].visible, false);
  assert.equal(adminStore.getKanbanTasks().find(t => t.tym?.nodoId === etapaExtra.id)?.tym?.visible, false);
  assert.equal(stored().entregables.at(-1)!.activities[0].etapas![0].peso, 100, 'No redistribuye pesos al eliminar');
  assert.equal(input('Peso de la etapa 4.1.1').value, '100');
  assert.deepEqual(Object.keys(stored()).sort(), ['entregables', 'projectId']);
  assert.deepEqual(Object.keys(stored().entregables.at(-1)!).sort(), ['activities', 'descripcion', 'estado', 'id', 'label', 'notas', 'responsableId', 'visible']);
  assert.deepEqual(Object.keys(actNueva).sort(), ['etapas', 'id', 'label', 'responsableId', 'visible']);
  assert.equal(JSON.stringify(stored()).includes('startWeek'), false);
  assert.equal(JSON.stringify(stored()).includes('tareaId'), false);
  await click('Actualizar avance de Nueva actividad');
  await click('50%', container.querySelector('[role="dialog"]')!);
  await click('Guardar avance');
  assert.equal(tracking().tareas.find(t => t.id === actNueva.id)?.pct, 50);
  assert.equal(tracking().historial[actNueva.id!][0].de, 0);
  const persisted = snapshot();
  await render(ana);
  assert.equal(snapshot(), persisted);
  await change(input('Fecha fin del reporte'), '2027-01-01');
  await report();
  assert.ok(container.textContent?.includes('Descripción editada'));
  assert.ok(container.textContent?.includes('Nota local del entregable'));
  assert.ok(container.querySelector(`time[datetime="${creada}"]`));
  assert.ok(container.textContent?.includes('50%'));
  assert.equal(container.textContent?.includes('Entrega solo Bob'), false);
  assert.equal(container.textContent?.includes('Avance real'), false);
  assert.equal(container.textContent?.includes('Tareas cerradas'), false);
  console.log('OK: developer solo propio, responsables restringidos, creación, avance e historial tras recarga');

  await render(lt);
  await change(select('Visualizar trabajo de'), 'bob');
  await click('Desplegar entregable 2');
  await click('Actualizar avance de Local sin seguimiento');
  assert.ok(container.querySelector('#tym-resp2'), 'Líder conserva el selector de responsable al actualizar avance');
  await click('25%', container.querySelector('[role="dialog"]')!);
  await click('Guardar avance');
  assert.equal(tracking().tareas.filter(t => t.id === 'local').length, 1);
  assert.equal(tracking().tareas.find(t => t.id === 'local')?.pct, 25);
  await click('Desplegar actividad 1.1');
  await change(select('Responsable de la etapa 1.1.1'), 'ana');
  assert.equal(stored().entregables[0].activities[0].etapas![1].responsableId, 'ana');
  assert.equal(stored().entregables[0].responsableId, 'bob');
  assert.equal(stored().entregables[0].activities[0].responsableId, 'ana');
  await change(select('Responsable de la actividad 1.1'), 'ana');
  assert.equal(stored().entregables[0].activities[1].responsableId, 'ana');
  assert.equal(tracking().tareas.find(t => t.id === 'b1')?.responsable, 'Ana');
  assert.equal(!!container.querySelector('section[aria-label="Actividad 1.1"]'), false);
  await waitWrites();
  // Reasignar responsables toca la estructura, así que la estructura también
  // sale: antes se quedaba en el navegador de quien reasignó.
  assert.ok(requests.every(r => r.url.endsWith('timia_tym_planes') || r.url.endsWith('timia_kanban_tasks')
    || r.url.endsWith('timia_plan_configs')));
  requests.length = 0;
  console.log('OK: LT por developer, inicialización de seguimiento local y reasignación sin perder contexto');

  const expectedLocal = stored();
  const originalClosed = structuredClone(closed);
  await act(async () => { await loadStateFromApi(); });
  assert.deepEqual(stored(), expectedLocal);
  assert.deepEqual(adminStore.getPlanConfigs(), { CERRADO: closed });
  assert.equal(adminStore.getPlanConfig('DEMO'), null);
  assert.equal(adminStore.getProjectCronogramas('DEMO').length, 0);
  assert.throws(() => guardarEstructura('CERRADO', []), /cronograma existente/);
  await act(async () => { await persistRefresh('timia_plan_configs'); });
  assert.deepEqual(stored(), expectedLocal);
  await act(async () => { adminStore.savePlanConfig('CERRADO', { ...closed, totalWeeks: 5 }); });
  await waitWrites();
  // Antes se afirmaba que solo viajaba CERRADO: las estructuras T&M se
  // filtraban al salir y por eso el frente de cada quien moría en su navegador.
  // Ahora viajan las dos.
  assert.deepEqual(Object.keys(JSON.parse(String(requests.find(r => r.method === 'PUT')!.body)).value).sort(),
    ['CERRADO', 'DEMO']);
  assert.deepEqual(stored(), expectedLocal);
  assert.equal(adminStore.getPlanConfig('CERRADO')?.totalWeeks, 5);
  const beacons: Blob[] = [];
  Object.defineProperty(w.navigator, 'sendBeacon', { configurable: true, value: (_url: string, body: Blob) => { beacons.push(body); return true; } });
  await act(async () => { adminStore.savePlanConfigs({ CERRADO: closed }); });
  w.dispatchEvent(new w.Event('beforeunload'));
  assert.equal(beacons.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(await beacons[0].text()).value).sort(), ['CERRADO', 'DEMO']);
  await waitWrites();
  denyNextWrite = true;
  await act(async () => { adminStore.savePlanConfig('CERRADO', closed); });
  await waitWrites();
  assert.deepEqual(stored(), expectedLocal);
  await act(async () => { persist.clearError(); });
  assert.deepEqual(closed, originalClosed);
  const realActual = leerPlan('DEMO');
  w.localStorage.setItem('timia_tym_planes', JSON.stringify({ DEMO: {
    ...realActual, tareas: [...realActual.tareas, { id: 'posterior', nombre: 'Agregada después', bloque: 'General', pct: 0, estado: 'in-progress', creada: '2026-01-01' }],
  } }));
  const reconciliada = leerEstructura(leerPlan('DEMO'));
  assert.equal(reconciliada.entregables.flatMap(e => e.activities).filter(a => a.id === 'posterior').length, 1);
  guardarEstructura('DEMO', reconciliada.entregables);
  assert.deepEqual(leerEstructura(leerPlan('DEMO')), reconciliada);

  // El responsable del banco viaja con el entregable: es texto libre porque la
  // contraparte no es un usuario de la herramienta.
  const conBanco = reconciliada.entregables.map((e, i) => i ? e : { ...e, responsableBanco: 'Juan Pablo Arévalo' });
  guardarEstructura('DEMO', conBanco);
  assert.equal(leerEstructura(leerPlan('DEMO')).entregables[0].responsableBanco, 'Juan Pablo Arévalo');
  // Y si lo que hay guardado no es texto, se rechaza la estructura entera en
  // vez de llegar a la vista con un objeto donde se espera un nombre.
  const planes = JSON.parse(w.localStorage.getItem('timia_plan_configs') ?? '{}');
  const sucia = JSON.parse(JSON.stringify(planes.DEMO));
  sucia.entregables[0].responsableBanco = { nombre: 'no es texto' };
  w.localStorage.setItem('timia_plan_configs', JSON.stringify({ ...planes, DEMO: sucia }));
  assert.throws(() => leerEstructura(leerPlan('DEMO')), /no es válida/);
  w.localStorage.setItem('timia_plan_configs', JSON.stringify(planes));
  guardarEstructura('DEMO', reconciliada.entregables);
  console.log('OK: API activa, refresh, guardado cerrado, beacon y recuperación 403 conservan estructura local');

  await render(ana);
  const backup = snapshot()!;
  const storagePrototype = w.Storage.prototype;
  const originalSet = storagePrototype.setItem;
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_plan_configs') throw new w.DOMException('Almacenamiento lleno', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await renombrar('actividad', '1.1', 'Edición pendiente');
    assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('Almacenamiento lleno'));
    assert.ok(container.querySelector('[role="dialog"] [role="alert"]'), 'Editor conserva el error y ofrece reintento sin cerrarse');
    assert.equal(input('Nombre de la actividad 1.1').value, 'Edición pendiente');
    assert.equal(snapshot(), backup);
  } finally { storagePrototype.setItem = originalSet; }
  await click('Reintentar guardado');
  assert.equal(!!container.querySelector('[role="alert"]'), false);
  assert.equal(stored().entregables[0].activities[0].label, 'Edición pendiente');
  assert.equal(tracking().tareas.find(t => t.id === 'a1')?.nombre, 'Edición pendiente');

  await render(pm);
  await change(select('Visualizar trabajo de'), 'ana');
  const count = tracking().tareas.length;
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_tym_planes') throw new w.DOMException('Seguimiento lleno', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await click('Agregar actividad', section('Entregable 1'));
    assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('Seguimiento lleno'));
    assert.equal(select('Visualizar trabajo de').disabled, true, 'No pierde pendiente cambiando developer');
    assert.equal(tracking().tareas.length, count);
  } finally { storagePrototype.setItem = originalSet; }
  const pendingId = stored().entregables[0].activities.at(-1)!.id;
  await click('Reintentar guardado');
  assert.equal(tracking().tareas.filter(t => t.id === pendingId).length, 1);
  assert.equal(tracking().tareas.length, count + 1);
  assert.equal(select('Visualizar trabajo de').disabled, false);
  const historyCount = tracking().historial.a1.length;
  await click('Actualizar avance de Edición pendiente');
  await change(container.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!, 'Nota con reintento');
  try {
    storagePrototype.setItem = function(key, value) {
      if (key === 'timia_tym_planes') throw new w.DOMException('Seguimiento lleno', 'QuotaExceededError');
      originalSet.call(this, key, value);
    };
    await click('Guardar avance');
    assert.equal(container.querySelector('[role="dialog"]') !== null, true, 'Conserva el panel y el contexto tras el fallo');
    assert.equal(tracking().historial.a1.length, historyCount);
  } finally { storagePrototype.setItem = originalSet; }
  await click('Reintentar guardado');
  assert.equal(tracking().historial.a1.length, historyCount + 1);
  assert.equal(tracking().historial.a1[0].nota, 'Nota con reintento');
  await click('Cancelar', container.querySelector('[role="dialog"]') as HTMLElement);
  assert.equal(w.localStorage.getItem('timia_tym_planes')!.includes('responsableId'), false);
  await waitWrites();
  const valid = snapshot()!;
  const estructuraValida: EstructuraTym = JSON.parse(valid).DEMO;
  for (const [campo, valor] of [['descripcion', 7], ['notas', []]] as const) {
    const invalida = structuredClone(estructuraValida);
    Reflect.set(invalida.entregables[0], campo, valor);
    assert.throws(() => guardarEstructura('DEMO', invalida.entregables), /textos, fechas/);
    assert.equal(snapshot(), valid, 'No escribe campos de texto inválidos');
    w.localStorage.setItem('timia_plan_configs', JSON.stringify({ ...JSON.parse(valid), DEMO: invalida }));
    assert.throws(() => leerEstructura(leerPlan('DEMO')), /no es válida/);
    w.localStorage.setItem('timia_plan_configs', valid);
  }
  for (const [campo, valor] of [['alerta', {}], ['creada', '2026-02-30'], ['creada', 'ayer']] as const) {
    const invalida = structuredClone(estructuraValida);
    Reflect.set(invalida.entregables[0].activities[0].etapas![0], campo, valor);
    assert.throws(() => guardarEstructura('DEMO', invalida.entregables), /textos, fechas/);
    assert.equal(snapshot(), valid);
    w.localStorage.setItem('timia_plan_configs', JSON.stringify({ ...JSON.parse(valid), DEMO: invalida }));
    assert.throws(() => leerEstructura(leerPlan('DEMO')), /no es válida/);
    w.localStorage.setItem('timia_plan_configs', valid);
  }
  for (const corrupto of ['{', '[]', JSON.stringify({ DEMO: { projectId: 'DEMO', entregables: [{ id: 'x', label: 'Mal', responsableId: 2, activities: [] }] } })]) {
    w.localStorage.setItem('timia_plan_configs', corrupto);
    await render(pm);
    assert.ok(container.querySelector('[role="alert"]'));
    assert.equal(!!container.querySelector('input'), false);
    assert.equal(snapshot(), corrupto);
    await report();
    assert.equal(snapshot(), corrupto);
  }
  w.localStorage.setItem('timia_plan_configs', valid);
  const originalGet = storagePrototype.getItem;
  try {
    storagePrototype.getItem = function(key) {
      if (key === 'timia_plan_configs') throw new w.DOMException('Acceso denegado', 'SecurityError');
      return originalGet.call(this, key);
    };
    await render(pm);
    assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('Acceso denegado'));
  } finally { storagePrototype.getItem = originalGet; }
  console.log('OK: cuota, escritura parcial, reintento idempotente y datos corruptos sin sobrescritura silenciosa');

  await render(null);
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('No tienes acceso'));
  await render(equipo.find(u => u.id === 'externo')!);
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('No tienes acceso'));
  await render(pm, 'INEXISTENTE');
  assert.ok(container.querySelector('[role="alert"]'));
  await render({ ...pm, role: 'developer' });
  assert.equal(!!container.querySelector('select[aria-label="Visualizar trabajo de"]'), false);
  assert.equal(container.querySelectorAll('section[aria-label^="Entregable "]').length, 0);
  await act(async () => { root.render(null); });
  sesion = bob;
  await act(async () => { root.render(<AuthProvider><CrearTareas projectId="DEMO" onListo={() => {}}/></AuthProvider>); });
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('gestión inicial'));
  assert.equal(container.querySelectorAll('input, select, button').length, 0, 'Developer no accede al editor inicial de todo el proyecto');
  await act(async () => { root.render(null); });
  sesion = pm;
  await act(async () => { root.render(<AuthProvider><CrearTareas projectId="DEMO" onListo={() => {}}/></AuthProvider>); });
  const opcionesIniciales = Array.from(container.querySelectorAll<HTMLOptionElement>('#tym-resp option')).map(o => o.value);
  // Responsables asignables: cualquiera del proyecto con acceso al módulo,
  // ya no solo quien tenía tym.work.participate.
  assert.deepEqual(opcionesIniciales, ['', 'Ana', 'Bob', 'PM', 'LT', 'Elevado']);
  await render(lt);
  // lt es integrante del proyecto: por defecto arranca en "Mi trabajo". El
  // resto del flujo necesita ver y editar todo, así que pasa a Panorama.
  assert.equal(select('Visualizar trabajo de').value, '__mio');
  await change(select('Visualizar trabajo de'), '');
  await change(select('Responsable del entregable 1'), 'ana');
  await change(select('Responsable de la actividad 1.1'), 'bob');
  await click('Desplegar actividad 1.1');
  await change(select('Responsable de la etapa 1.1.1'), 'bob');
  assert.equal(stored().entregables[0].responsableId, 'ana');
  assert.equal(stored().entregables[0].activities[0].responsableId, 'bob');
  assert.equal(stored().entregables[0].activities[0].etapas![0].responsableId, 'bob');
  // La etapa s2 era de Bob y el entregable era de Bob: reasignar el entregable a
  // Ana la arrastró (cascada del Bug 2). Reasignar luego su hermana s1 no la toca.
  // s2 era de Ana; reasignar su actividad 1.1 a Bob la arrastró a Bob (cascada
  // del Bug 2). Reasignar luego la etapa hermana s1 no la vuelve a tocar.
  assert.equal(stored().entregables[0].activities[0].etapas![1].responsableId, 'bob', 'La cascada de la actividad movió la etapa; reasignar su hermana no la cambia');
  assert.equal(tracking().tareas.find(t => t.id === 'a1')?.responsable, 'Bob');
  assert.equal(container.querySelectorAll('#tym-panel-activas input').length, 0, 'LT en panorama no edita nombres o pesos');
  assert.equal(!!container.querySelector('[aria-label^="Actualizar avance"]'), false);
  await report();
  await click('Tareas Activas');
  await waitWrites();

  await render(ana);
  const matrix = currentMatrix();
  const conConsulta = { ...matrix, developer: [...matrix.developer, 'tym.work.view_all'] };
  await act(async () => { saveMatrix(conConsulta); });
  assert.ok(select('Visualizar trabajo de'));
  await change(select('Visualizar trabajo de'), 'bob');
  // Los pares propio/ajeno de estructura desaparecieron: un developer que puede
  // consultar el trabajo de otra persona también puede editarlo. Lo que sigue
  // siendo de solo consulta es Panorama General, por ser una vista agregada y
  // no el trabajo de alguien en concreto.
  const acciones = () => [...container.querySelectorAll('#tym-panel-activas button')]
    .map(b => b.textContent?.trim() ?? '');
  assert.ok(acciones().some(t => t.includes('Editar')), 'Editar trabajo ajeno ya está permitido');
  assert.ok(acciones().some(t => t.includes('Actualizar avance')), 'Y avanzarlo');
  assert.ok(acciones().some(t => t.includes('Agregar actividad')), 'Y crear dentro de lo ajeno');
  await change(select('Visualizar trabajo de'), '');
  assert.equal(container.querySelectorAll('#tym-panel-activas input, select[aria-label^="Responsable"]').length, 0,
    'Panorama General sigue siendo de consulta');
  await report();
  await click('Tareas Activas');
  // '' es Panorama General desde que "Mi trabajo" tiene su propio valor.
  await change(select('Visualizar trabajo de'), '__mio');
  assert.ok(boton('Editar entregable 1'), 'Regresa a Mi trabajo editable');
  await change(select('Visualizar trabajo de'), 'bob');
  await act(async () => { saveMatrix(matrix); });
  assert.equal(container.querySelector('select[aria-label="Visualizar trabajo de"]') === null, true, 'Revocacion inmediata elimina el filtro');
  assert.ok(section('Entregable 1').textContent?.includes(stored().entregables[0].label));
  await act(async () => { saveMatrix(conConsulta); });
  assert.equal(select('Visualizar trabajo de').value, '__mio', 'Rehabilitar no recupera la seleccion ajena revocada: vuelve al default propio');
  await waitWrites();
  const matrixWrite = requests.filter(r => r.url.endsWith('timia_role_permissions') && r.method === 'PUT').at(-1)!;
  assert.ok(JSON.parse(String(matrixWrite.body)).value.developer.includes('tym.work.view_all'));
  assert.ok(JSON.parse(String(matrixWrite.body)).value._catalog.includes('tym.access'));

  await render(pm);
  await change(select('Visualizar trabajo de'), 'bob');
  await act(async () => { saveMatrix({ ...matrix, pm: matrix.pm.filter(p => p !== 'tym.work.view_all') }); });
  assert.equal(container.querySelector('select[aria-label="Visualizar trabajo de"]') === null, true, 'PM sin permiso solo ve lo propio');
  assert.equal(container.querySelectorAll('section[aria-label^="Entregable "]').length, 0);
  await render(lt);
  await act(async () => { saveMatrix({ ...matrix, tech_lead: matrix.tech_lead.filter(p => p !== 'tym.work.view_all') }); });
  assert.equal(container.querySelector('select[aria-label="Visualizar trabajo de"]') === null, true);
  assert.equal(container.querySelectorAll('section[aria-label^="Entregable "]').length, 0, 'LT restringido no salta filtro de consulta');
  await waitWrites();
  assert.equal(persist.pendingWrites, 0, 'No quedan escrituras pendientes al finalizar');
  await act(async () => { root.render(null); saveMatrix(matrix); });
  await waitWrites();
  const planAntesDeRechazo = leerPlan('DEMO');
  w.localStorage.setItem('timia_tym_planes', JSON.stringify({ DEMO: {
    ...planAntesDeRechazo, tareas: planAntesDeRechazo.tareas.map((t, i) => i ? t : { ...t, estado: t.estado === 'review' ? 'backlog' : 'review' }),
  } }));
  requests.length = 0;
  denyNextKanban = true;
  sesion = ana;
  await act(async () => { root.render(<AuthProvider><KanbanBoard userRole="developer" setUserRole={() => {}}/></AuthProvider>); });
  await waitWrites();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)); });
  assert.equal(requests.filter(r => r.url.endsWith('timia_kanban_tasks') && r.method === 'PUT').length, 0, 'El tablero cerrado no reconcilia ni escribe tarjetas T&M');
  assert.equal(persist.pendingWrites, 0);
  for (const r of requests.filter(r => r.url.endsWith('timia_kanban_tasks') && r.method === 'PUT')) {
    const payload = JSON.parse(String(r.body)).value;
    assert.ok(payload.every((t: Record<string, unknown>) => !('entregables' in t) && !('activities' in t) && !('etapas' in t)));
  }
  await act(async () => { persist.clearError(); });
  // Las advertencias de act() son ruido del arnés, no de la aplicación: avisan
  // de que una actualización de estado llegó fuera del act() que la esperaba,
  // cosa que pasa cuando una escritura se reintenta con backoff y el reintento
  // cae después de la espera. Cualquier otro error de React sí tiene que
  // seguir en cero, que es para lo que existe esta comprobación.
  const erroresReales = (errors as unknown[][]).filter(e => !String(e[0]).includes('not wrapped in act'));
  assert.deepEqual(erroresReales, [], 'Sin errores React');
  console.log('OK: LT reasigna tres niveles en panorama, consulta developer sin edición, matriz API y revocacion inmediata');
  console.log('OK: sesiones sin acceso, proyectos inexistentes y usuario sin elementos');
} finally {
  await act(async () => { root.unmount(); });
  console.error = previousError;
  globalThis.fetch = previousFetch;
  dom.window.close();
}
