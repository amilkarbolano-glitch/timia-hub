import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { AdminUser } from '../src/lib/adminStore';
import type { EntregableTym, EtapaTym } from '../src/modules/tym/tipos';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element', 'localStorage', 'navigator',
  'MutationObserver', 'DOMParser', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? w : ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(key)
      ? Reflect.get(w, key).bind(w) : Reflect.get(w, key), configurable: true, writable: true,
  });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
w.TIMIA_API_URL = 'none';
const usuario = (id: string, active = true): AdminUser => ({
  id, name: id, email: `${id}@example.test`, role: 'developer', active, projectIds: ['MAIL'],
  initials: id, avatarColor: '#000',
});
const ana = usuario('ana'), bob = usuario('bob'), inactivo = usuario('inactivo', false);
w.localStorage.setItem('timia_admin_users', JSON.stringify([ana, bob, inactivo]));
w.localStorage.setItem('timia_admin_projects', JSON.stringify([{
  id: 'MAIL', name: 'Proyecto <correo>', active: true, tipo: 'tym',
}]));
const { seleccionarCorreoTym, generarCorreoTym, sanearCorreoTym, errorRangoCorreo } = await import('../src/modules/tym/correoTym');
const { configuracionSeguimiento, resumenSeguimiento, fechaLocal } = await import('../src/modules/tym/etapas');
const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const ReporteBase = (await import('../src/modules/tym/ReporteCorreoTym')).default;
function Reporte(props: Omit<React.ComponentProps<typeof ReporteBase>, 'desde' | 'hasta' | 'onDesde' | 'onHasta'>) {
  const [inicio, setInicio] = React.useState(() => `${fechaLocal().slice(0, 8)}01`);
  const [fin, setFin] = React.useState(() => fechaLocal());
  return <ReporteBase {...props} desde={inicio} hasta={fin} onDesde={setInicio} onHasta={setFin}/>;
}
const Seguimiento = (await import('../src/modules/tym/SeguimientoTym')).default;
const SetupProject = (await import('../src/components/SetupProject')).default;
const { AuthProvider, MOCK_ACCOUNTS } = await import('../src/contexts/AuthContext');
// Crear y configurar un proyecto abierto son permisos: la vista necesita saber
// quién está dentro, así que se monta con sesión de PM, que es quien los tiene.
// La sesión solo se restaura si el id existe entre las cuentas reales, así que
// se toma de ahí en vez de inventar un usuario.
const jefa = MOCK_ACCOUNTS.find(a => a.role === 'pm')!;
const conSesion = (nodo: React.ReactElement) => {
  w.localStorage.setItem('timia_hub_user', JSON.stringify(jefa));
  return <AuthProvider>{nodo}</AuthProvider>;
};
const { adminStore } = await import('../src/lib/adminStore');

const et = (id: string, patch: Partial<EtapaTym> = {}): EtapaTym => ({
  id, label: id, peso: 0, responsableId: 'ana', estado: 'in-progress',
  estadoDesde: '2026-11-15T12:00:00.000Z', ...patch,
});
const etapas = [
  et('avance', { nombreHtml: '<p>Revisar <strong>contrato</strong> <a href="https://example.test">PR</a></p>' }),
  et('alerta1', { estado: 'review', tipoIncidencia: 'alerta', alerta: '<No perder> validación' }),
  et('alerta2', { estado: 'review', tipoIncidencia: 'alerta', alerta: 'Otro aviso' }),
  et('bloqueo', { estado: 'review', tipoIncidencia: 'bloqueante', alerta: 'Acceso pendiente' }),
  et('completada', { estado: 'done' }), et('backlog', { estado: 'backlog' }),
  // Backlog con incidencia registrada: el correo de alertas y bloqueantes
  // existe para contar justamente esto, y el filtro de Backlog lo tiraba.
  et('backlogBloqueante', { estado: 'backlog', tipoIncidencia: 'bloqueante', alerta: 'Falta el acceso' }),
  et('backlogAlerta', { estado: 'backlog', tipoIncidencia: 'alerta', alerta: 'Sin definición funcional' }),
  // Marcar el tipo sin escribir nada no alcanza para entrar.
  et('backlogSinTexto', { estado: 'backlog', tipoIncidencia: 'bloqueante' }),
  et('sinEstadoBloqueante', { estado: undefined, tipoIncidencia: 'bloqueante', alerta: 'Aún sin arrancar' }),
  et('sinEstado', { estado: undefined }), et('otroColaborador', { responsableId: 'bob' }),
  et('noVigente', { responsableId: 'ausente' }), et('inactivo', { responsableId: 'inactivo' }),
  et('sinFecha', { estadoDesde: undefined }),
  et('porCreacion', { estadoDesde: undefined, creada: '2026-11-01' }),
  et('finRango', { fin: '2026-11-30' }),
  et('inicioRango', { fin: '2026-11-01' }),
  et('anterior', { fin: '2026-10-31' }),
  et('fuera', { fin: '2026-12-01' }),
  et('cambioFuera', { estadoDesde: '2020-01-01T00:00:00.000Z' }),
  et('revisionIncompleta', { estado: 'review' }),
];
const estructura: EntregableTym[] = [{ id: 'e', label: 'Entrega <segura>', estado: 'backlog', activities: [
  { id: 'a', label: 'Actividad repetida', etapas },
  { id: 'a2', label: 'Actividad repetida', etapas: [et('segundoId')] },
] }];
const desde = '2026-11-01', hasta = '2026-11-30';
const seleccion = seleccionarCorreoTym(estructura, [ana, bob, inactivo], 'ana', desde, hasta);
assert.equal(seleccion.revisionesIncompletas, 1);
const ids = seleccion.entregables.flatMap(e => e.activities.flatMap(a => a.etapas.map(x => x.id)));
for (const id of ['backlog', 'sinEstado', 'otroColaborador', 'noVigente', 'inactivo', 'fuera', 'anterior',
  'backlogSinTexto']) assert.ok(!ids.includes(id), id);
// Una alerta o un bloqueante entran aunque la etapa no haya arrancado: el
// bloqueante suele ser la razón de que siga en Backlog.
for (const id of ['backlogBloqueante', 'backlogAlerta', 'sinEstadoBloqueante']) assert.ok(ids.includes(id), id);
assert.ok(ids.includes('finRango'));
for (const id of ['inicioRango', 'sinFecha', 'porCreacion', 'cambioFuera']) assert.ok(ids.includes(id), id);
assert.equal(seleccion.entregables[0].activities.length, 2, 'Agrupa por id, no por nombres iguales');
const global = seleccionarCorreoTym(estructura, [ana, bob, inactivo], null, desde, hasta);
assert.ok(global.entregables[0].activities[0].etapas.some(x => x.id === 'otroColaborador'));
assert.deepEqual(global.grupos.map(g => g.persona.id), ['ana', 'bob']);
const globalHtml = generarCorreoTym(global, { proyecto: 'Global', colaborador: 'Panorama General', desde, hasta });
assert.ok(globalHtml.includes('Desarrollador: ana</strong>') && globalHtml.includes('Desarrollador: bob</strong>'), 'Separa desarrolladores con coincidencias');
assert.ok(errorRangoCorreo('2026-02-30', hasta));
assert.ok(errorRangoCorreo(hasta, desde));

const html = generarCorreoTym(seleccion, { proyecto: 'Proyecto <correo>', colaborador: 'ana', desde, hasta });
const salida = document.createElement('div'); salida.innerHTML = html;
assert.ok(!salida.textContent?.includes('Proyecto <correo>'));
assert.ok(!salida.textContent?.includes('Colaborador:'));
assert.ok(!salida.textContent?.includes('Período:'));
assert.ok(!salida.textContent?.includes('Estado actual de etapas'));
assert.ok(!salida.textContent?.includes('Avances Ejecutivos'));
assert.ok(salida.textContent?.includes('Entrega <segura>'));
assert.equal(salida.querySelectorAll('hr').length, 1);
assert.equal(salida.querySelector('correo'), null);
assert.equal(salida.querySelector('strong')?.style.color, 'rgb(0, 0, 0)');
assert.ok(salida.querySelector('[data-subtarea]')?.getAttribute('style')?.includes('font-weight: 600'));
assert.ok(salida.querySelector('em'));
assert.ok(salida.querySelector('li > ul > li > ul > li > ul > li'), 'Consolidado con cuatro niveles');
const titulo = Array.from(salida.querySelectorAll('p > strong')).find(n => n.textContent?.includes('Entrega'));
assert.equal(titulo?.textContent?.match(/⚠️/g)?.length, 1);
assert.equal(titulo?.textContent?.match(/🔴/g)?.length, 1);
assert.ok(salida.textContent?.includes('[Detenido]'));
assert.ok(salida.textContent?.includes('[Completado]'));
assert.ok(!salida.textContent?.includes('Fecha de creación utilizada'));
assert.ok(salida.textContent?.includes('Revisiones pendientes'));
assert.ok((salida.textContent?.indexOf('Entrega <segura>') ?? -1) < (salida.textContent?.indexOf('Revisiones pendientes') ?? -1));
assert.equal(salida.querySelector('li p')?.getAttribute('style')?.includes('display: inline'), true);
assert.ok(!salida.textContent?.includes('📝'));
// ── Enlaces del avance en el correo ──────────────────────────────────────────
// Omar pidió (correo del 2 de diciembre) que un enlace escrito en el avance
// llegue clickeable. Se hace escapando el texto y detectando las URLs, nunca
// renderizando el HTML que escribió la persona: eso sería inyección en el buzón
// de quien abre el correo. Estas comprobaciones fijan las dos mitades.
const conEnlaces: EntregableTym[] = [{ id: 'l', label: 'Enlaces', estado: 'backlog', activities: [
  { id: 'la', label: 'Actividad', etapas: [
    et('urlSuelta', { nombreHtml: undefined, label: 'Avance en https://example.test/pr/42, pendiente revisar' }),
    et('urlEnHtml', { nombreHtml: '<p>Ver <strong>PR</strong> en https://example.test/pr/7.</p>' }),
    et('urlEnAlerta', { estado: 'review', tipoIncidencia: 'alerta', alerta: 'Esperando https://example.test/ticket/9' }),
    et('intentoHtml', { nombreHtml: undefined, label: '<img src=x onerror=alert(1)> y <b>negrita</b>' }),
  ] },
] }];
const htmlEnlaces = generarCorreoTym(
  seleccionarCorreoTym(conEnlaces, [ana], 'ana', desde, hasta),
  { proyecto: 'Enlaces', colaborador: 'ana', desde, hasta });
const vistaEnlaces = document.createElement('div'); vistaEnlaces.innerHTML = htmlEnlaces;
const href = (parcial: string) => Array.from(vistaEnlaces.querySelectorAll('a'))
  .find(a => a.getAttribute('href')?.includes(parcial));
assert.ok(href('/pr/42'), 'URL suelta en el nombre se vuelve enlace');
assert.ok(href('/pr/7'), 'URL suelta dentro de HTML saneado también');
assert.ok(href('/ticket/9'), 'URL suelta en la justificación de la alerta también');
for (const a of vistaEnlaces.querySelectorAll('a')) {
  assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(a.getAttribute('target'), '_blank');
  assert.ok(/^https?:\/\//.test(a.getAttribute('href') ?? ''), 'Solo http(s)');
}
// La puntuación final no entra en el enlace.
assert.equal(href('/pr/42')!.getAttribute('href'), 'https://example.test/pr/42');
assert.equal(href('/pr/7')!.getAttribute('href'), 'https://example.test/pr/7');
// Y lo que escribió la persona sigue escapado: ni etiquetas ni atributos suyos.
assert.equal(vistaEnlaces.querySelector('img'), null, 'El HTML del usuario no se renderiza');
assert.equal(vistaEnlaces.querySelector('[onerror]'), null, 'Ningún atributo del usuario sobrevive');
assert.ok(vistaEnlaces.textContent?.includes('<img src=x onerror=alert(1)> y <b>negrita</b>'),
  'Se ve tal cual lo escribió, como texto');

const saneado = sanearCorreoTym('<p style="color:red;background:yellow" onclick="alert(1)">Seguro<script>alert(1)</script><a href="javascript:alert(1)">enlace</a><img src=x></p>');
assert.ok(!/onclick|javascript:|<script|<img|red|yellow/.test(saneado));
assert.ok(sanearCorreoTym(saneado).includes('Seguro'));
const vacio = generarCorreoTym(seleccionarCorreoTym([], [ana], null, desde, hasta), { proyecto: 'Vacío', colaborador: 'Vista global', desde, hasta });
assert.ok(!vacio.includes('Vacío') && !vacio.includes('Vista global') && !vacio.includes('Avances Ejecutivos'));
assert.ok(vacio.includes('No se reportan alertas.') && vacio.includes('No se reportan bloqueantes.'));
assert.deepEqual(configuracionSeguimiento(undefined), { dias: 7, invalida: false });
for (const invalido of [0, -1, 1.5, NaN, Infinity, '3', null]) assert.equal(configuracionSeguimiento(invalido).invalida, true);
assert.equal(configuracionSeguimiento(3).dias, 3);
const reloj = new Date('2026-11-20T12:00:00.000Z');
const conUmbral: EntregableTym[] = [{ id: 'u', label: 'U', activities: [{ id: 'ua', label: 'UA', etapas: [et('u')] }] }];
assert.equal(resumenSeguimiento(conUmbral, reloj, 5).estancadas.length, 0);
assert.equal(resumenSeguimiento(conUmbral, new Date(reloj.getTime() + 1), 5).estancadas.length, 1);
assert.equal(resumenSeguimiento(conUmbral, reloj, 7).estancadas.length, 0);

const container: HTMLElement = w.document.getElementById('root')!;
const root = createRoot(container);
const snapshot = () => JSON.stringify(Object.fromEntries(Array.from({ length: w.localStorage.length }, (_, i) => {
  const k = w.localStorage.key(i)!; return [k, w.localStorage.getItem(k)];
})));
async function click(texto: string) {
  const b = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === texto);
  assert.ok(b, texto);
  await act(async () => { b.click(); });
}
async function cambiar(input: HTMLInputElement, valor: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(input, valor);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
}
try {
  await act(async () => { root.render(<Seguimiento entregables={[]} equipo={[ana]} umbralDias={3}/>); });
  // El bloque "Foco de seguimiento" se quitó: quedan las cuatro tarjetas-contador
  // (clickeables) y el desglose vive en el modal que abren. Vacías = 0.
  assert.equal(container.querySelectorAll('[aria-label^="Seguimiento:"]').length, 0, 'Ya no hay bloque de Foco de seguimiento');
  const tarjeta = (umbral: number) => container.querySelector<HTMLButtonElement>(`[aria-label="Ver desglose: Etapas sin cambio >${umbral} días"]`)!;
  assert.ok(tarjeta(3), 'La tarjeta de sin-cambio lleva su umbral');
  assert.equal(tarjeta(3).querySelector('strong')?.textContent, '0');

  const estancada = et('estancada', { estadoDesde: new Date(Date.now() - 4 * 86400000).toISOString() });
  const ramas: EntregableTym[] = [{ id: 's', label: 'S', activities: [{ id: 'a', label: 'A', etapas: [estancada] }] }];
  await act(async () => { root.render(<Seguimiento entregables={ramas} equipo={[ana]} umbralDias={3}/>); });
  assert.equal(tarjeta(3).querySelector('strong')?.textContent, '1', 'Cuenta la etapa estancada');
  await act(async () => { tarjeta(3).dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
  const modal = container.querySelector<HTMLElement>('[role="dialog"]')!;
  assert.ok(modal.textContent?.includes('días sin actualizar'), 'El desglose muestra los días sin actualizar');
  await act(async () => { modal.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });

  await act(async () => { root.render(<Seguimiento entregables={ramas} equipo={[ana]} umbralDias={7}/>); });
  assert.equal(tarjeta(7).querySelector('strong')?.textContent, '0', 'El mismo dato respeta un umbral diferente');

  const actual = et('actual', { estadoDesde: undefined });
  await act(async () => { root.render(<Seguimiento entregables={[{ id: 's', label: 'S', activities: [{ id: 'a', label: 'A', etapas: [actual] }] }]} equipo={[ana]}/>); });
  assert.ok(container.textContent?.includes('Sin historial de estado'));

  const ahora = fechaLocal();
  const datosActuales: EntregableTym[] = [{ id: 'hoy', label: 'Reporte hoy', activities: [
    { id: 'act', label: 'Trabajo', etapas: [et('actual', { estadoDesde: new Date().toISOString() })] },
  ] }];
  const antes = snapshot();
  await act(async () => { root.render(<Reporte projectId="MAIL" entregables={datosActuales} personaId="ana" usuario={ana} bloqueado={false}/>); });
  assert.equal(container.querySelector<HTMLInputElement>('[aria-label="Fecha fin del reporte"]')!.value, ahora);
  assert.equal(container.querySelector<HTMLInputElement>('[aria-label="Fecha inicio del reporte"]')!.value, `${ahora.slice(0, 8)}01`);
  await click('📋 VER REPORTE PARA CORREO');
  const editor = container.querySelector<HTMLDivElement>('[contenteditable="true"]')!;
  assert.ok(editor.textContent?.includes('Reporte hoy'));
  editor.innerHTML += '<p>Edición manual <strong>con formato</strong></p>';
  let contenidoCopiado = '';
  Object.defineProperty(w.document, 'execCommand', { configurable: true, value: (cmd: string) => {
    if (cmd === 'copy') {
      const rango = w.getSelection()!.getRangeAt(0);
      const fragmento = w.document.createElement('div'); fragmento.append(rango.cloneContents());
      contenidoCopiado = fragmento.innerHTML; return true;
    }
    return false;
  } });
  await click('📋 COPIAR TODO');
  assert.ok(contenidoCopiado.includes('Edición manual') && contenidoCopiado.includes('<strong'));
  assert.equal(w.getSelection()!.rangeCount, 0);
  assert.ok(container.textContent?.includes('✅ COPIADO'));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 2100)); });
  assert.ok(container.textContent?.includes('📋 COPIAR TODO'));
  Object.defineProperty(w.document, 'execCommand', { configurable: true, value: () => false });
  await click('📋 COPIAR TODO');
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('no permitió copiar'));
  assert.equal(container.textContent?.includes('✅ COPIADO'), false);
  assert.equal(w.getSelection()!.rangeCount, 0);
  await click('Cerrar reporte');
  assert.equal(snapshot(), antes, 'Consultar, editar y copiar reporte no escribe datos');
  await cambiar(container.querySelector<HTMLInputElement>('[aria-label="Fecha inicio del reporte"]')!, '2099-01-01');
  await click('📋 VER REPORTE PARA CORREO');
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('fecha fin'));
  assert.equal(!!container.querySelector('[contenteditable]'), false);
  await act(async () => { root.render(<Reporte projectId="MAIL" entregables={datosActuales} personaId="bob" usuario={ana} bloqueado={false}/>); });
  assert.equal(Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('VER REPORTE'))?.disabled, true,
    'No genera reportes ajenos sin consulta ampliada');
  await act(async () => { root.render(null); });
  await act(async () => { root.render(<Reporte projectId="MAIL" entregables={datosActuales} personaId="ana" usuario={ana} bloqueado={false}/>); });
  await click('📋 VER REPORTE PARA CORREO');
  assert.equal(container.querySelector('[contenteditable]')?.textContent?.includes('Edición manual'), false, 'Reabrir genera un borrador nuevo');
  Object.defineProperty(w.document, 'execCommand', { configurable: true, value: () => { throw new Error('Portapapeles no disponible'); } });
  await click('📋 COPIAR TODO');
  assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('Portapapeles no disponible'));
  assert.equal(w.getSelection()!.rangeCount, 0);
  await click('Cerrar reporte');

  await act(async () => { root.render(conSesion(<SetupProject templates={[]} selectedTemplateId="" onSelectTemplate={() => {}} onNext={() => {}}/>)); });
  const nombre = container.querySelector<HTMLInputElement>('input[placeholder^="Ej:"]')!;
  await cambiar(nombre, 'Configuración umbral');
  await click('Abierto · T&MPor tiempo y materiales. Sin estimación: se crean tareas.');
  const campo = container.querySelector<HTMLInputElement>('[aria-label="Días sin cambio de estado"]')!;
  assert.equal(campo.value, '7');
  for (const valor of ['', '0', '-1', '1.5']) {
    await cambiar(campo, valor); await click('Crear proyecto');
    assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes('entero positivo'));
  }
  await cambiar(campo, '3'); await click('Crear proyecto');
  const proyecto = adminStore.getProjects().find(p => p.name === 'Configuración umbral')!;
  assert.equal(proyecto.diasSinCambioTym, 3);
  adminStore.saveProjects(adminStore.getProjects().map(p => p.id === proyecto.id ? { ...p, name: 'Editado' } : p));
  assert.equal(adminStore.getProjects().find(p => p.id === proyecto.id)?.diasSinCambioTym, 3);
  await act(async () => { root.render(null); });
  await act(async () => { root.render(conSesion(<SetupProject templates={[]} selectedTemplateId="" onSelectTemplate={() => {}} onNext={() => {}}/>)); });
  assert.equal(!!container.querySelector('[aria-label="Días sin cambio de estado"]'), false);
  await cambiar(container.querySelector<HTMLInputElement>('input[placeholder^="Ej:"]')!, 'Cerrado sin umbral');
  await click('Siguiente: Estimar plan');
  assert.equal(adminStore.getProjects().find(p => p.name === 'Cerrado sin umbral')?.diasSinCambioTym, undefined);
  await act(async () => { root.render(null); });
  await act(async () => { root.render(conSesion(<SetupProject templates={[]} selectedTemplateId="" onSelectTemplate={() => {}} onNext={() => {}}/>)); });
  await cambiar(container.querySelector<HTMLInputElement>('input[placeholder^="Ej:"]')!, 'Tym predeterminado');
  await click('Abierto · T&MPor tiempo y materiales. Sin estimación: se crean tareas.');
  await click('Crear proyecto');
  assert.equal(adminStore.getProjects().find(p => p.name === 'Tym predeterminado')?.diasSinCambioTym, 7);
  console.log('OK: umbral configurable, foco vacío, selección de correo, jerarquía HTML segura, edición y copiado con errores visibles');
} finally {
  await act(async () => { root.unmount(); });
  dom.window.close();
}
