import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { value: dom.window.localStorage, configurable: true });

localStorage.setItem('timia_admin_projects', JSON.stringify([
  { id: 'PERMISOS', name: 'Proyecto permisos', tipo: 'tym', active: true },
]));
localStorage.setItem('timia_custom_roles', JSON.stringify([
  {
    id: 'coordinador_tym',
    name: 'Coordinador T&M',
    permissions: [
      'tym.access', 'tym.dashboard.view', 'tym.work.view_all', 'tym.history.view',
      'tym.history.full_blocked_context', 'tym.report.email', 'tym.assign',
    ],
  },
  {
    id: 'qa_tym',
    name: 'QA T&M',
    permissions: [
      'tym.access', 'tym.work.participate', 'tym.work.view_own',
      'tym.items.create_own', 'tym.items.edit_own', 'tym.status.update_own',
    ],
  },
  {
    id: 'observador_sin_puerta',
    name: 'Observador sin puerta',
    permissions: ['tym.dashboard.view', 'tym.work.view_all'],
  },
]));
const users = [
  { id: 'coord', name: 'Coordinación', role: 'coordinador_tym', projectIds: ['PERMISOS'], active: true, email: 'c@test', initials: 'C', avatarColor: '#000' },
  { id: 'qa', name: 'QA', role: 'qa_tym', projectIds: ['PERMISOS'], active: true, email: 'q@test', initials: 'Q', avatarColor: '#000' },
  { id: 'sin-puerta', name: 'Sin puerta', role: 'observador_sin_puerta', projectIds: ['PERMISOS'], active: true, email: 's@test', initials: 'S', avatarColor: '#000' },
];
localStorage.setItem('timia_admin_users', JSON.stringify(users));

const {
  currentMatrix, hasPermission, TYM_PERMISSIONS,
} = await import('../src/lib/permissions');
const {
  integrantesAsignablesTym,
  puedeAccederTym,
  puedeAsignarTym,
  puedeOperarTym,
  puedeTym,
} = await import('../src/modules/tym/permisosTym');
const { proyectosDashboardTym } = await import('../src/modules/tym/responsables');
const { menuDe, esGrupo } = await import('../src/components/Layout');

const coord = users[0] as any;
const qa = users[1] as any;
const sinPuerta = users[2] as any;

// El catálogo T&M quedó en cuatro permisos; participate, dashboard.view y los
// pares propio/ajeno de estructura y seguimiento ya no existen.
assert.deepEqual([...TYM_PERMISSIONS].sort(),
  ['tym.access', 'tym.assign', 'tym.items.delete_any', 'tym.work.view_all']);
assert.equal(puedeAccederTym(sinPuerta, 'PERMISOS'), false, 'La puerta base es obligatoria');
assert.equal(puedeTym(sinPuerta, 'PERMISOS', 'tym.access'), false);
assert.deepEqual(proyectosDashboardTym(sinPuerta), []);

assert.equal(puedeAccederTym(coord, 'PERMISOS'), true);
assert.equal(puedeAsignarTym(coord, 'PERMISOS'), true, 'Rol personalizado puede reasignar sin llamarse tech_lead');
assert.equal(puedeTym(coord, 'PERMISOS', 'tym.history.full_blocked_context'), true);
// Editar dejó de ser un permiso: con acceso al módulo se edita lo propio y lo
// ajeno. Lo único que sigue pidiendo permiso sobre elementos de otros es
// borrarlos.
assert.equal(puedeOperarTym(coord, 'PERMISOS', 'qa', 'tym.items.edit_own', 'tym.items.edit_any'), true);
assert.equal(puedeOperarTym(coord, 'PERMISOS', 'qa', 'tym.items.delete_own', 'tym.items.delete_any'), false,
  'Borrar lo ajeno sigue detrás de tym.items.delete_any');
assert.equal(puedeOperarTym(coord, 'PERMISOS', 'coord', 'tym.items.delete_own', 'tym.items.delete_any'), true,
  'Lo propio se borra sin permiso aparte');

assert.equal(puedeOperarTym(qa, 'PERMISOS', 'qa', 'tym.items.edit_own', 'tym.items.edit_any'), true);
assert.equal(puedeOperarTym(qa, 'PERMISOS', 'coord', 'tym.items.edit_own', 'tym.items.edit_any'), true,
  'Editar lo ajeno dejó de pedir permiso');
assert.deepEqual(integrantesAsignablesTym('PERMISOS').map(u => u.id), ['coord', 'qa'],
  'Ser responsable solo pide acceso al módulo: tym.work.participate desapareció');

const menu = menuDe('coordinador_tym', coord);
const planeacion = menu.find(item => esGrupo(item) && item.label === 'Planeación');
assert.ok(planeacion && esGrupo(planeacion));
assert.ok(planeacion.items.some(item => item.view === 'dashboard-tym'));

localStorage.setItem('timia_role_permissions', JSON.stringify({
  developer: ['tym.developers.view_all'],
  _catalog: ['tym.developers.view_all'],
}));
const migrada = currentMatrix();
assert.equal(migrada.developer.includes('tym.work.view_all'), true);
assert.equal(migrada.developer.includes('tym.developers.view_all'), false);
assert.equal(hasPermission('developer', 'tym.developers.view_all'), true, 'Alias antiguo sigue resolviendo');

// participate y projects.create desaparecieron del catálogo: lo que queda por
// defecto es el acceso al módulo para todos y la reasignación para el líder.
assert.equal(currentMatrix().developer.includes('tym.access'), true, 'Developer conserva acceso al módulo');
assert.equal(currentMatrix().tech_lead.includes('tym.assign'), true, 'Líder conserva reasignación por defecto');
assert.equal(currentMatrix().developer.includes('tym.items.delete_any'), false, 'Developer no borra lo ajeno');

dom.window.close();
console.log('OK: permisos T&M granulares, puerta obligatoria, roles personalizados, propiedad y migración');
