import { adminStore, type KanbanTask } from '../../lib/adminStore';
import { esObjeto, leerConfiguraciones } from '../../lib/planStructure';
import { guardarEstructura, guardarPlan, leerEstructura, leerPlan } from './almacen';
import { accesoTym, developersDelProyecto, estructuraConResponsables, type UsuarioTym } from './responsables';
import { esEstado, type EntregableTym, type EstadoTarea, type PlanTym, type SeguimientoSinCambioTym } from './tipos';
import { ErrorOperacionTym, fechaLocal, fechaValida, incidenciaCompleta, sanearNombre } from './etapas';
import { esVisible, normalizarEstadosPadres } from './visibilidad';
import { cumplePermisoApiTym, puedeOperarTym } from './permisosTym';

export const CAMBIO_TYM = 'timia-tym-change';
export const TIPOS_TYM = { entregable: 'Entregable', actividad: 'Actividad', etapa: 'Etapa' } as const;
type Tipo = keyof typeof TIPOS_TYM;
interface Nodo {
  id: string;
  tipo: Tipo;
  label: string;
  contexto: string;
  responsableId?: string;
  estado: EstadoTarea;
  visible: boolean;
}

function nodos(plan: PlanTym, entregables: EntregableTym[]): Nodo[] {
  const equipo = developersDelProyecto(plan.projectId);
  const propietario = (id?: string) => equipo.some(u => u.id === id) ? id : undefined;
  return estructuraConResponsables(entregables, plan, equipo).flatMap(e => [
    { id: e.id, tipo: 'entregable' as const, label: e.label, contexto: '', responsableId: propietario(e.responsableId), estado: e.estado ?? 'backlog', visible: esVisible(e) },
    ...e.activities.flatMap(a => [
      { id: a.id!, tipo: 'actividad' as const, label: a.label, contexto: e.label, responsableId: propietario(a.responsableId), estado: plan.tareas.find(t => t.id === a.id)?.estado ?? 'backlog', visible: esVisible(e) && esVisible(a) },
      ...(a.etapas ?? []).map(et => ({
        id: et.id, tipo: 'etapa' as const, label: et.label, contexto: `${e.label} / ${a.label}`,
        responsableId: propietario(et.responsableId), estado: et.estado ?? 'backlog', visible: esVisible(e) && esVisible(a) && esVisible(et),
      })),
    ]),
  ]);
}

function idTarjeta(projectId: string, nodo: Nodo): string {
  return `tym:${encodeURIComponent(projectId)}:${nodo.tipo}:${encodeURIComponent(nodo.id)}`;
}

function guardarTarjetas(tarjetas: KanbanTask[]) {
  localStorage.setItem('timia_kanban_tasks', JSON.stringify(tarjetas));
  adminStore.saveKanbanTasks(tarjetas);
}

function leerTarjetas(): KanbanTask[] {
  const raw: unknown = JSON.parse(localStorage.getItem('timia_kanban_tasks') ?? '[]');
  if (!Array.isArray(raw) || !raw.every(t => esObjeto(t) && typeof t.id === 'string'
    && (t.tym === undefined || (esObjeto(t.tym) && typeof t.projectId === 'string'
      && typeof t.tym.nodoId === 'string' && ['entregable', 'actividad', 'etapa'].includes(String(t.tym.tipo)))))
    || new Set(raw.map(t => t.id)).size !== raw.length) {
    throw new Error('Las tarjetas guardadas no tienen un formato válido. No se sobrescribió el tablero.');
  }
  return adminStore.getKanbanTasks();
}

export function avisarCambioTym() {
  window.dispatchEvent(new Event(CAMBIO_TYM));
}

/** La tarjeta es una proyeccion del nodo; conserva comentarios y enlaces del tablero. */
export function sincronizarTableroTym(plan: PlanTym, entregables: EntregableTym[]) {
  const actuales = leerTarjetas();
  const vinculadas = nodos(plan, entregables).map(n => {
    const id = idTarjeta(plan.projectId, n);
    const anterior = actuales.find(t => t.id === id);
    const tarjeta: KanbanTask = {
      ...anterior, id, title: n.label,
      description: `${TIPOS_TYM[n.tipo]} T&M${n.contexto ? ` · ${n.contexto}` : ''}`,
      projectId: plan.projectId, tym: { tipo: n.tipo, nodoId: n.id, visible: n.visible },
      status: n.estado, assigneeIds: n.responsableId ? [n.responsableId] : [],
      priority: anterior?.priority ?? 'Media', startDate: '', endDate: '',
      isLocked: true, comments: anterior?.comments ?? [], links: anterior?.links ?? [],
    };
    return tarjeta;
  });
  const porId = new Map(vinculadas.map(t => [t.id, t]));
  const siguientes = actuales.flatMap(t => {
    if (!t.tym || t.projectId !== plan.projectId) return [t];
    const vinculada = porId.get(t.id);
    porId.delete(t.id);
    return vinculada ? [vinculada] : [];
  });
  siguientes.push(...porId.values());
  if (JSON.stringify(actuales) !== JSON.stringify(siguientes)) guardarTarjetas(siguientes);
}

export function reconciliarProyectoTym(projectId: string) {
  const guardadas = leerConfiguraciones();
  const seguimientos: unknown = JSON.parse(localStorage.getItem('timia_tym_planes') ?? '{}');
  if (!esObjeto(seguimientos)) throw new Error('El seguimiento guardado no es válido.');
  if (!guardadas[projectId] && leerTarjetas().some(t => t.tym && t.projectId === projectId)) {
    throw new Error('Este frente todavía no se ha sincronizado desde el navegador donde se creó. '
      + 'Pídele a quien lo montó que lo abra una vez. No se modificaron sus datos.');
  }
  if (!guardadas[projectId] && !seguimientos[projectId]) return;
  const plan = leerPlan(projectId);
  const estructura = leerEstructura(plan);
  if (JSON.stringify(guardadas[projectId]) !== JSON.stringify(estructura)) {
    guardarEstructura(projectId, estructura.entregables);
  }
  if (seguimientos[projectId] && JSON.stringify(seguimientos[projectId]) !== JSON.stringify(plan)) guardarPlan(plan);
  sincronizarTableroTym(plan, estructura.entregables);
}

function origen(tarjeta: KanbanTask) {
  if (!tarjeta.tym || !tarjeta.projectId) throw new Error('La tarjeta no tiene un vínculo T&M válido.');
  const cfg = leerConfiguraciones();
  if (!cfg[tarjeta.projectId]) {
    throw new Error('La estructura T&M de esta tarjeta no está en este navegador. Abre el proyecto en el navegador donde fue creada.');
  }
  const plan = leerPlan(tarjeta.projectId);
  const estructura = leerEstructura(plan);
  const nodo = nodos(plan, estructura.entregables).find(n =>
    n.id === tarjeta.tym!.nodoId && n.tipo === tarjeta.tym!.tipo && idTarjeta(plan.projectId, n) === tarjeta.id);
  if (!nodo) throw new Error('El elemento T&M vinculado ya no existe en la estructura local.');
  if (!nodo.visible) throw new ErrorOperacionTym('El elemento T&M fue eliminado y es de solo lectura.');
  return { plan, estructura, nodo };
}

export function disponibilidadTym(tarjeta: KanbanTask): string {
  try { origen(tarjeta); return ''; }
  catch (error) { return error instanceof Error ? error.message : 'No se pudo leer el origen T&M.'; }
}

export function etapaDeTarjetaTym(tarjeta: KanbanTask) {
  const { estructura } = origen(tarjeta);
  return estructura.entregables.flatMap(e => e.activities).flatMap(a => a.etapas ?? [])
    .find(et => tarjeta.tym?.tipo === 'etapa' && et.id === tarjeta.tym.nodoId);
}

export function puedeMoverTym(usuario: UsuarioTym | null, tarjeta: KanbanTask): boolean {
  if (tarjeta.tym?.visible === false) return false;
  if (tarjeta.tym?.tipo !== 'etapa') return false;
  if (tarjeta.tym?.tipo === 'etapa' && tarjeta.status === 'done') return false;
  if (!usuario || !tarjeta.projectId || !accesoTym(usuario, tarjeta.projectId)
    || !cumplePermisoApiTym(usuario, tarjeta.projectId, 'tasks.update_status')) return false;
  const propietario = tarjeta.assigneeIds[0];
  return !!propietario && puedeOperarTym(
    usuario, tarjeta.projectId, propietario, 'tym.status.update_own', 'tym.status.update_any',
  );
}

/** Solo el estado y la documentacion se editan desde una tarjeta vinculada. */
export function guardarDesdeTableroTym(usuario: UsuarioTym, tarjeta: KanbanTask,
  incidencia?: { alerta: string; tipoIncidencia: 'alerta' | 'bloqueante' }, justificacionCierreHtml?: string) {
  const { plan, estructura, nodo } = origen(tarjeta);
  if (!accesoTym(usuario, plan.projectId)) throw new ErrorOperacionTym('No tienes acceso a este proyecto T&M.');
  const anterior = leerTarjetas().find(t => t.id === tarjeta.id);
  if (!anterior) throw new ErrorOperacionTym('La tarjeta ya no existe. Actualiza el tablero.');
  const actual = { ...anterior, assigneeIds: nodo.responsableId ? [nodo.responsableId] : [] };
  if (!esEstado(tarjeta.status)) throw new ErrorOperacionTym('Selecciona un estado válido.');
  const cambiaEstado = tarjeta.status !== nodo.estado;
  const cambiaDocumentacion = JSON.stringify(tarjeta.comments) !== JSON.stringify(anterior.comments)
    || JSON.stringify(tarjeta.links) !== JSON.stringify(anterior.links);
  const cambiaCierre = justificacionCierreHtml !== undefined
    && sanearNombre(justificacionCierreHtml) !== etapaDeTarjetaTym(tarjeta)?.justificacionCierreHtml;
  if (nodo.tipo === 'etapa' && nodo.estado === 'done' && (cambiaEstado || cambiaDocumentacion || incidencia || cambiaCierre)) {
    throw new ErrorOperacionTym('Una etapa finalizada es de solo lectura y no se puede modificar.');
  }
  if (nodo.tipo !== 'etapa' && cambiaEstado) {
    throw new ErrorOperacionTym('El estado operativo de actividades y entregables se calcula desde sus elementos asociados.');
  }
  if ((cambiaEstado || incidencia) && !puedeMoverTym(usuario, actual)) throw new ErrorOperacionTym('No tienes permiso para cambiar este estado T&M.');
  if (cambiaEstado && tarjeta.status === 'done' && !puedeOperarTym(
    usuario, plan.projectId, nodo.responsableId, 'tym.complete_own', 'tym.complete_any',
  )) throw new ErrorOperacionTym('No tienes permiso para finalizar esta etapa T&M.');
  if ((incidencia || (cambiaEstado && tarjeta.status === 'review')) && !puedeOperarTym(
    usuario, plan.projectId, nodo.responsableId, 'tym.incidents.manage_own', 'tym.incidents.manage_any',
  )) throw new ErrorOperacionTym('No tienes permiso para gestionar alertas o bloqueantes.');
  if (JSON.stringify(tarjeta.comments) !== JSON.stringify(anterior.comments)
    && (!puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.documentation.own', 'tym.documentation.any')
      || !cumplePermisoApiTym(usuario, plan.projectId, 'tasks.comment'))) throw new ErrorOperacionTym('No tienes permiso para comentar.');
  if (JSON.stringify(tarjeta.links) !== JSON.stringify(anterior.links)
    && (!puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.documentation.own', 'tym.documentation.any')
      || !cumplePermisoApiTym(usuario, plan.projectId, 'tasks.link'))) throw new ErrorOperacionTym('No tienes permiso para adjuntar enlaces.');
  if (nodo.tipo === 'etapa' && tarjeta.status === 'review' && (cambiaEstado || incidencia)) {
    if (!incidencia || !incidenciaCompleta(incidencia)) throw new ErrorOperacionTym('En Revisión debes seleccionar Alerta o Bloqueante y escribir una justificación.');
  }
  let planGuardado = plan;
  let estructuraGuardada = estructura.entregables;
  if (nodo.tipo === 'etapa' && (cambiaEstado || incidencia)) {
    const propuesta = estructura.entregables.map(e => ({
      ...e, activities: e.activities.map(a => ({
        ...a, etapas: a.etapas?.map(et => et.id === nodo.id
          ? { ...et, estado: tarjeta.status, ...(tarjeta.status === 'review' && incidencia ? incidencia : {}),
            ...(tarjeta.status === 'done' ? { justificacionCierreHtml,
              ...(!et.fin && et.inicio && fechaValida(et.inicio) && et.inicio <= fechaLocal() ? { fin: fechaLocal() } : {}) } : {}) } : et),
      })),
    }));
    const normalizados = normalizarEstadosPadres(propuesta, plan);
    estructuraGuardada = guardarEstructura(plan.projectId, normalizados.entregables, normalizados.plan);
    planGuardado = normalizados.plan;
    if (JSON.stringify(planGuardado) !== JSON.stringify(plan)) guardarPlan(planGuardado);
  }
  const vigentes = leerTarjetas();
  guardarTarjetas(vigentes.map(t => t.id === tarjeta.id ? {
    ...t, status: tarjeta.status, comments: tarjeta.comments, links: tarjeta.links,
  } : t));
  sincronizarTableroTym(planGuardado, estructuraGuardada);
  avisarCambioTym();
}

/** Registra una justificación de "sin cambio" en una etapa. Reinicia el conteo
 *  de días (desdeSinCambio mira la justificación más reciente) y queda visible en
 *  Ver detalle. No cambia el estado ni la tarjeta: solo documenta y reinicia. */
export function agregarSeguimientoSinCambioTym(usuario: UsuarioTym, tarjeta: KanbanTask, texto: string) {
  const limpio = texto.trim();
  if (!limpio) throw new ErrorOperacionTym('Escribe la justificación.');
  const { plan, estructura, nodo } = origen(tarjeta);
  if (!accesoTym(usuario, plan.projectId)) throw new ErrorOperacionTym('No tienes acceso a este proyecto T&M.');
  if (nodo.tipo !== 'etapa') throw new ErrorOperacionTym('Solo las etapas registran justificaciones de seguimiento.');
  if (nodo.estado === 'done') throw new ErrorOperacionTym('Una etapa finalizada es de solo lectura y no se puede modificar.');
  if (!puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.documentation.own', 'tym.documentation.any')) {
    throw new ErrorOperacionTym('No tienes permiso para registrar seguimiento en esta etapa T&M.');
  }
  const entrada: SeguimientoSinCambioTym = { fecha: new Date().toISOString(), texto: limpio, porId: usuario.id, porNombre: usuario.name };
  const propuesta = estructura.entregables.map(e => ({
    ...e, activities: e.activities.map(a => ({
      ...a, etapas: a.etapas?.map(et => et.id === nodo.id ? { ...et, seguimientos: [...(et.seguimientos ?? []), entrada] } : et),
    })),
  }));
  const normalizados = normalizarEstadosPadres(propuesta, plan);
  const estructuraGuardada = guardarEstructura(plan.projectId, normalizados.entregables, normalizados.plan);
  if (JSON.stringify(normalizados.plan) !== JSON.stringify(plan)) guardarPlan(normalizados.plan);
  sincronizarTableroTym(normalizados.plan, estructuraGuardada);
  avisarCambioTym();
}
