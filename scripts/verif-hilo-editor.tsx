/**
 * El editor de un hilo de correo no se cierra al tocar lo que tiene dentro.
 *
 * El panel del hilo se cerraba con `onClick={onClose}` en su fondo, confiando
 * en que el panel cortara la propagación. Pero el editor se monta como hermano
 * de ese panel, no dentro: cualquier clic suyo subía hasta el fondo y cerraba
 * todo. Quitar una «tarea que frena» con su × cerraba el panel entero en vez
 * de quitar el chip, y lo mismo pasaba con «Cambiar» y con el selector de
 * responsable, solo que ahí no se notaba porque el resultado se parecía a lo
 * que uno esperaba.
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const dom = new JSDOM('<!doctype html><html><body><div id="r"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'localStorage',
  'Event', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: Reflect.get(w, k), configurable: true, writable: true });
}
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const { HiloPanel } = await import('../src/components/HilosCorreo');
const { AuthProvider } = await import('../src/contexts/AuthContext');
const { adminStore } = await import('../src/lib/adminStore');

// Un hilo con dos tareas frenadas, que es el caso de la captura.
const PK = 'MIGBD::crono-1';
const HILO = {
  id: 'h-1', planKey: PK, projectId: 'MIGBD', estado: 'abierto' as const,
  asunto: 'Re: [Repositorio DP-UI] Solicitud atendida',
  resumen: 'Configuración del repositorio',
  responsable: { lado: 'BBVA' as const, nombre: 'Equipo BBVA' },
  desde: '2026-11-18', abiertoEl: '2026-11-18', seguimiento: [],
  creadoPor: 'Amilkar', creadoEn: '2026-11-18T12:00:00.000Z',
  impacts: [
    { planKey: PK, entregableId: 'e1', actIdx: 0 },
    { planKey: PK, entregableId: 'e1', actIdx: 1 },
  ],
};
const PLAN = {
  planKey: PK, projectId: 'MIGBD', cronoId: 'crono-1', cronoName: 'SDATOOL-58',
  entregables: [{
    id: 'e1', name: 'Documentación y gobierno',
    activities: [{ name: 'Gestión de repositorios Github', startWeek: 1, endWeek: 2 },
                 { name: 'Implementación de componente t_do8w_nps', startWeek: 2, endWeek: 4 }],
  }],
};

const container = w.document.getElementById('r') as unknown as HTMLElement;
const root = createRoot(container);
let cerrado = false;

await act(async () => {
  root.render(React.createElement(AuthProvider as any, null,
    React.createElement(HiloPanel as any, {
      hilo: HILO, plans: [PLAN], holidays: new Set<string>(), puedeEditar: true,
      onSave: () => {}, onClose: () => { cerrado = true; },
    })));
});

const porTexto = (t: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
    .find(b => (b.textContent ?? '').includes(t));

// Abrir el editor del hilo.
const editar = porTexto('Editar');
assert.ok(editar, 'no se encontró el botón de editar el hilo');
await act(async () => { editar!.click(); });
assert.ok(container.textContent?.includes('Tareas que frena'), 'el editor no se abrió');

// La × de un chip: tiene que quitar la tarea y dejar el editor en pie.
const equis = container.querySelectorAll<HTMLButtonElement>('button[aria-label="Quitar esta tarea"]');
assert.equal(equis.length, 2, 'deberían verse las dos tareas frenadas, cada una con su ×');

await act(async () => { equis[1].click(); });

assert.equal(cerrado, false, 'la × cerró el panel en vez de quitar la tarea');
assert.ok(container.textContent?.includes('Tareas que frena'),
  'el editor se cerró al quitar una tarea');
assert.equal(container.querySelectorAll('button[aria-label="Quitar esta tarea"]').length, 1,
  'la tarea no se quitó');

// Y un clic cualquiera dentro del editor tampoco puede cerrar nada.
const cambiar = porTexto('Cambiar');
assert.ok(cambiar, 'no se encontró el botón de cambiar las tareas');
await act(async () => { cambiar!.click(); });
assert.equal(cerrado, false, '«Cambiar» cerró el panel');

root.unmount();
console.log('OK: editor de hilo — la × quita la tarea y nada de dentro cierra el panel');
