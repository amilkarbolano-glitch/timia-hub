/**
 * El sondeo que trae lo que cambió en el servidor.
 *
 * Hasta que esto existió, `loadStateFromApi()` corría una sola vez al arrancar:
 * lo que editaba una persona no existía para las demás hasta que recargaran la
 * página. Revisar el plan en una videollamada era dictar los cambios en voz
 * alta y pedir F5.
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><input id="campo"/></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element',
  'localStorage', 'Event', 'navigator', 'MutationObserver', 'DOMParser']) {
  Object.defineProperty(globalThis, key, { value: Reflect.get(w, key), configurable: true, writable: true });
}
w.TIMIA_API_URL = '';                               // mismo origen: modo API

// ─── servidor de mentira ─────────────────────────────────────────────────────

const servidor: Record<string, { valor: unknown; sello: string; por: string }> = {
  timia_holidays:    { valor: ['2026-01-01'], sello: '2026-12-10T10:00:00Z', por: 'otro' },
  timia_plan_pcts:   { valor: { 'MIGBD::a': 10 }, sello: '2026-12-10T10:00:00Z', por: 'otro' },
  timia_admin_users: { valor: [], sello: '2026-12-10T10:00:00Z', por: 'otro' },
};
const pedidos: string[] = [];

(globalThis as any).fetch = async (url: string, init?: RequestInit) => {
  const u = String(url);
  pedidos.push(`${init?.method ?? 'GET'} ${u}`);
  const json = (body: unknown) => new Response(JSON.stringify(body), {
    status: 200, headers: { 'content-type': 'application/json' },
  });
  if (u.endsWith('/api/auth/config')) return json({ demo: true, google: false, firebase: null, allowedDomains: [] });
  if (u.endsWith('/api/keys')) {
    return json(Object.entries(servidor).map(([k, v]) => ({ _id: k, updatedAt: v.sello, updatedBy: v.por })));
  }
  const m = u.match(/\/api\/state\/(.+)$/);
  if (m) {
    const key = decodeURIComponent(m[1]);
    if (init?.method === 'PUT') {
      const sello = '2026-12-10T12:00:00Z';
      servidor[key] = { valor: JSON.parse(String(init.body)).value, sello, por: 'yo' };
      return json({ key, updatedAt: sello });
    }
    return json(servidor[key]?.valor ?? null);
  }
  if (u.endsWith('/api/state')) return json(Object.fromEntries(Object.entries(servidor).map(([k, v]) => [k, v.valor])));
  return new Response('{}', { status: 404 });
};

const { persist, probeApi, loadStateFromApi, sincronizarCambios, persistSet, detenerSondeo } =
  await import('../src/lib/persist');

const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));

await probeApi();
assert.equal(persist.mode, 'api', 'el arranque debería entrar en modo API');
await loadStateFromApi();
detenerSondeo();                                    // en la prueba se dispara a mano

// ─── no se trae lo que no cambió ─────────────────────────────────────────────

pedidos.length = 0;
assert.equal(await sincronizarCambios(), 0, 'nada cambió: no debería traerse ninguna colección');
assert.ok(pedidos.every(p => p.endsWith('/api/keys')),
  'una pasada sin cambios solo puede costar la consulta de metadatos');

// ─── se trae solo lo que cambió ──────────────────────────────────────────────

servidor.timia_plan_pcts = { valor: { 'MIGBD::a': 90 }, sello: '2026-12-10T11:00:00Z', por: 'juan' };
pedidos.length = 0;
let avisosRemotos = 0;
const desuscribir = persist.onRemoteChange(() => { avisosRemotos++; });

assert.equal(await sincronizarCambios(), 1, 'debería traerse exactamente la colección que cambió');
assert.ok(pedidos.some(p => p.endsWith('/api/state/timia_plan_pcts')));
assert.ok(!pedidos.some(p => p.endsWith('/api/state/timia_holidays')),
  'traerse colecciones que no cambiaron es justo lo que el sondeo evita');
assert.equal(JSON.parse(w.localStorage.getItem('timia_plan_pcts')!)['MIGBD::a'], 90,
  'el cambio de la otra persona tiene que quedar en la caché local');
assert.equal(avisosRemotos, 1, 'las pantallas tienen que enterarse');

// ─── lo propio no vuelve en eco ──────────────────────────────────────────────

persistSet('timia_holidays', ['2026-01-01', '2026-12-25']);
await esperar(500);                                 // el debounce de persistSet
pedidos.length = 0;
assert.equal(await sincronizarCambios(), 0,
  'lo que uno mismo acaba de escribir no se puede volver a traer del servidor');

// ─── no se pisa una edición que aún no salió ─────────────────────────────────

servidor.timia_plan_pcts = { valor: { 'MIGBD::a': 5 }, sello: '2026-12-10T13:00:00Z', por: 'juan' };
persistSet('timia_plan_pcts', { 'MIGBD::a': 77 });  // queda en cola, sin mandar todavía
assert.equal(await sincronizarCambios(), 0,
  'con una escritura propia en cola, traer la del servidor borraría lo que se está editando');
await esperar(500);

// ─── el aviso espera a que se suelte el campo ────────────────────────────────

servidor.timia_holidays = { valor: ['2027-01-01'], sello: '2026-12-10T14:00:00Z', por: 'juan' };
const campo = w.document.getElementById('campo') as HTMLInputElement;
campo.focus();
assert.equal(w.document.activeElement, campo);
avisosRemotos = 0;
assert.equal(await sincronizarCambios(), 1);
assert.equal(avisosRemotos, 0, 'repintar con el foco dentro de un campo arranca lo que se escribía');
assert.deepEqual(JSON.parse(w.localStorage.getItem('timia_holidays')!), ['2027-01-01'],
  'el dato sí se guarda: lo que se aplaza es el repintado, no el dato');
campo.blur();
await esperar(10);
assert.equal(avisosRemotos, 1, 'al soltar el campo hay que avisar');

desuscribir();
detenerSondeo();
console.log('OK: sondeo — solo lo que cambió, sin eco propio, sin pisar ediciones y sin repintar mientras se escribe');
