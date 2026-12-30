import type { AdminUser } from '../../lib/adminStore';
import { tiempoEnEstado } from './etapas';
import { DialogoTym, NombreEtapa, TextoTym } from './PresentacionTym';
import type { EtapaTym } from './tipos';

export type FilaSeguimiento = { etapa: EtapaTym; entregable: string; actividad: string };
type Modo = 'inicio' | 'incidencia' | 'dias';

/** Desglose de un indicador de seguimiento, agrupado por responsable: dentro de
 *  cada uno, el entregable → la actividad → la etapa, con el dato propio del
 *  indicador (desde cuándo inició, la alerta/bloqueante resaltada, o los días
 *  sin actualizar). */
export default function DesgloseSeguimientoTym({
  titulo, filas, modo, equipo, ahora, onCerrar,
}: {
  titulo: string; filas: FilaSeguimiento[]; modo: Modo; equipo: AdminUser[]; ahora: Date; onCerrar: () => void;
}) {
  const nombre = (id?: string) => equipo.find(u => u.id === id)?.name ?? 'Sin asignar';
  const grupos = new Map<string, { nombre: string; items: FilaSeguimiento[] }>();
  for (const f of filas) {
    const clave = f.etapa.responsableId ?? '__sin';
    if (!grupos.has(clave)) grupos.set(clave, { nombre: nombre(f.etapa.responsableId), items: [] });
    grupos.get(clave)!.items.push(f);
  }
  const ordenados = [...grupos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));

  return <DialogoTym titulo={titulo} onCerrar={onCerrar}>
    {filas.length === 0
      ? <p role="status" className="m-0 text-sm text-slate-600">Sin elementos en este indicador.</p>
      : <div className="grid min-w-0 gap-4">
        {ordenados.map(g => <section key={g.nombre} aria-label={`Responsable: ${g.nombre}`} className="min-w-0">
          <h3 className="m-0 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800">{g.nombre} · {g.items.length}</h3>
          <ul className="m-0 list-none divide-y divide-slate-100 p-0">
            {g.items.map(({ etapa, entregable, actividad }) => {
              const dias = Math.floor((tiempoEnEstado(etapa, ahora) ?? 0) / 86400000);
              return <li key={etapa.id} className="grid min-w-0 gap-1 px-3 py-3">
                <p className="m-0 text-xs text-slate-600 [overflow-wrap:anywhere]">{entregable} → {actividad}</p>
                <NombreEtapa etapa={etapa}/>
                {modo === 'inicio' && <p className="m-0 text-xs text-slate-600">Desde {etapa.inicio ?? etapa.creada?.slice(0, 10) ?? 'sin fecha'}</p>}
                {modo === 'incidencia' && etapa.alerta?.trim() && <p className={`m-0 text-sm font-bold [overflow-wrap:anywhere] ${
                  etapa.tipoIncidencia === 'bloqueante' ? 'text-red-700' : 'text-amber-600'}`}>
                  <strong>{etapa.tipoIncidencia === 'bloqueante' ? 'Bloqueante: ' : 'Alerta: '}</strong><TextoTym>{etapa.alerta}</TextoTym>
                </p>}
                {modo === 'dias' && <p className="m-0 text-xs font-semibold text-orange-800">{dias} {dias === 1 ? 'día' : 'días'} sin actualizar</p>}
              </li>;
            })}
          </ul>
        </section>)}
      </div>}
    <div className="mt-3 flex justify-end border-t border-slate-200 pt-3">
      <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700" onClick={onCerrar}>Cerrar</button>
    </div>
  </DialogoTym>;
}
