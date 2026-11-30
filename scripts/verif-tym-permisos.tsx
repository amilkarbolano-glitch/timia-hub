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

assert.ok(TYM_PERMISSIONS.includes('tym.access'));
assert.ok(TYM_PERMISSIONS.includes('tym.work.participate'));
assert.equal(puedeAccederTym(sinPuerta, 'PERMISOS'), false, 'La puerta base es obligatoria');
assert.equal(puedeTym(sinPuerta, 'PERMISOS', 'tym.dashboard.view'), false);
assert.deepEqual(proyectosDashboardTym(sinPuerta), []);

assert.equal(puedeAccederTym(coord, 'PERMISOS'), true);
assert.equal(puedeAsignarTym(coord, 'PERMISOS'), true, 'Rol personalizado puede reasignar sin llamarse tech_lead');
assert.equal(puedeTym(coord, 'PERMISOS', 'tym.history.full_blocked_context'), true);
assert.equal(puedeOperarTym(coord, 'PERMISOS', 'qa', 'tym.items.edit_own', 'tym.items.edit_any'), false,
  'Reasignar no concede edición estructural');

assert.equal(puedeOperarTym(qa, 'PERMISOS', 'qa', 'tym.items.edit_own', 'tym.items.edit_any'), true);
assert.equal(puedeOperarTym(qa, 'PERMISOS', 'coord', 'tym.items.edit_own', 'tym.items.edit_any'), false);
assert.deepEqual(integrantesAsignablesTym('PERMISOS').map(u => u.id), ['qa'],
  'Ser responsable depende del permiso de participación, no del nombre del rol');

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

assert.equal(currentMatrix().developer.includes('tym.work.participate'), true, 'Developer conserva participación por defecto');
assert.equal(currentMatrix().tech_lead.includes('tym.assign'), true, 'Líder conserva reasignación por defecto');
assert.equal(currentMatrix().pm.includes('tym.projects.create'), true, 'PM conserva creación T&M');

dom.window.close();
console.log('OK: permisos T&M granulares, puerta obligatoria, roles personalizados, propiedad y migración');
