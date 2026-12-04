import type { AdminUser } from '../../lib/adminStore';
import { EvidenciaCierre } from './CierreEtapaTym';
import { incidenciaCompleta } from './etapas';
import { colorIncidencias, FechasEtapa, NombreEtapa, ResumenIncidencias, TextoTym } from './PresentacionTym';
import { cumpleFechaFin, errorRangoReporte, seleccionarHistoricoTym } from './reporteTym';
import type { UsuarioTym } from './responsables';
import SeguimientoTym from './SeguimientoTym';
import { estadoDe, type EntregableTym, type EtapaTym, type PlanTym } from './tipos';
import { CLASES_VACIO } from '../../lib/ui';
import { esVisible } from './visibilidad';

export default function HistoricoTym({ entregables, equipo, personaId, desde, hasta, usuario, projectId, umbralDias, plan, onVerDetalle }: {
  entregables: EntregableTym[]; equipo: AdminUser[]; personaId: string | null; desde: string; hasta: string;
  usuario: UsuarioTym; projectId: string; umbralDias: number; plan: PlanTym;
  onVerDetalle?: (tipo: 'entregable' | 'actividad' | 'etapa', id: string) => void;
}) {
  const error = errorRangoReporte(desde, hasta);
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  const seleccion = seleccionarHistoricoTym(entregables, equipo, personaId, desde, hasta, usuario, projectId);
  const etapa = (et: EtapaTym, contexto = false) => <li key={et.id} className="min-w-0 py-4">
    {contexto && <p className="mb-2 mt-0 text-xs font-semibold text-slate-600">
      Contexto · {!cumpleFechaFin(et, desde, hasta) ? 'fuera del rango de fechas' : 'otro responsable'}
    </p>}
    <div className="flex min-w-0 flex-wrap items-start gap-2">
      <div className="min-w-0 flex-[1_1_240px]"><NombreEtapa etapa={et}/></div>
      <span className="rounded-full border px-2 py-1 text-xs" style={{
        color: estadoDe(et.estado ?? 'backlog').texto, background: estadoDe(et.estado ?? 'backlog').fondo,
      }}>{estadoDe(et.estado ?? 'backlog').label}</span>
      {onVerDetalle && <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
        aria-label={`Ver detalle de la etapa ${et.label}`} onClick={() => onVerDetalle('etapa', et.id)}>Ver detalle</button>}
    </div>
    <p className="my-2 text-xs text-slate-600">Responsable: {equipo.find(u => u.id === et.responsableId)?.name ?? 'Sin asignación vigente'} · Peso: {et.peso}%</p>
    <FechasEtapa etapa={et}/>
    {et.estado === 'review' && <p className={`mb-0 mt-2 rounded-lg border p-3 text-sm ${et.tipoIncidencia === 'bloqueante'
      ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
      {incidenciaCompleta(et) ? <><strong>{et.tipoIncidencia === 'bloqueante' ? 'Bloqueante' : 'Alerta'}: </strong><TextoTym>{et.alerta!}</TextoTym></>
        : 'Revisión pendiente de completar.'}
    </p>}
    <EvidenciaCierre etapa={et}/>
  </li>;
  return <section aria-label="Reporte Histórico" className="min-w-0">
    <h2 className="text-sm font-bold text-slate-900">Reporte Histórico</h2>
    <p className="text-xs leading-relaxed text-slate-600">Este reporte refleja la estructura actual, no versiones históricas guardadas.
      {' '}Una etapa finalizada aparece solo si su fecha de finalización está entre {desde} y {hasta}, inclusive. Las etapas abiertas, que todavía no tienen fecha fin, aparecen siempre. El contexto adicional no cuenta como coincidencia del rango.</p>
    <SeguimientoTym entregables={seleccion.entregables} equipo={equipo} umbralDias={umbralDias}/>
    {!seleccion.grupos.length && <p role="status" className={CLASES_VACIO}>No hay etapas que cumplan los criterios del reporte. Amplía el rango de fechas o revisa Tareas Activas.</p>}
    {seleccion.grupos.map(g => <section key={g.persona.id} aria-label={`Histórico de ${g.persona.name}`} className="mb-6 min-w-0">
      {seleccion.panorama && <h3 className="flex flex-wrap items-center gap-2 border-b border-slate-300 py-3 text-base font-bold text-slate-900">
        {g.persona.name}<span className="text-xs font-normal text-slate-600">
          {g.entregables.reduce((n, e) => n + e.activities.reduce((s, a) => s + (a.etapas?.length ?? 0), 0), 0)} etapas elegibles
        </span>
      </h3>}
      {g.entregables.map((e, ei) => <section key={e.id} aria-label={`Entregable ${ei + 1}`} className="mb-4 min-w-0 rounded-xl border border-slate-200 border-l-4 bg-white p-4 sm:p-5"
        style={{ borderLeftColor: colorIncidencias(e.activities.flatMap(a => a.etapas)) }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-base font-bold text-slate-900 [overflow-wrap:anywhere]">{e.label}</h3>
          {onVerDetalle && <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            aria-label={`Ver detalle del entregable histórico ${ei + 1}`} onClick={() => onVerDetalle('entregable', e.id)}>Ver detalle</button>}
        </div>
        <p className="my-2 text-xs text-slate-600">{estadoDe(e.estado ?? 'backlog').label} · Responsable: {equipo.find(u => u.id === e.responsableId)?.name ?? 'Sin asignar'}</p>
        {e.descripcion && <p className="mt-1 text-sm text-slate-600"><TextoTym>{e.descripcion}</TextoTym></p>}
        <ResumenIncidencias etapas={e.activities.flatMap(a => a.etapas)}/>
        {e.notas && <p className="text-xs text-slate-600"><strong>Notas del entregable: </strong><TextoTym>{e.notas}</TextoTym></p>}
        {e.activities.map((a, ai) => {
          const tarea = plan.tareas.find(t => t.id === a.id);
          const completa = entregables.find(original => original.id === e.id)?.activities.find(original => original.id === a.id);
          const total = (completa?.etapas ?? []).filter(esVisible).reduce((s, et) => s + et.peso, 0);
          return <section key={a.id} aria-label={`Actividad ${ei + 1}.${ai + 1}`}
          className="mt-4 min-w-0 border-l-2 border-amber-300 pl-3 sm:ml-3 sm:pl-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-800 [overflow-wrap:anywhere]"><TextoTym>{a.label}</TextoTym></h4>
            {onVerDetalle && <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              aria-label={`Ver detalle de la actividad histórica ${ei + 1}.${ai + 1}`} onClick={() => onVerDetalle('actividad', a.id!)}>Ver detalle</button>}
          </div>
          <p className="text-xs text-slate-600">
            Responsable: {equipo.find(u => u.id === a.responsableId)?.name ?? 'Sin asignar'}
            {' · '}{estadoDe(tarea?.estado ?? 'backlog').label}
            {' · '}{tarea ? `${tarea.pct}%` : 'Sin seguimiento'}
          </p>
          <p className={`text-xs ${total === 100 ? 'text-green-800' : 'text-red-700'}`}>
            {total === 100 ? 'Suma correcta: 100%' : `Las etapas suman ${total}%; deben sumar 100%`} · total de toda la actividad
          </p>
          <ul className="m-0 list-none divide-y divide-slate-200 p-0">{a.etapas.map(et => etapa(et))}</ul>
          {a.contexto.length > 0 && <section aria-label="Contexto completo de actividad bloqueada" className="mt-3 min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <h5 className="m-0 text-sm font-semibold text-slate-700">Contexto completo de actividad bloqueada</h5>
            <p className="text-xs text-slate-600">Consulta exclusiva del líder técnico. Estas etapas adicionales no cumplen los filtros de persona o fecha y no se incluyen en el correo por este contexto.</p>
            <ul className="m-0 list-none divide-y divide-slate-200 p-0">{a.contexto.map(et => etapa(et, true))}</ul>
          </section>}
        </section>; })}
      </section>)}
    </section>)}
  </section>;
}
