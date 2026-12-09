import type { AdminUser } from '../../lib/adminStore';
import { fechaValida, incidenciaCompleta } from './etapas';
import { puedeVerContextoBloqueadoTym, type UsuarioTym } from './responsables';
import type { EntregableTym, EtapaTym } from './tipos';
import { estructuraVisible } from './visibilidad';

export function errorRangoReporte(desde: string, hasta: string): string {
  return !fechaValida(desde) || !fechaValida(hasta) || desde > hasta
    ? 'Selecciona fechas válidas; la fecha fin no puede ser anterior al inicio.' : '';
}

/** Una etapa entra al reporte si su fecha fin cae en el rango.
 *
 *  Esto ya cumple lo que pidió Omar por correo el 2 de diciembre para el Reporte
 *  Histórico: una etapa finalizada tiene fecha fin (se la escribe `datosCierre`),
 *  así que solo sale cuando esa fecha cae dentro del filtro. Las abiertas no
 *  tienen fecha fin y salen siempre, que es el trabajo en curso.
 *
 *  La excepción deliberada es la etapa cerrada sin fecha fin: dato viejo, anterior
 *  a que el cierre la escribiera siempre. Esa sigue saliendo en cualquier rango a
 *  propósito (la cubre el caso `legado` de verif-tym-cierre). Exigirle fecha la
 *  dejaría invisible en todos los rangos, sin forma de encontrarla nunca. */
export const cumpleFechaFin = (et: EtapaTym, desde: string, hasta: string) =>
  !et.fin || (fechaValida(et.fin) && et.fin >= desde && et.fin <= hasta);

function filtrarEtapas(entregables: EntregableTym[], incluir: (et: EtapaTym) => boolean): EntregableTym[] {
  return estructuraVisible(entregables).map(e => ({
    ...e, activities: e.activities.map(a => ({ ...a, etapas: (a.etapas ?? []).filter(incluir) }))
      .filter(a => a.etapas.length > 0),
  })).filter(e => e.activities.length > 0);
}

/** Si una etapa de Backlog entra igual al correo de alertas y bloqueantes.
 *
 *  El correo excluye Backlog porque una etapa que nadie ha empezado no es
 *  novedad que reportar. Pero una alerta o un bloqueante registrados sobre una
 *  etapa que todavía no arranca son exactamente lo que ese correo existe para
 *  contar —muchas veces el bloqueante es la razón de que siga en Backlog—, y
 *  el filtro los tiraba junto con todo lo demás: un frente entero con sus
 *  etapas sin empezar producía un correo vacío, como si no pasara nada.
 *
 *  Se exige `incidenciaCompleta`: tipo (alerta o bloqueante) y texto escrito.
 *  Marcar el tipo y no explicar nada no mete la etapa al correo. */
const entraDesdeBacklog = (et: EtapaTym) => incidenciaCompleta(et);

export function seleccionarEtapasReporte(entregables: EntregableTym[], equipo: AdminUser[], personaId: string | null,
  desde: string, hasta: string, excluirBacklog = false) {
  const error = errorRangoReporte(desde, hasta);
  if (error) throw new Error(error);
  const vigentes = equipo.filter(u => u.active && (!personaId || u.id === personaId));
  const ids = new Set(vigentes.map(u => u.id));
  const enBacklog = (et: EtapaTym) => (et.estado ?? 'backlog') === 'backlog';
  const seleccion = filtrarEtapas(entregables, et => !!et.responsableId && ids.has(et.responsableId)
    && (!excluirBacklog || !enBacklog(et) || entraDesdeBacklog(et)) && cumpleFechaFin(et, desde, hasta));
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
