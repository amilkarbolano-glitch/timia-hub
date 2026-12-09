import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser } from '../src/lib/adminStore';
import type { EstructuraTym, PlanTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'localStorage', 'MouseEvent', 'Event', 'navigator']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? w : Reflect.get(w, key), configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';
const usuario = (id: string, role: AdminUser['role'], projectIds = ['A', 'B']): AdminUser => ({
  id, name: id.toUpperCase(), role, projectIds, active: true, email: `${id}@example.test`, initials: id, avatarColor: '#0d9488',
});
const ana = usuario('ana', 'developer');
const bob = usuario('bob', 'developer', ['A']);
const pm = usuario('pm', 'pm');
const admin = usuario('admin', 'platform_admin');
const users = [ana, bob, pm, admin, usuario('lt', 'tech_lead'), usuario('externo', 'developer', ['X'])];
const projects = ['A', 'B', 'X', 'CERRADO', 'INACTIVO'].map(id => ({
  id, name: `Proyecto ${id}`, active: id !== 'INACTIVO', tipo: id === 'CERRADO' ? 'cerrado' : 'tym', client: 'Demo', color: '#0d9488',
}));
w.localStorage.setItem('timia_admin_users', JSON.stringify(users));
w.localStorage.setItem('timia_admin_projects', JSON.stringify(projects));
w.localStorage.setItem('timia_project_roles', JSON.stringify({ 'pm:B': 'developer', 'admin:A': 'tech_lead' }));
const plan: PlanTym = { projectId: 'A', bloques: [], tareas: [
  { id: 'a', nombre: 'Trabajo Ana', bloque: '', responsable: 'ANA', estado: 'in-progress', pct: 25, creada: '2026-01-01' },
  { id: 'b', nombre: 'Trabajo Bob', bloque: '', responsable: 'BOB', estado: 'backlog', pct: 80, creada: '2026-01-01' },
], historial: {
  a: [{ fecha: '2026-01-02T10:00:00Z', de: 0, a: 25, quien: 'ANA' }],
  b: [{ fecha: '2026-11-27T10:00:00Z', de: 20, a: 80, quien: 'BOB' }],
} };
const estructura: EstructuraTym = { projectId: 'A', entregables: [
  { id: 'e', label: 'Entrega Bob', responsableId: 'bob', activities: [
    { id: 'a', label: 'Trabajo Ana', etapas: [{ id: 's1', label: 'Etapa Ana', responsableId: 'ana', peso: 100 }] },
    { id: 'b', label: 'Trabajo Bob', responsableId: 'bob', etapas: [{ id: 's2', label: 'Etapa Ana ajena', responsableId: 'ana', peso: 100 }] },
    { id: 'local', label: 'Sin seguimiento', responsableId: 'ana', etapas: [] },
  ] },
  { id: 'empty', label: 'Vacío Ana', responsableId: 'ana', activities: [] },
  { id: 'unassigned', label: 'Sin asignar', activities: [] },
] };
w.localStorage.setItem('timia_tym_planes', JSON.stringify({ A: plan }));
w.localStorage.setItem('timia_plan_configs', JSON.stringify({
  A: estructura, CERRADO: { projectId: 'CERRADO', totalWeeks: 2, generatedAt: '2026-01-01', entregables: [] },
}));
const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { AuthProvider, useAuth, normalizeRole } = await import('../src/contexts/AuthContext');
const { resumenesDashboardTym } = await import('../src/modules/tym/resumenDashboard');
const { proyectosDashboardTym, consultaAmpliadaTym } = await import('../src/modules/tym/responsables');
const { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, TYM_PERMISSIONS, ROLE_META, currentMatrix, saveMatrix } = await import('../src/lib/permissions');
const { menuDe, esGrupo } = await import('../src/components/Layout');
const { pathFor, parsePath } = await import('../src/lib/routes');
const DashboardTym = (await import('../src/modules/tym/DashboardTym')).default;
const RolesPermissions = (await import('../src/components/RolesPermissions')).default;
const container: HTMLElement = w.document.getElementById('root')!;
const root = createRoot(container);
const errors: unknown[] = [];
const previousError = console.error;
console.error = (...args) => { errors.push(args); previousError(...args); };
const snapshot = () => JSON.stringify(Object.fromEntries(
  Array.from({ length: w.localStorage.length }, (_, i) => w.localStorage.key(i)!).sort().map(k => [k, w.localStorage.getItem(k)]),
));
const navigation: string[] = [];
let current: AdminUser = pm;
function Session({ adminView = false }: { adminView?: boolean }) {
  const { login } = useAuth();
  React.useEffect(() => { login(current); }, []);
  return adminView ? <RolesPermissions/> : <DashboardTym onViewChange={(view, param) => navigation.push(`${view}:${param}`)}/>;
}
async function render(user = pm, adminView = false) {
  await act(async () => { root.render(null); });
  current = user;
  await act(async () => { root.render(<AuthProvider><Session adminView={adminView}/></AuthProvider>); });
}
async function change(label: string, value: string) {
  const el = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  assert.ok(el, `Falta selector ${label}`);
  await act(async () => { el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); });
}
const menuViews = (u: AdminUser) => menuDe(u.role, u).flatMap(e => esGrupo(e) ? e.items.map(i => i.view) : [e.view]);
try {
  assert.deepEqual(proyectosDashboardTym(ana).map(p => p.id), ['A', 'B']);
  assert.equal(consultaAmpliadaTym(pm, 'A'), true);
  assert.equal(consultaAmpliadaTym(pm, 'B'), false);
  assert.equal(consultaAmpliadaTym(admin, 'A'), true);
  assert.equal(consultaAmpliadaTym(admin, 'B'), false);
  assert.equal(menuViews(ana).includes('dashboard-tym'), true);
  assert.equal(menuViews(usuario('nadie', 'developer', ['CERRADO', 'INACTIVO'])).includes('dashboard-tym'), false);
  assert.equal(menuViews(usuario('nadie', 'developer', [])).includes('dashboard-tym'), false);
  for (const u of users) {
    const menu = menuDe(u.role, u);
    assert.ok(menu.length <= 6, 'Dashboard T&M no agrega exceso de entradas superiores');
    assert.ok(menu.filter(esGrupo).every(g => g.items.length > 0));
  }
  assert.equal(parsePath(pathFor('dashboard-tym')).view, 'dashboard-tym');
  assert.equal(parsePath(pathFor('proyecto-tym', 'A')).param, 'A');

  const own = resumenesDashboardTym(ana)[0];
  assert.deepEqual([own.entregables, own.actividades, own.etapas, own.contenedores, own.sinSeguimiento], [1, 2, 2, 2, 1]);
  assert.equal(own.estados['in-progress'], 1);
  assert.equal(own.estados.backlog, 0, 'Actividad ajena con etapa propia no filtra su estado');
  assert.equal(own.ultimoMovimiento, plan.historial.a[0].fecha, 'No filtra ultima fecha ajena');
  const all = resumenesDashboardTym(pm)[0];
  assert.deepEqual([all.entregables, all.actividades, all.etapas, all.contenedores], [3, 3, 2, 0]);
  assert.equal(all.ultimoMovimiento, plan.historial.b[0].fecha);
  const mixed = resumenesDashboardTym(pm, '', 'bob');
  assert.deepEqual(mixed.map(r => [r.proyecto.id, r.alcance]), [['A', 'BOB'], ['B', 'Mi trabajo']]);
  assert.equal(resumenesDashboardTym(pm, 'A', 'externo').length, 0);
  assert.equal(resumenesDashboardTym(ana, '', 'bob')[0].alcance, 'Mi trabajo', 'Filtro inyectado no amplia permiso');
  assert.equal(resumenesDashboardTym(ana)[1].ultimoMovimiento, null);
  assert.ok(all.lideres.includes('LT') && all.lideres.includes('ADMIN'), 'Lideres por rol efectivo');

  const matrix = currentMatrix();
  const legado = Object.fromEntries(Object.entries(DEFAULT_ROLE_PERMISSIONS).map(([role, perms]) =>
    [role, perms.filter(p => !p.startsWith('tym.'))]));
  w.localStorage.setItem('timia_role_permissions', JSON.stringify(legado));
  // Antes se comprobaba con tym.dashboard.view, que ya no existe: ver el
  // dashboard dejó de ser un permiso.
  assert.ok(currentMatrix().developer.includes('tym.access'));
  // El permiso se llama tym.work.view_all; tym.developers.view_all es el id
  // viejo, y la matriz guardada se migra al nuevo al leerla (verif:tym-permisos),
  // así que aquí se espera el nombre nuevo.
  assert.ok(currentMatrix().tech_lead.includes('tym.work.view_all'));
  assert.equal(currentMatrix().developer.includes('tym.work.view_all'), false);
  saveMatrix({ ...matrix, developer: matrix.developer.filter(p => !p.startsWith('tym.')) });
  assert.equal(proyectosDashboardTym(ana).length, 0);
  assert.equal(menuViews(ana).includes('dashboard-tym'), false);
  assert.ok(JSON.parse(w.localStorage.getItem('timia_role_permissions')!)._catalog.includes('tym.access'));
  saveMatrix(matrix);
  w.localStorage.setItem('timia_custom_roles', JSON.stringify([{
    // Con el id viejo a propósito: customRoles() lo traduce al vigente.
    // Lleva tym.access porque entrar al módulo es un permiso propio.
    id: 'visor_tym', name: 'Visor T&M',
    permissions: ['tym.access', 'tym.dashboard.view', 'tym.developers.view_all'],
  }]));
  const visor = usuario('visor', normalizeRole('visor_tym'), ['A']);
  assert.deepEqual(proyectosDashboardTym(visor).map(p => p.id), ['A']);
  assert.equal(consultaAmpliadaTym(visor, 'A'), true);
  assert.equal(consultaAmpliadaTym(visor, 'B'), false, 'Rol personalizado no obtiene proyectos ajenos');
  assert.equal(menuViews(visor).includes('dashboard-tym'), true);
  w.localStorage.removeItem('timia_custom_roles');
  console.log('OK: resumen personal/multiproyecto, rol efectivo, matriz heredada/revocada y rutas/menu');

  await render(ana);
  assert.equal(!!container.querySelector('select[aria-label="Integrante T&M"]'), false);
  const before = snapshot();
  await change('Proyecto T&M', 'A');
  assert.ok(container.textContent?.includes('Mi trabajo'));
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Abrir proyecto abierto')!;
  await act(async () => { button.click(); });
  assert.deepEqual(navigation, ['proyecto-tym:A']);
  assert.equal(snapshot(), before, 'Consultar, filtrar y abrir no escribe');
  for (const texto of ['Avance real', 'Tareas cerradas', 'esperado', 'semáforo', 'riesgo']) {
    assert.equal(container.textContent?.includes(texto), false, texto);
  }
  await render(pm);
  assert.ok(container.textContent?.includes('Las demás tarjetas conservan «Mi trabajo»'));
  await change('Integrante T&M', 'bob');
  assert.equal(container.querySelectorAll('article').length, 2);
  await change('Proyecto T&M', 'B');
  assert.equal(!!container.querySelector('select[aria-label="Integrante T&M"]'), false);
  assert.equal(container.querySelectorAll('article').length, 1);
  await render(ana);
  await act(async () => { saveMatrix({ ...matrix, developer: [...matrix.developer, 'tym.developers.view_all'] }); });
  // Al conceder el permiso aparece el filtro, y arranca en Panorama General
  // (valor ''): quien puede ver a todo el equipo lo ve completo de entrada.
  assert.equal(container.querySelector<HTMLSelectElement>('select[aria-label="Integrante T&M"]')!.value, '');
  await change('Integrante T&M', 'bob');
  assert.equal(container.querySelectorAll('article').length, 1);
  await act(async () => { saveMatrix(matrix); });
  assert.equal(!!container.querySelector('select[aria-label="Integrante T&M"]'), false);
  assert.equal(container.querySelectorAll('article').length, 2, 'Revocar vuelve a propios proyectos sin filtro ajeno');
  await act(async () => { saveMatrix({ ...matrix, developer: [] }); });
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(container.querySelectorAll('article').length, 0, 'Ruta directa respeta permiso');
  await act(async () => { saveMatrix(matrix); });
  console.log('OK: dashboard, filtros, apertura, revocacion inmediata y ausencia de escrituras de consulta');

  const tracking = w.localStorage.getItem('timia_tym_planes')!;
  w.localStorage.setItem('timia_tym_planes', JSON.stringify({ A: { ...plan, historial: { a: {} } } }));
  await render(pm);
  assert.equal(container.querySelectorAll('article [role="alert"]').length, 1, 'Error de un proyecto no oculta otros');
  assert.ok(container.textContent?.includes('Resumen parcial'));
  const corrupted = snapshot();
  assert.equal(resumenesDashboardTym(pm)[0].error !== undefined, true);
  assert.equal(snapshot(), corrupted);
  w.localStorage.setItem('timia_tym_planes', tracking);
  const configs = w.localStorage.getItem('timia_plan_configs')!;
  w.localStorage.setItem('timia_plan_configs', '{');
  await render(pm);
  assert.equal(container.querySelectorAll('article [role="alert"]').length, 2);
  assert.equal(w.localStorage.getItem('timia_plan_configs'), '{');
  w.localStorage.setItem('timia_plan_configs', configs);
  await render(usuario('nadie', 'developer', []));
  assert.ok(container.querySelector('[role="alert"]'));
  await render(pm, true);
  // Esto afirmaba lo contrario: que los permisos de T&M salían en la pantalla
  // clásica. Se separaron en dos capas a propósito —«Roles y permisos» quedó
  // intacta y T&M tiene la suya, que también gestiona el líder T&M—, así que
  // aquí lo que hay que vigilar es que no se hayan vuelto a mezclar. Los
  // permisos T&M y su guardado los cubre verif:tym-permisos.
  assert.ok(!container.textContent?.includes('Proyectos T&M'), 'La pantalla clásica no mezcla permisos de T&M');
  assert.ok(!container.textContent?.includes('Ver el trabajo y los datos de cualquier integrante'));
  const clasicos = ALL_PERMISSIONS.filter(p => !TYM_PERMISSIONS.includes(p));
  assert.equal(container.querySelectorAll('button[aria-pressed]').length, clasicos.length * 5);
  const permisoClasico = container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Ver auditoría · "]',
  );
  assert.ok(permisoClasico, 'La matriz clásica sigue siendo editable');
  const antes = permisoClasico.getAttribute('aria-pressed');
  await act(async () => { permisoClasico.click(); });
  const guardar = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Guardar cambios'))!;
  await act(async () => { guardar.click(); });
  const rol = permisoClasico.getAttribute('aria-label')!.split(' · ')[1];
  const idRol = Object.entries(ROLE_META).find(([, meta]) => (meta as { name: string }).name === rol)?.[0] ?? '';
  assert.notEqual(currentMatrix()[idRol]?.includes('audit.view'), antes === 'true', 'Guarda el cambio clásico');
  assert.equal(errors.length, 0);
  console.log('OK: errores visibles por proyecto, sin sobrescritura, seccion Admin y limite frontend');
} finally {
  await act(async () => { root.unmount(); });
  console.error = previousError;
  dom.window.close();
}
