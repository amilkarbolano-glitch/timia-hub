import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser, KanbanTask } from '../src/lib/adminStore';
import type { DetalleTarjetaTymProps } from '../src/modules/tym/DetalleTarjetaTym';
import type { EtapaTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Element',
  'localStorage', 'MouseEvent', 'Event', 'navigator', 'MutationObserver', 'DOMParser']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? w : Reflect.get(w, key), configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';
// Si una comprobación falla, el desmontaje del final puede quedarse esperando y
// el proceso muere sin decir nada. Con esto, un cuelgue falla con mensaje.
const alarma = setTimeout(() => {
  console.error('verif:tym-detalle se colgó: no terminó en 90s');
  process.exit(1);
}, 90_000);
const ana: AdminUser = {
  id: 'ana', name: 'Ana', email: 'ana@example.test', role: 'developer', projectIds: ['DETAIL'], active: true,
  initials: 'AN', avatarColor: '#0d9488',
};
const bob = { ...ana, id: 'bob', name: 'Bob' };
w.localStorage.setItem('timia_admin_users', JSON.stringify([ana, bob]));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([{ id: 'DETAIL', name: 'Detalle', tipo: 'tym', active: true }]));
const etapa: EtapaTym = { id: 's', label: 'Etapa original', peso: 100, responsableId: ana.id, estado: 'in-progress' };
w.localStorage.setItem('timia_plan_configs', JSON.stringify({ DETAIL: {
  projectId: 'DETAIL', entregables: [{ id: 'e', label: 'Entrega', activities: [{ id: 'a', label: 'Actividad', etapas: [etapa] }] }],
} }));
const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { adminStore } = await import('../src/lib/adminStore');
const { currentMatrix, saveMatrix } = await import('../src/lib/permissions');
const { persist } = await import('../src/lib/persist');
// El espejo de permisos del servidor solo pesa cuando se guarda contra el API.
const conApi = async (fn: () => Promise<void> | void) => {
  Object.defineProperty(persist, 'mode', { get: () => 'api', configurable: true });
  try { await fn(); } catch (error) {
  // Sin esto, una comprobación fallida muere en silencio. Y se imprime solo el
  // mensaje y la pila: si la aserción llevaba un nodo del DOM dentro, imprimir
  // el objeto recorre medio árbol y mata el proceso antes de decir nada.
  console.error(error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error));
  process.exit(1);
} finally { Object.defineProperty(persist, 'mode', { get: () => 'local', configurable: true }); }
};
const { sincronizarTableroTym } = await import('../src/modules/tym/tablero');
const DetalleTarjetaTym = (await import('../src/modules/tym/DetalleTarjetaTym')).default;
const matriz = currentMatrix();
const configuracion = JSON.parse(w.localStorage.getItem('timia_plan_configs')!).DETAIL;
sincronizarTableroTym({ projectId: 'DETAIL', bloques: [], tareas: [], historial: {} }, configuracion.entregables);
let tarjeta = adminStore.getKanbanTasks().find(t => t.tym?.nodoId === 's')!;
assert.ok(tarjeta);
tarjeta = { ...tarjeta, comments: [{
  id: 'c', userId: 'ana', userName: 'Ana', userInitials: 'AN', userColor: '#0d9488', date: '2026-01-01', text: 'Comentario canónico',
}], links: [
  { id: 'safe', title: 'Seguro', url: ' https://example.test/evidencia ' },
  { id: 'unsafe', title: 'Peligroso', url: 'javascript:alert(1)' },
] };
adminStore.saveKanbanTasks(adminStore.getKanbanTasks().map(t => t.id === tarjeta.id ? tarjeta : t));
const container = document.getElementById('root')!;
const root = createRoot(container);
const pendientes: boolean[] = [];
const base: DetalleTarjetaTymProps = {
  tarjeta, etapa, entregable: 'Entrega', actividad: 'Actividad', usuario: ana, onCerrar: () => {},
  onPendiente: p => pendientes.push(p),
};
const render = async (patch: Partial<DetalleTarjetaTymProps> = {}) => {
  await act(async () => root.render(<DetalleTarjetaTym {...base} {...patch}/>));
};
const click = async (label: string) => {
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent === label);
  assert.ok(button, label);
  await act(async () => button.click());
};
const escribir = async (label: string, value: string) => {
  const campo = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`);
  assert.ok(campo, label);
  const proto = campo.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(campo, value);
    campo.dispatchEvent(new w.Event('input', { bubbles: true }));
  });
};
try {
  await render();
  assert.ok(container.textContent?.includes('Comentario canónico'));
  assert.ok(container.textContent?.includes('Entregable: Entrega → Actividad: Actividad'));
  assert.equal(container.querySelector('a')?.getAttribute('href'), 'https://example.test/evidencia');
  assert.equal(container.querySelectorAll('a').length, 1);
  assert.ok(container.textContent?.includes('Peligroso · URL no válida'));
  assert.ok(container.querySelector('[aria-label="Comentario T&M"]'));
  await click('Agregar comentario');
  assert.ok(container.textContent?.includes('Escribe un comentario.'));
  await escribir('Comentario T&M', 'Nuevo comentario');
  await click('Agregar comentario');
  tarjeta = adminStore.getKanbanTasks().find(t => t.id === tarjeta.id)!;
  assert.equal(tarjeta.comments.at(-1)?.text, 'Nuevo comentario');
  assert.equal(tarjeta.comments.at(-1)?.userId, ana.id);
  base.tarjeta = tarjeta;
  await render();
  await escribir('Título del enlace T&M', 'Inválido');
  await escribir('URL del enlace T&M', 'javascript:alert(1)');
  await click('Agregar enlace');
  assert.ok(container.textContent?.includes('URL HTTP/HTTPS válida'));
  await escribir('URL del enlace T&M', ' https://example.test/nuevo ');
  await click('Agregar enlace');
  tarjeta = adminStore.getKanbanTasks().find(t => t.id === tarjeta.id)!;
  assert.equal(tarjeta.links.at(-1)?.url, 'https://example.test/nuevo');
  base.tarjeta = tarjeta;
  await render();
  await click('Quitar');
  tarjeta = adminStore.getKanbanTasks().find(t => t.id === tarjeta.id)!;
  assert.equal(tarjeta.links.some(l => l.id === 'safe'), false);
  base.tarjeta = tarjeta;
  // { usuario: bob } salió de esta lista: tym.documentation.own/any
  // desaparecieron y documentar un elemento ajeno ya está permitido. Lo que
  // sigue ocultando el formulario es el estado del elemento, no quién lo mira.
  for (const patch of [
    { soloLectura: true }, { bloqueado: true }, { pendiente: true },
    { tarjeta: { ...tarjeta, status: 'done' as const } },
    { tarjeta: { ...tarjeta, tym: { ...tarjeta.tym!, visible: false } } },
    { etapa: { ...etapa, visible: false } },
  ]) {
    await render(patch);
    assert.equal(!!container.querySelector('form'), false, JSON.stringify(patch));
    assert.equal(!!container.querySelector('[aria-label^="Quitar enlace"]'), false);
    assert.ok(container.textContent?.includes('Comentario canónico'));
  }
  await render({ usuario: bob });
  assert.ok(container.querySelector('form'), 'Documentar lo ajeno ya no pide permiso');
  saveMatrix({ ...matriz, developer: [...matriz.developer, 'tym.developers.view_all'] });
  await render({ usuario: bob });
  assert.ok(container.querySelector('form'), 'Documentar lo ajeno está permitido con o sin consulta ampliada');
  // Antes esto afirmaba que sin tasks.comment desaparecía el campo de
  // comentario y sin tasks.link el de enlace, comprobado contra el API porque
  // el servidor los exigía. Esa dependencia del módulo clásico es la que dejó
  // al líder T&M sin poder comentar ni enlazar dentro de su propio frente:
  // dentro de un proyecto T&M la puerta es tym.access y nada más.
  saveMatrix({ ...matriz, developer: matriz.developer.filter(p => p !== 'tasks.comment' && p !== 'tasks.link') });
  await conApi(async () => {
    await render();
    assert.ok(container.querySelector('[aria-label="Comentario T&M"]'),
      'Comentar dentro de un frente T&M no depende de los permisos del tablero clásico');
    assert.ok(container.querySelector('[aria-label="URL del enlace T&M"]'));
  });
  // Lo que sí los quita es quedarse sin acceso al módulo.
  saveMatrix({ ...matriz, developer: matriz.developer.filter(p => p !== 'tym.access') });
  await conApi(async () => {
    await render();
    assert.equal(!!container.querySelector('[aria-label="Comentario T&M"]'), false);
    assert.equal(!!container.querySelector('[aria-label="URL del enlace T&M"]'), false);
  });
  saveMatrix(matriz);
  await render();
  await escribir('Comentario T&M', 'Reintento sin duplicados');
  const setItem = w.Storage.prototype.setItem;
  let fallo = true;
  w.Storage.prototype.setItem = function (key, value) {
    if (fallo && key === 'timia_kanban_tasks') throw new Error('Cuota agotada');
    return setItem.call(this, key, value);
  };
  try {
    await click('Agregar comentario');
    assert.ok(container.textContent?.includes('Cuota agotada'));
    assert.equal(!!container.querySelector('form'), false, 'Bloquea documentación mientras hay guardado pendiente');
    assert.equal(pendientes.at(-1), true);
    fallo = false;
    await click('Reintentar guardado');
    tarjeta = adminStore.getKanbanTasks().find(t => t.id === tarjeta.id)!;
    assert.equal(tarjeta.comments.filter(c => c.text === 'Reintento sin duplicados').length, 1);
    assert.equal(pendientes.at(-1), false);
  } finally { w.Storage.prototype.setItem = setItem; }
  console.log('OK: detalle compartido, tarjeta canónica, permisos, solo lectura, URLs seguras y reintento sin duplicados');
} finally {
  saveMatrix(matriz);
  await act(async () => root.unmount());
  w.close();
  clearTimeout(alarma);
}
