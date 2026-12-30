import type { ActividadTym, EntregableTym, EstadoTarea, PlanTym } from './tipos';
import { ErrorOperacionTym } from './etapas';

export const esVisible = (nodo: { visible?: boolean }) => nodo.visible !== false;

export function estructuraVisible(entregables: EntregableTym[]): EntregableTym[] {
  return entregables.filter(esVisible).map(e => ({
    ...e, activities: e.activities.filter(esVisible).map(a => ({
      ...a, etapas: a.etapas?.filter(esVisible),
    })),
  }));
}

export function impedimentoActividad(actividad: ActividadTym): string {
  const pendientes = (actividad.etapas ?? []).filter(et => esVisible(et) && et.estado !== 'done').length;
  return pendientes ? `${pendientes} etapa(s) pendiente(s). Finaliza o elimina todas las etapas antes de cerrar o eliminar la actividad.` : '';
}

export function impedimentoEntregable(entregable: EntregableTym, plan: PlanTym): string {
  const pendientes = entregable.activities.filter(a =>
    esVisible(a) && plan.tareas.find(t => t.id === a.id)?.estado !== 'done').length;
  return pendientes ? `${pendientes} actividad(es) pendiente(s). Finaliza o elimina todas las actividades antes de cerrar o eliminar el entregable.` : '';
}

export function estadoDerivado(actual: EstadoTarea, hijos: EstadoTarea[], reabrir = true): EstadoTarea {
  const operativos = hijos.filter(estado => estado !== 'done');
  // Sin hijos activos (todos finalizados o sin hijos) se conserva el estado
  // manual —incluido 'done'—: nunca se auto-cierra (Reglas 3 y 4).
  if (!operativos.length) return actual;
  // Un padre finalizado manualmente:
  //  - a nivel entregable (reabrir=true) REABRE si tiene trabajo En proceso
  //    (Bug 1): no puede figurar Finalizado con una actividad En proceso.
  //  - a nivel actividad (reabrir=false) conserva su cierre manual aunque le
  //    llegue una etapa activa: la finalización de actividad es manual.
  if (actual === 'done' && (!reabrir || !operativos.includes('in-progress'))) return actual;
  if (operativos.includes('in-progress')) return 'in-progress';
  if (operativos.every(estado => estado === 'review')) return 'review';
  if (operativos.every(estado => estado === 'backlog')) return 'backlog';
  // Mezcla de estados activos distintos (p. ej. Revisión + Backlog): En proceso.
  return 'in-progress';
}

export function normalizarEstadosPadres(entregables: EntregableTym[], plan: PlanTym) {
  const estadosActividad = new Map<string, EstadoTarea>();
  const tareas = plan.tareas.map(tarea => {
    const actividad = entregables.flatMap(e => e.activities).find(a => a.id === tarea.id);
    if (!actividad || !esVisible(actividad)) return tarea;
    const estado = estadoDerivado(tarea.estado, (actividad.etapas ?? [])
      .filter(esVisible).map(et => et.estado ?? 'backlog'), false);
    estadosActividad.set(tarea.id, estado);
    return estado === tarea.estado ? tarea : { ...tarea, estado };
  });
  const estructura = entregables.map(entregable => {
    if (!esVisible(entregable)) return entregable;
    const estados = entregable.activities.filter(esVisible).map(actividad =>
      estadosActividad.get(actividad.id!) ?? plan.tareas.find(t => t.id === actividad.id)?.estado ?? 'backlog');
    const estado = estadoDerivado(entregable.estado ?? 'backlog', estados);
    return estado === (entregable.estado ?? 'backlog') ? entregable : { ...entregable, estado };
  });
  return { entregables: estructura, plan: { ...plan, tareas } };
}

export function mismosDatos(a: object, b: object): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .every(c => JSON.stringify(Reflect.get(a, c)) === JSON.stringify(Reflect.get(b, c)));
}

export function validarJerarquia(anterior: EntregableTym[], siguientes: EntregableTym[], plan: PlanTym, planAnterior: PlanTym) {
  const conservar = (previo: { id?: string; visible?: boolean }, siguiente?: { visible?: boolean }) => {
    if (!siguiente) throw new ErrorOperacionTym('Los elementos T&M no se borran físicamente. Usa Eliminar para ocultarlos.');
    if (!esVisible(previo) && !mismosDatos(previo, siguiente)) {
      throw new ErrorOperacionTym('Un elemento eliminado es de solo lectura y no se puede restaurar ni modificar.');
    }
  };
  for (const e of anterior) {
    const nueva = siguientes.find(n => n.id === e.id);
    conservar(e, nueva);
    for (const a of e.activities) {
      const nuevaAct = nueva!.activities.find(n => n.id === a.id);
      conservar(a, nuevaAct);
      for (const et of a.etapas ?? []) conservar(et, nuevaAct!.etapas?.find(n => n.id === et.id));
    }
  }
  for (const e of siguientes) {
    const previa = anterior.find(n => n.id === e.id);
    if ((e.estado === 'done' && previa?.estado !== 'done') || (!esVisible(e) && (!previa || esVisible(previa)))) {
      const error = impedimentoEntregable(e, plan);
      if (error) throw new ErrorOperacionTym(error);
    }
    for (const a of e.activities) {
      const previaAct = previa?.activities.find(n => n.id === a.id);
      const estado = plan.tareas.find(t => t.id === a.id)?.estado;
      const previoEstado = planAnterior.tareas.find(t => t.id === a.id)?.estado;
      if ((estado === 'done' && previoEstado !== 'done') || (!esVisible(a) && (!previaAct || esVisible(previaAct)))) {
        const error = impedimentoActividad(a);
        if (error) throw new ErrorOperacionTym(error);
      }
    }
  }
}
