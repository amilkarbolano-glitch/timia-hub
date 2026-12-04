// Renombrar un proyecto tiene permiso propio.
//
// El lápiz pedía `projects.manage`, que es el permiso del Panel Admin: a
// Juliana, líder técnica de su frente, no le salía el lápiz en su propio
// proyecto. Dárselo para eso le habría abierto la administración entera de la
// plataforma, así que el renombrado se separó en `projects.rename`, con
// alcance de proyecto. Reportado el 2 de diciembre de 2026.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'Element', 'HTMLElement', 'Node', 'navigator']) {
  Object.defineProperty(globalThis, k, {
    value: k === 'window' ? dom.window : Reflect.get(dom.window, k), configurable: true, writable: true,
  });
}

const { puedeRenombrarProyecto, DEFAULT_ROLE_PERMISSIONS, ADMIN_PERMISSIONS, PERMISSIONS } =
  await import('../src/lib/permissions');

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

const usuario = (role: string, projectIds: string[]) => ({ id: 'u1', role, projectIds });

bloque('El permiso existe y está donde debe');
ok('projects.rename está en el catálogo', () => {
  assert.ok(PERMISSIONS.some(p => p.id === 'projects.rename'));
});
ok('el líder técnico lo tiene', () => {
  assert.ok(DEFAULT_ROLE_PERMISSIONS.tech_lead.includes('projects.rename'));
});
ok('el desarrollador NO lo tiene', () => {
  assert.ok(!DEFAULT_ROLE_PERMISSIONS.developer.includes('projects.rename'));
});
ok('no es un permiso de administración de la plataforma', () => {
  // Si entrara aquí, el administrador podría renombrar proyectos en los que no
  // está, y el permiso dejaría de ser "de proyecto" como dice su etiqueta.
  assert.ok(!ADMIN_PERMISSIONS.includes('projects.rename'));
});

bloque('Quién ve el lápiz');
ok('el líder técnico, en su proyecto', () => {
  assert.equal(puedeRenombrarProyecto(usuario('tech_lead', ['MIGBD']), 'MIGBD'), true);
});
ok('el líder técnico NO en un proyecto ajeno', () => {
  assert.equal(puedeRenombrarProyecto(usuario('tech_lead', ['MIGBD']), 'FICO'), false);
});
ok('el desarrollador no, ni en el suyo', () => {
  assert.equal(puedeRenombrarProyecto(usuario('developer', ['MIGBD']), 'MIGBD'), false);
});
ok('el PM sigue pudiendo, como antes', () => {
  assert.equal(puedeRenombrarProyecto(usuario('pm', ['MIGBD']), 'MIGBD'), true);
});
ok('el gerente de cuenta sigue pudiendo, como antes', () => {
  assert.equal(puedeRenombrarProyecto(usuario('account_manager', []), 'MIGBD'), true);
});
ok('sin sesión, no', () => {
  assert.equal(puedeRenombrarProyecto(null, 'MIGBD'), false);
});

bloque('La interfaz usa el permiso nuevo, no el del Panel Admin');
for (const archivo of ['src/components/PlanDeTrabajo.tsx', 'src/components/PMDashboard.tsx']) {
  const src = readFileSync(archivo, 'utf8');
  ok(`${archivo.split('/').pop()} decide el lápiz con puedeRenombrarProyecto`, () => {
    const lineas = src.split('\n').filter(l => /puedeRenombrar/.test(l) && /=/.test(l) && !/import/.test(l));
    assert.ok(lineas.length > 0, 'no se encontró dónde se decide el lápiz');
    for (const l of lineas) {
      assert.ok(!/'projects\.manage'/.test(l), `sigue pidiendo projects.manage: ${l.trim()}`);
    }
  });
}

bloque('El servidor manda: el front es solo el espejo');
// Enseñar el lápiz sin que el servidor acepte la escritura deja un botón que
// se come un 403 al guardar, que es peor que no tenerlo.
ok('app/permissions.py del API declara projects.rename sobre timia_admin_projects', () => {
  let api: string;
  try { api = readFileSync('../timia-hub-api/app/permissions.py', 'utf8'); }
  catch { console.log('  (el repo del API no está al lado: no se pudo comprobar)'); return; }
  assert.ok(/"projects\.rename"/.test(api), 'el catálogo del servidor no lo tiene');
  const regla = api.slice(api.indexOf('"timia_admin_projects"'), api.indexOf('"timia_role_permissions"'));
  assert.ok(/"partial".*projects\.rename.*"name"/s.test(regla),
    'timia_admin_projects no permite el cambio parcial de "name"');
});

console.log(fallas ? `\n${fallas} fallas` : '\nrenombrar OK');
process.exit(fallas ? 1 : 0);
