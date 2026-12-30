import type { AdminUser } from '../../lib/adminStore';
import type { ActividadTym, EntregableTym, PlanTym } from './tipos';
import { useEffect, useReducer } from 'react';
import { persist } from '../../lib/persist';
import { esVisible, estructuraVisible } from './visibilidad';
import {
  consultaAmpliadaPorPermisoTym,
  integrantesAsignablesTym,
  puedeAccederTym,
  puedeTym,
  proyectosAccesiblesTym,
} from './permisosTym';

export type UsuarioTym = Pick<AdminUser, 'id' | 'name' | 'role' | 'projectIds'>;

export function developersDelProyecto(projectId: string): AdminUser[] {
  return integrantesAsignablesTym(projectId);
}

export function accesoTym(user: UsuarioTym | null, projectId: string): boolean {
  return puedeAccederTym(user, projectId);
}

export function proyectosDashboardTym(user: UsuarioTym | null) {
  return proyectosAccesiblesTym(user).filter(p => puedeTym(user, p.id, 'tym.dashboard.view'));
}

export function consultaAmpliadaTym(user: UsuarioTym | null, projectId: string): boolean {
  return consultaAmpliadaPorPermisoTym(user, projectId);
}

export function puedeVerContextoBloqueadoTym(user: UsuarioTym | null, projectId: string): boolean {
  return puedeTym(user, projectId, 'tym.history.full_blocked_context');
}

export function useCambiosTym() {
  const [, actualizar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener('storage', actualizar);
    window.addEventListener('timia-permissions-change', actualizar);
    const unsubscribe = persist.onChange(actualizar);
    return () => {
      window.removeEventListener('storage', actualizar);
      window.removeEventListener('timia-permissions-change', actualizar);
      unsubscribe();
    };
  }, []);
}

export function responsableActividad(actividad: ActividadTym, plan: PlanTym, equipo: AdminUser[]): string | undefined {
  if (actividad.responsableId) return actividad.responsableId;
  const nombre = plan.tareas.find(t => t.id === actividad.id)?.responsable;
  const candidatos = nombre ? equipo.filter(u => u.name === nombre) : [];
  return candidatos.length === 1 ? candidatos[0].id : undefined;
}

export function estructuraConResponsables(entregables: EntregableTym[], plan: PlanTym, equipo: AdminUser[]): EntregableTym[] {
  return entregables.map(e => ({
    ...e, activities: e.activities.map(a => {
      if (!esVisible(e) || !esVisible(a)) return a;
      const id = responsableActividad(a, plan, equipo);
      return id ? { ...a, responsableId: id } : a;
    }),
  }));
}

/** Reasigna una etapa/actividad hija a `nuevo` solo si pertenecía al responsable
 *  `anterior` (el que tenía el padre antes de reasignarse). Así la reasignación
 *  del padre arrastra lo que era suyo y respeta lo asignado a terceros. */
function heredaResponsable(id: string | undefined, anterior: string | undefined, nuevo: string): string | undefined {
  return anterior !== undefined && id === anterior ? nuevo : id;
}

/** Reasigna un entregable a `nuevo` y arrastra las actividades y etapas que eran
 *  del responsable anterior del entregable. Sin esto, los hijos conservan al
 *  responsable viejo y el entregable seguía apareciendo en sus Tareas Activas
 *  (Bug 2: aparecía en el usuario anterior y en el nuevo a la vez). */
export function reasignarEntregable(entregable: EntregableTym, nuevo: string): EntregableTym {
  const anterior = entregable.responsableId;
  return {
    ...entregable, responsableId: nuevo,
    activities: entregable.activities.map(a => ({
      ...a, responsableId: heredaResponsable(a.responsableId, anterior, nuevo),
      etapas: (a.etapas ?? []).map(et => ({ ...et, responsableId: heredaResponsable(et.responsableId, anterior, nuevo) })),
    })),
  };
}

/** Reasigna una actividad a `nuevo` y arrastra las etapas que eran del
 *  responsable anterior de la actividad (mismo criterio que el entregable). */
export function reasignarActividad(actividad: ActividadTym, nuevo: string): ActividadTym {
  const anterior = actividad.responsableId;
  return {
    ...actividad, responsableId: nuevo,
    etapas: (actividad.etapas ?? []).map(et => ({ ...et, responsableId: heredaResponsable(et.responsableId, anterior, nuevo) })),
  };
}

export function filtrarEntregables(entregables: EntregableTym[], personaId: string | null): EntregableTym[] {
  entregables = estructuraVisible(entregables);
  if (!personaId) return entregables;
  return entregables.map(e => ({
    ...e, activities: e.activities.map(a => ({
      ...a, etapas: (a.etapas ?? []).filter(et => et.responsableId === personaId),
    })).filter(a => a.responsableId === personaId || a.etapas.length > 0),
  })).filter(e => e.responsableId === personaId || e.activities.length > 0);
}
