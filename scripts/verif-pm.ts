// El PM de un proyecto es el que alguien asignó, no el que el tablero adivine.
// José asignó a Juan Pablo como PM en cada proyecto y en el dashboard salían
// "sin PM" todos menos uno. Reportado el 2 de diciembre de 2026.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'Element', 'HTMLElement', 'Node', 'navigator']) {
  Object.defineProperty(globalThis, k, {
    value: k === 'window' ? dom.window : Reflect.get(dom.window, k), configurable: true, writable: true,
  });
}

const { rolAsignadoEnProyecto } = await import('../src/lib/permissions');
const { pmDelProyecto } = await import('../src/components/PMDashboard');

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

interface UsuarioFalso { id: string; name: string; email: string; role: string; projectIds: string[];
  initials: string; avatarColor: string; active: boolean }
const usuario = (id: string, name: string, role: string, projectIds: string[]): UsuarioFalso =>
  ({ id, name, email: `${id}@timia.ai`, role, projectIds, initials: 'XX', avatarColor: '#000', active: true });
const proyecto = (id: string, area = '') =>
  ({ id, name: id, area, color: '#000', priority: 'Media', client: 'BBVA CO', startDate: '', active: true }) as never;

const JP = usuario('u-jp', 'Juan Pablo Arévalo', 'account_manager', ['MIGBD', 'REPORTE-RE', 'RDA---COMP']);
const DH = usuario('u-dh', 'David Huamán', 'pm', ['FABRICA']);
const DEV = usuario('u-ab', 'Ana Bermúdez', 'developer', ['MIGBD', 'REPORTE-RE', 'RDA---COMP']);
const TODOS: UsuarioFalso[] = [JP, DH, DEV];
// El equipo del tablero excluye a los gerentes de cuenta, como en producción.
const equipoDe = (pid: string) => TODOS.filter(u => u.projectIds.includes(pid) && u.role !== 'account_manager') as never[];

const asignar = (mapa: Record<string, string>) =>
  localStorage.setItem('timia_project_roles', JSON.stringify(mapa));

bloque('El rol asignado en un proyecto se lee tal cual');
asignar({ 'u-jp:MIGBD': 'pm' });
ok('se devuelve el override', () => assert.equal(rolAsignadoEnProyecto('u-jp', 'MIGBD'), 'pm'));
ok('sin override no se inventa nada', () => assert.equal(rolAsignadoEnProyecto('u-jp', 'FABRICA'), undefined));
ok('también para un gerente de cuenta, que effectiveRole ignora a propósito',
  () => assert.equal(rolAsignadoEnProyecto('u-jp', 'MIGBD'), 'pm'));

bloque('El caso de José: asignado como PM en todos');
asignar({ 'u-jp:MIGBD': 'pm', 'u-jp:REPORTE-RE': 'pm', 'u-jp:RDA---COMP': 'pm' });
for (const pid of ['MIGBD', 'REPORTE-RE', 'RDA---COMP']) {
  ok(`${pid} sale a su nombre`, () => {
    const pm = pmDelProyecto(proyecto(pid), equipoDe(pid), TODOS as never[]);
    assert.ok(pm, 'salió sin PM');
    assert.equal(pm!.id, 'u-jp');
  });
}
ok('el proyecto de otro sigue siendo de otro', () => {
  const pm = pmDelProyecto(proyecto('FABRICA'), equipoDe('FABRICA'), TODOS as never[]);
  assert.equal(pm?.id, 'u-dh');
});

bloque('Sin asignación, el tablero no se queda mudo');
asignar({});
ok('si hay alguien con rol pm en el equipo, ése es',
  () => assert.equal(pmDelProyecto(proyecto('FABRICA'), equipoDe('FABRICA'), TODOS as never[])?.id, 'u-dh'));
ok('un proyecto sin nadie con rol pm y sin área no tiene PM',
  () => assert.equal(pmDelProyecto(proyecto('RDA---COMP'), equipoDe('RDA---COMP'), TODOS as never[]), undefined));
ok('el respaldo por nombre de área sigue funcionando', () => {
  const pm = pmDelProyecto(proyecto('OTRO', 'David Huamán'), [], TODOS as never[]);
  assert.equal(pm?.id, 'u-dh');
});

bloque('La asignación manda sobre la adivinanza');
asignar({ 'u-jp2:FABRICA': 'pm' });
ok('aunque el equipo traiga otro pm, gana el asignado', () => {
  // DH está en FABRICA con rol pm; el asignado a mano es otro, y ése manda.
  const pm = pmDelProyecto(proyecto('FABRICA'), equipoDe('FABRICA'), [...TODOS,
    usuario('u-jp2', 'Juan Pablo Arévalo', 'account_manager', ['FABRICA'])] as never[]);
  assert.equal(pm?.id, 'u-jp2');
});
ok('pero solo si esa persona está en el proyecto', () => {
  asignar({ 'u-dh:MIGBD': 'pm' });   // DH no está en MIGBD
  assert.notEqual(pmDelProyecto(proyecto('MIGBD'), equipoDe('MIGBD'), TODOS as never[])?.id, 'u-dh');
});

bloque('El código no volvió a adivinar primero');
const dash = readFileSync('src/components/PMDashboard.tsx', 'utf8');
const fn = dash.slice(dash.indexOf('export function pmDelProyecto'), dash.indexOf('interface ProjectRow'));
ok('lo asignado se mira antes que el equipo', () => {
  const asignado = fn.indexOf('rolAsignadoEnProyecto');
  const adivina = fn.indexOf("equipo.find(u => u.role === 'pm')");
  assert.ok(asignado > 0 && asignado < adivina, 'la asignación tiene que ir primero');
});

console.log(fallas ? `\n${fallas} fallas` : '\npm OK');
process.exit(fallas ? 1 : 0);
