// Los responsables del proyecto se escriben desde la cabecera del plan, no solo
// desde Generar correo, y hay un único dato detrás de las dos pantallas.
// Petición de José (pedida por Juan), 2 de diciembre de 2026.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element', 'localStorage',
  'navigator', 'MutationObserver', 'DOMParser', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? w : ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(key)
      ? Reflect.get(w, key).bind(w) : Reflect.get(w, key), configurable: true, writable: true,
  });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { adminStore } = await import('../src/lib/adminStore');
const { ResponsablesProyecto, responsablesDe } = await import('../src/components/ResponsablesProyecto');

const ID = 'SDATOOL-58';
const container = w.document.getElementById('root')!;
const root = createRoot(container);
const botones = () => Array.from(container.querySelectorAll('button')) as HTMLButtonElement[];
const boton = (texto: string) => botones().find(b => b.textContent?.trim() === texto
  || b.getAttribute('aria-label') === texto || b.getAttribute('title') === texto);
const click = async (label: string) => {
  const el = boton(label);
  assert.ok(el, `Falta el botón ${label}`);
  await act(async () => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
};
const campo = (label: string) => {
  const el = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  assert.ok(el, `Falta el campo ${label}`);
  return el;
};
const escribir = async (label: string, valor: string) => {
  const el = campo(label);
  await act(async () => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(el, valor);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
  });
};

try {
  // ── Sin nada guardado, el hueco se llama "Por definir" ────────────────────
  w.localStorage.setItem('timia_correo_config', '{}');
  assert.deepEqual(responsablesDe(ID), { respTimia: 'Por definir', respBBVA: 'Por definir' });
  // El respaldo del plan solo se usa si no hay nada guardado.
  assert.equal(responsablesDe(ID, { respTimia: 'Del plan' }).respTimia, 'Del plan');
  // Y "Por definir" del plan no cuenta como valor: sigue siendo el hueco.
  assert.equal(responsablesDe(ID, { respTimia: 'Por definir' }).respTimia, 'Por definir');

  // ── Se escriben desde la cabecera ─────────────────────────────────────────
  let guardado: { respTimia: string; respBBVA: string } | null = null;
  let abierto = true;
  await act(async () => {
    root.render(<ResponsablesProyecto projectId={ID}
      respaldo={{ respTimia: 'Por definir', respBBVA: 'Por definir' }}
      onCerrar={() => { abierto = false; }} onGuardado={v => { guardado = v; }}/>);
  });
  // El hueco no se teclea encima: el campo arranca vacío, no con "Por definir".
  assert.equal(campo('Responsable Timia').value, '');
  // Sin cambios no se puede guardar.
  assert.equal(boton('Guardar')?.disabled, true);
  await escribir('Responsable Timia', '  Juliana Garzón  ');
  await escribir('Responsable BBVA', 'Contraparte del banco');
  await click('Guardar');
  assert.equal(abierto, false, 'Guardar cierra el diálogo');
  assert.deepEqual(guardado, { respTimia: 'Juliana Garzón', respBBVA: 'Contraparte del banco' },
    'Se guardan recortados');

  // ── Un solo dato detrás de las dos pantallas ──────────────────────────────
  const cfg = adminStore.getCorreoConfig()[ID];
  assert.equal(cfg.respTimia, 'Juliana Garzón', 'Queda en correo_config, la clave que lee Generar correo');
  assert.equal(cfg.respBBVA, 'Contraparte del banco');
  assert.deepEqual(responsablesDe(ID), { respTimia: 'Juliana Garzón', respBBVA: 'Contraparte del banco' });
  // Lo guardado manda sobre lo que traiga el plan.
  assert.equal(responsablesDe(ID, { respTimia: 'Del plan' }).respTimia, 'Juliana Garzón');

  // ── No se pisa lo que escribió Generar correo en el mismo registro ────────
  adminStore.saveCorreoConfig({ ...adminStore.getCorreoConfig(),
    [ID]: { ...cfg, sda: 'SDA-123', asuntoAlcance: 'Alcance del mes' } });
  await act(async () => {
    root.render(<ResponsablesProyecto projectId={ID} onCerrar={() => {}} onGuardado={() => {}}/>);
  });
  await escribir('Responsable Timia', 'Otra persona');
  await click('Guardar');
  const despues = adminStore.getCorreoConfig()[ID];
  assert.equal(despues.respTimia, 'Otra persona');
  assert.equal(despues.sda, 'SDA-123', 'El SDA sobrevive al cambio de responsable');
  assert.equal(despues.asuntoAlcance, 'Alcance del mes', 'Y el asunto del alcance también');

  // ── Vaciar un campo devuelve el hueco, no guarda cadena vacía ─────────────
  await act(async () => {
    root.render(<ResponsablesProyecto projectId={ID} onCerrar={() => {}} onGuardado={() => {}}/>);
  });
  await escribir('Responsable Timia', '');
  await click('Guardar');
  assert.equal(adminStore.getCorreoConfig()[ID].respTimia, undefined);
  assert.equal(responsablesDe(ID).respTimia, 'Por definir');

  // ── Renombrar: el nombre manda y el identificador no se toca ─────────────
  // Se puede abrir desde la cabecera y desde la lista lateral; las dos usan el
  // mismo diálogo, así que se comprueba el diálogo una vez.
  const { RenombrarProyecto } = await import('../src/components/RenombrarProyecto');
  adminStore.saveProjects([{ id: ID, name: 'Proyecto SDATOOL-58', client: 'BBVA', active: true } as never]);
  const proyecto = adminStore.getProjects().find(p => p.id === ID)!;
  let nombreNuevo = '';
  await act(async () => {
    root.render(<RenombrarProyecto proyecto={proyecto} onCerrar={() => {}} onGuardado={n => { nombreNuevo = n; }}/>);
  });
  const entrada = container.querySelector('input') as HTMLInputElement;
  assert.equal(entrada.value, 'Proyecto SDATOOL-58', 'Abre con el nombre actual');
  assert.equal(boton('Guardar')?.disabled, true, 'Sin cambios no se guarda');
  await act(async () => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(entrada, '  Herramienta SDA  ');
    entrada.dispatchEvent(new w.Event('input', { bubbles: true }));
  });
  await click('Guardar');
  assert.equal(nombreNuevo, 'Herramienta SDA', 'Se guarda recortado');
  const renombrado = adminStore.getProjects().find(p => p.id === ID)!;
  assert.equal(renombrado.name, 'Herramienta SDA');
  assert.equal(renombrado.id, ID, 'El identificador no cambia: es lo que enlaza todo');

  console.log('OK: responsables editables desde la cabecera, un solo dato con Generar correo, sin pisar sda ni alcance; renombrar cambia el nombre y nunca el id');
} finally {
  await act(async () => { root.unmount(); });
  w.close();
}
