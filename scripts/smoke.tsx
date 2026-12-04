// Smoke test: monta PlanDeTrabajo y Estimaciones en jsdom con db.json + datos viejos
// y simula clicks. Uso: npm run smoke
import fs from 'fs';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w: any = dom.window;
for (const k of ['window','document','HTMLElement','Node','Element','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','MutationObserver','localStorage','MouseEvent','Event']) { try { (globalThis as any)[k] = w[k]; } catch {} }
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
// jsdom no trae ResizeObserver y la matriz del cronograma lo usa para medirse.
// Sin esto, Estimaciones reventaba en cada corrida y el fallo se daba por
// normal, que es la peor forma de tener una prueba.
w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
// jsdom tampoco implementa scrollTo, y alguna vista lo usa al abrir un formulario.
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = () => {};
(globalThis as any).ResizeObserver = w.ResizeObserver;
w.confirm = () => true;
w.prompt = () => null;
const db = JSON.parse(fs.readFileSync('public/db.json','utf8'));
for (const [k,v] of Object.entries(db)) if (k.startsWith('timia_')) w.localStorage.setItem(k, JSON.stringify(v));
// La lista de proyectos manda: en cuanto tiene algo, PROJECTS deja de usar el
// piloto, así que si solo se agrega el demo de T&M el proyecto cerrado
// desaparece para quien ve todos los proyectos y su bitácora se ve vacía.
w.localStorage.setItem('timia_admin_projects', JSON.stringify([
  ...JSON.parse(w.localStorage.getItem('timia_admin_projects') ?? '[]'),
  { id: 'MIGBD', name: 'Migración BD a ADA', area: 'Juan Pérez', color: '#7c3aed',
    client: 'BBVA Colombia', sda: 'SDATOOL-54364', active: true },
  { id: 'TYM-DEMO', name: 'Proyecto abierto demo', client: 'Demo', active: true, tipo: 'tym' },
]));
w.localStorage.setItem('timia_admin_users', JSON.stringify([
  ...JSON.parse(w.localStorage.getItem('timia_admin_users') ?? '[]'),
  { id: 'tym-dev', name: 'Developer T&M', email: 'tym@example.test', role: 'developer',
    projectIds: ['TYM-DEMO'], active: true, initials: 'TD', avatarColor: '#0d9488' },
]));
// Restos de versiones anteriores que pueden quedar en el navegador
w.localStorage.setItem('timia_notes_MIGBD', JSON.stringify({ pasos:['x'] }));
w.localStorage.setItem('timia_notes_OTRO', 'garbage{');
// Un proyecto abierto con tareas, para que la vista T&M se monte con contenido
// y la acción de seguimiento abra el panel de avance.
w.localStorage.setItem('timia_tym_planes', JSON.stringify({ 'TYM-DEMO': {
  projectId: 'TYM-DEMO', bloques: ['Incidencias'],
  tareas: [
    { id: 't1', nombre: 'Atención de incidencias', bloque: 'Incidencias', responsable: 'Developer T&M', estado: 'en-curso', pct: 60, creada: '2026-11-01T12:00:00Z' },
    { id: 't2', nombre: 'Ajustes de validación', bloque: 'Incidencias', estado: 'finalizada', pct: 100, creada: '2026-11-02T12:00:00Z' },
  ],
  historial: { t1: [{ fecha: '2026-11-20T12:00:00Z', de: 40, a: 60, quien: 'Amilkar', nota: 'reglas validadas' }] },
} }));
// Un proyecto cerrado con su plan generado. Sin esto, la vista del plan se
// montaba vacía y todo lo que cuelga de ella —el panel de la tarea, los
// correos, las alertas— no se probaba nunca.
w.localStorage.setItem('timia_projects', JSON.stringify([
  { id:'MIGBD', name:'Migración BD a ADA', area:'Juan Pérez', color:'#7c3aed', priority:'Alta',
    client:'BBVA Colombia', startDate:'2026-09-01', active:true, sda:'SDATOOL-54364' },
]));
w.localStorage.setItem('timia_plan_configs', JSON.stringify({
  MIGBD: {
    projectId:'MIGBD', totalWeeks:12, startDate:'2026-09-01', generatedAt:'2026-09-01T12:00:00Z',
    entregables: [
      { id:'e1', label:'Documentación y gobierno', activities: [
        { label:'Diccionario de datos', startWeek:1, endWeek:3,
          etapas:[{ id:'et1', label:'Borrador', peso:50 }, { id:'et2', label:'Aprobación', peso:50 }] },
        { label:'Envío a gobierno', startWeek:3, endWeek:5, resp:'bbva' },
      ]},
      { id:'e2', label:'Ingesta', activities: [
        { label:'Schemas Work', startWeek:4, endWeek:7 },
        { label:'Construcción del proceso', startWeek:6, endWeek:11 },
      ]},
    ],
  },
}));
w.localStorage.setItem('timia_plan_pcts', JSON.stringify({
  'MIGBD-e1-0': 100, 'MIGBD-e1-1': 40, 'MIGBD-e2-0': 60, 'MIGBD-e2-1': 10,
}));
w.localStorage.setItem('timia_plan_pct_historial', JSON.stringify([
  { id:'h1', clave:'MIGBD-e2-0', planKey:'MIGBD', de:30, a:60, por:'Amilkar Bolaño',
    en: new Date(Date.now() - 2 * 86400000).toISOString() },
]));
w.localStorage.setItem('timia_plan_issues', JSON.stringify([
  { id:'is1', planKey:'MIGBD', type:'bloqueante', title:'Gobierno no aprueba el diccionario',
    startDate:'2026-11-10', createdBy:'Amilkar Bolaño', createdAt:'2026-11-10T12:00:00Z',
    responsable:'Gobierno del Dato BBVA', hiloIds:['hi1'],
    impacts:[{ planKey:'MIGBD', entregableId:'e1', actIdx:1 }] },
]));
w.localStorage.setItem('timia_mail_hilos', JSON.stringify([
  { id:'hi1', planKey:'MIGBD', projectId:'MIGBD', asunto:'Aprobación del diccionario MIGBD',
    estado:'abierto', responsable:'bbva', desde:'2026-11-10', abiertoEl:'2026-11-10',
    seguimiento:[], creadoPor:'Amilkar Bolaño', creadoEn:'2026-11-10T12:00:00Z' },
]));
w.localStorage.setItem('timia_links', JSON.stringify([
  { id:'l1', projectId:'MIGBD', title:'Repositorio del proceso', url:'https://example.com/repo',
    category:'Bitbucket', descripcion:'', fecha:'2026-11-01', quien:'Amilkar' },
]));
w.localStorage.setItem('timia_kanban_tasks', JSON.stringify([
  { id:'plan-MIGBD-main-e2-0', title:'Schemas Work', description:'Plan de trabajo · Ingesta',
    priority:'Media', startDate:'2026-09-21', endDate:'2026-10-16', status:'in-progress',
    assigneeIds:[], projectId:'MIGBD', entregableId:'e2', actIdx:0, fromPlan:true, isLocked:true,
    links:[], comments:[{ id:'c1', userId:'u-santi', userName:'Santiago Coronado', userInitials:'SC',
                          userColor:'#0369a1', text:'Los schemas de Work quedaron cargados.',
                          date:'20 nov 2026' }] },
]));

// Se agregan a los que ya hay: sustituir la lista entera borraba al
// developer de T&M y la vista de proyectos abiertos se quedaba sin su
// filtro de personas, que es justo lo que se prueba más abajo.
w.localStorage.setItem('timia_admin_users', JSON.stringify([
  ...JSON.parse(w.localStorage.getItem('timia_admin_users') ?? '[]'),
  { id:'u-amilkar', name:'Amilkar José Bolaño', email:'amilkar.bolano@timia.ai', role:'tech_lead',
    projectIds:['MIGBD'], initials:'AB', avatarColor:'#7c3aed', active:true },
  { id:'u-juliana', name:'Juliana Garzón', email:'juliana.garzon@timia.ai', role:'tech_lead',
    projectIds:['MIGBD'], initials:'JG', avatarColor:'#0891b2', active:true },
]));
w.localStorage.setItem('timia_bitacora', JSON.stringify([
  { id:'b1', fecha:'2026-11-20', quien:'Juan Pérez', projectId:'MIGBD', tipo:'Modelo',
    descripcion:'Eliminación de escritura en ruta temporal', motivo:'Lo pidió gobierno',
    tablasAfectadas:'t_do8w_nps', jira:'DECRONOS-1537', responsable:'Amilkar José Bolaño',
    horasEstimadas:16, modo:'extiende',
    impacts:[{ planKey:'MIGBD', entregableId:'e2', actIdx:1 }] },
]));

const errors: string[] = [];
let failed = false;
(async () => {
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const auth: any = await import('../src/contexts/AuthContext.tsx');
  const PlanDeTrabajo = (await import('../src/components/PlanDeTrabajo.tsx')).default;
  const PMDashboard = (await import('../src/components/PMDashboard.tsx')).default;
  const DashboardTym = (await import('../src/modules/tym/DashboardTym.tsx')).default;
  const Estimaciones = (await import('../src/components/Estimaciones.tsx')).default;
  const Bitacora = (await import('../src/components/Bitacora.tsx')).default;
  const ActivityReport = (await import('../src/components/ActivityReport.tsx')).default;
  const ProyectoTym = (await import('../src/modules/tym/ProyectoTym.tsx')).default;
  const CrearTareas = (await import('../src/modules/tym/CrearTareas.tsx')).default;
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  console.error = (...a:any[]) => { const s = a.join(' '); if (!s.includes('act(')) errors.push('console.error: ' + s.slice(0,300)); };
  for (const acc of auth.MOCK_ACCOUNTS) {
    if (!acc.projectIds.includes('TYM-DEMO')) acc.projectIds.push('TYM-DEMO');
    w.localStorage.setItem('timia_hub_user', JSON.stringify(acc));
    for (const [name, C, props] of [['Plan', PlanDeTrabajo, {}], ['Estim', Estimaciones, { onViewChange:()=>{}, onBack:()=>{} }], ['Tareas', Bitacora, {}], ['TR', ActivityReport, { user: acc }], ['Dash', PMDashboard, { onViewChange: () => {} }], ['DashTym', DashboardTym, { onViewChange: () => {} }], ['TymProy', ProyectoTym, { projectId: 'TYM-DEMO' }], ['TymTareas', CrearTareas, { projectId: 'TYM-DEMO', onListo: () => {} }]] as any) {
      const el = w.document.createElement('div'); w.document.body.appendChild(el);
      const root = createRoot(el, { onUncaughtError: (e:any) => errors.push('uncaught: ' + (e?.stack ?? e)), onCaughtError: (e:any) => errors.push('caught: ' + (e?.stack ?? e)) } as any);
      const click = async (label: string) => {
        const btn = Array.from(el.querySelectorAll('button')).find((b:any) => b.textContent.trim().startsWith(label));
        if (!btn) return;
        await act(async () => { (btn as any).dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
      };
      try {
        await act(async () => { root.render(React.createElement(auth.AuthProvider, null, React.createElement(C, props))); });
        for (const p of ['FICO','CRONOS','NGA','FICO','General','Ver cronogramas en el tiempo','Input','FICO 2.0','Randómico','Principal','+ Bloqueante','+ Seleccionar tareas','Confirmar','+ Alerta','+ Seleccionar tareas','Cancelar','+ Cronograma','Nuevo cambio','Cargar TR','Features y horas','Nueva feature','Cumplimiento','Validación','Generar standup','Correos','Links importantes','Horas del anexo']) await click(p);
        const row = el.querySelector('tbody tr'); if (row) await act(async () => { row.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
        if (name === 'TymProy') {
          const filtro = el.querySelector('select[aria-label="Visualizar trabajo de"]') as HTMLSelectElement | null;
          if (filtro) await act(async () => {
            filtro.value = 'tym-dev';
            filtro.dispatchEvent(new w.Event('change', { bubbles: true }));
          });
          await click('Actualizar avance');
          if (!el.querySelector('[role="dialog"]')) errors.push('falta panel de avance en TymProy');
        }
        // Que la vista monte no basta: lo que se agregó tiene que estar ahí.
        const debe: Record<string, string[]> = {
          Plan: ['Correos', 'Links importantes', 'Alertas y bloqueantes', 'Aprobación del diccionario'],
          Dash: ['Generar standup', 'Bloqueantes · alertas'],
          DashTym: ['Dashboard T&amp;M', 'Abrir proyecto abierto'],
        };
        for (const t of debe[name] ?? []) {
          if (!el.innerHTML.includes(t)) errors.push(`falta en ${name}: ${t}`);
        }
        // Renombrar un proyecto lo pueden quienes lo administran, y el
        // servidor exige lo mismo para escribir timia_admin_projects: si el
        // lápiz apareciera para otros, el guardado moriría con un 403.
        if (name === 'Tareas') {
          // Según el rol, los clicks de arriba pueden dejar abierto el
          // standup o el formulario, y entonces la tabla no está en
          // pantalla: se cierran para que la prueba mire siempre lo mismo.
          await click('Cerrar');
          await click('Cancelar');
          // Se podía crear y borrar un cambio funcional, pero no corregirlo:
          // un error en las horas o en las tareas impactadas obligaba a
          // borrarlo y volverlo a escribir, perdiendo fecha y autor.
          const lapiz = el.innerHTML.includes('Editar este cambio');
          const escribe = auth.canAccess(acc.role, 'write_bitacora');
          if (lapiz !== escribe) errors.push(`Tareas: el lápiz de editar ${lapiz ? 'aparece' : 'falta'} para ${acc.role}`);

          // Y que al corregir no se pierda de quién era ni de cuándo.
          if (escribe) {
            const btn = [...el.querySelectorAll('button')].find(b => b.getAttribute('title') === 'Editar este cambio');
            if (!btn) errors.push('Tareas: no se encontró el botón de editar');
            else {
              await act(async () => { btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
              const campo = [...el.querySelectorAll('textarea')]
                .find(i => (i as HTMLTextAreaElement).value === 'Eliminación de escritura en ruta temporal') as HTMLTextAreaElement | undefined;
              if (!campo) errors.push('Tareas: el formulario no se cargó con el cambio que se está editando');
              else {
                const setter = Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value')!.set!;
                await act(async () => {
                  setter.call(campo, 'Descripción corregida');
                  campo.dispatchEvent(new w.Event('input', { bubbles: true }));
                });
                const guardar = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('Guardar correcciones'));
                if (!guardar) errors.push('Tareas: el botón no dice que se están guardando correcciones');
                else {
                  await act(async () => { guardar.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
                  const guardados = JSON.parse(w.localStorage.getItem('timia_bitacora') ?? '[]');
                  if (guardados.length !== 1) errors.push(`Tareas: corregir duplicó el cambio (${guardados.length} registros)`);
                  const e0 = guardados[0] ?? {};
                  if (e0.descripcion !== 'Descripción corregida') errors.push('Tareas: la corrección no se guardó');
                  if (e0.id !== 'b1' || e0.fecha !== '2026-11-20' || e0.quien !== 'Juan Pérez') {
                    errors.push('Tareas: corregir cambió el id, la fecha o el autor');
                  }
                  if (e0.horasEstimadas !== 16 || (e0.impacts ?? []).length !== 1) {
                    errors.push('Tareas: corregir perdió las horas o las tareas impactadas');
                  }
                  // Se deja como estaba para el siguiente rol.
                  w.localStorage.setItem('timia_bitacora', JSON.stringify([{ ...e0, descripcion: 'Eliminación de escritura en ruta temporal' }]));
                }
              }
            }
          }
        }
        if (name === 'Plan' || name === 'Dash') {
          const lapiz = el.innerHTML.includes('Renombrar proyecto');
          // Renombrar dejó de ser cosa del Panel Admin: tiene permiso propio,
          // para que un líder técnico pueda cambiarle el nombre a su frente sin
          // que le abramos la administración entera de la plataforma.
          const administra = auth.canAccess(acc.role, 'projects.rename')
                          || auth.canAccess(acc.role, 'projects.manage');
          if (lapiz !== administra) {
            errors.push(`${name}: el lápiz de renombrar ${lapiz ? 'aparece' : 'falta'} para ${acc.role}`);
          }
        }
        console.log(acc.role.padEnd(13), name, errors.length ? 'ERRORS' : 'OK', el.innerHTML.length);
      } catch (e:any) { errors.push('act: ' + e.stack); console.log(acc.role, name, 'THROW'); }
      if (errors.length) { failed = true; console.log(errors.map(e => e.split('\n').slice(0,6).join('\n')).join('\n---\n')); errors.length = 0; }
      root.unmount(); el.remove();
    }
  }
  process.exit(failed ? 1 : 0);
})();
