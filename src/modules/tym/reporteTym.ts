import type { AdminUser } from '../../lib/adminStore';
import { fechaValida, incidenciaCompleta } from './etapas';
import { puedeVerContextoBloqueadoTym, type UsuarioTym } from './responsables';
import type { EntregableTym, EtapaTym } from './tipos';
import { estructuraVisible } from './visibilidad';

export function errorRangoReporte(desde: string, hasta: string): string {
  return !fechaValida(desde) || !fechaValida(hasta) || desde > hasta
    ? 'Selecciona fechas válidas; la fecha fin no puede ser anterior al inicio.' : '';
}

export const cumpleFechaFin = (et: EtapaTym, desde: string, hasta: string) =>
  !et.fin || (fechaValida(et.fin) && et.fin >= desde && et.fin <= hasta);

function filtrarEtapas(entregables: EntregableTym[], incluir: (et: EtapaTym) => boolean): EntregableTym[] {
  return estructuraVisible(entregables).map(e => ({
    ...e, activities: e.activities.map(a => ({ ...a, etapas: (a.etapas ?? []).filter(incluir) }))
      .filter(a => a.etapas.length > 0),
  })).filter(e => e.activities.length > 0);
}

export function seleccionarEtapasReporte(entregables: EntregableTym[], equipo: AdminUser[], personaId: string | null,
  desde: string, hasta: string, excluirBacklog = false) {
  const error = errorRangoReporte(desde, hasta);
  if (error) throw new Error(error);
  const vigentes = equipo.filter(u => u.active && (!personaId || u.id === personaId));
  const ids = new Set(vigentes.map(u => u.id));
  const seleccion = filtrarEtapas(entregables, et => !!et.responsableId && ids.has(et.responsableId)
    && (!excluirBacklog || (et.estado ?? 'backlog') !== 'backlog') && cumpleFechaFin(et, desde, hasta));
  const grupos = vigentes.map(persona => ({
    persona, entregables: filtrarEtapas(seleccion, et => et.responsableId === persona.id),
  })).filter(g => g.entregables.length > 0);
  return { entregables: seleccion, grupos, panorama: personaId === null };
}

export function seleccionarHistoricoTym(entregables: EntregableTym[], equipo: AdminUser[], personaId: string | null,
  desde: string, hasta: string, usuario: UsuarioTym, projectId: string) {
  entregables = estructuraVisible(entregables);
  const seleccion = seleccionarEtapasReporte(entregables, equipo, personaId, desde, hasta);
  const contextoAmpliado = puedeVerContextoBloqueadoTym(usuario, projectId);
  return {
    ...seleccion,
    grupos: seleccion.grupos.map(g => ({
      ...g, entregables: g.entregables.map(e => ({
        ...e, activities: e.activities.map(a => {
          const coincidencias = new Set(a.etapas?.map(et => et.id));
          const bloqueada = contextoAmpliado && a.etapas?.some(et =>
            et.estado === 'review' && et.tipoIncidencia === 'bloqueante' && incidenciaCompleta(et));
          const completa = bloqueada
            ? entregables.find(original => original.id === e.id)?.activities.find(original => original.id === a.id) : undefined;
          return {
            ...a, etapas: a.etapas ?? [], contexto: (completa?.etapas ?? []).filter(et => !coincidencias.has(et.id)),
          };
        }),
      })),
    })),
  };
}
