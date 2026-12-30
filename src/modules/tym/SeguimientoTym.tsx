import { useState } from 'react';
import { AlertTriangle, CheckSquare, Clock, ShieldAlert } from 'lucide-react';
import type { AdminUser } from '../../lib/adminStore';
import { etapasConContexto, resumenSeguimiento } from './etapas';
import { AntiguedadEstado, NombreEtapa, TextoTym, useAhoraTym } from './PresentacionTym';
import { estadoDe, type EntregableTym } from './tipos';
import DesgloseSeguimientoTym, { type FilaSeguimiento } from './DesgloseSeguimientoTym';
import { ICONO } from '../../lib/ui';

export default function SeguimientoTym({ entregables, equipo, umbralDias = 7, onJustificar }: { entregables: EntregableTym[]; equipo: AdminUser[]; umbralDias?: number; onJustificar?: (etapaId: string) => void }) {
  const ahora = useAhoraTym();
  const resumen = resumenSeguimiento(entregables, ahora, umbralDias);
  const [desglose, setDesglose] = useState<string | null>(null);
  // Etapas activas (no finalizadas) con su contexto, para el desglose de
  // "Entregables activos" agrupado por responsable.
  const activas: FilaSeguimiento[] = etapasConContexto(entregables).filter(({ etapa }) => etapa.estado !== 'done');
  const desgloses: Record<string, { titulo: string; filas: FilaSeguimiento[]; modo: 'inicio' | 'incidencia' | 'dias' }> = {
    'Entregables activos': { titulo: 'Entregables activos', filas: activas, modo: 'inicio' },
    'Etapas bloqueadas': { titulo: 'Etapas bloqueadas', filas: resumen.bloqueantes, modo: 'incidencia' },
    'Alertas': { titulo: 'Alertas', filas: resumen.alertas, modo: 'incidencia' },
    [`Etapas sin cambio >${umbralDias} días`]: { titulo: `Etapas sin cambio >${umbralDias} días`, filas: resumen.estancadas, modo: 'dias' },
  };
  const indicadores = [
    { nombre: 'Entregables activos', cantidad: resumen.activos, icono: CheckSquare, color: 'bg-teal-50 text-teal-900' },
    { nombre: 'Etapas bloqueadas', cantidad: resumen.bloqueantes.length, icono: ShieldAlert, color: 'bg-red-50 text-red-700' },
    { nombre: 'Alertas', cantidad: resumen.alertas.length, icono: AlertTriangle, color: 'bg-amber-50 text-amber-800' },
    { nombre: `Etapas sin cambio >${umbralDias} días`, cantidad: resumen.estancadas.length, icono: Clock, color: 'bg-orange-50 text-orange-900' },
  ];
  const grupos = [
    { nombre: 'Bloqueantes', filas: resumen.bloqueantes, color: 'border-red-200 bg-red-50 text-red-700', icono: ShieldAlert },
    { nombre: 'Alertas', filas: resumen.alertas, color: 'border-amber-200 bg-amber-50 text-amber-800', icono: AlertTriangle },
    { nombre: `Sin cambio >${umbralDias} días`, filas: resumen.estancadas, color: 'border-orange-200 bg-orange-50 text-orange-900', icono: Clock },
  ];
  return <section aria-label="Seguimiento operativo T&M" className="mb-5 min-w-0">
    <div className="grid min-w-0 grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-4">
      {indicadores.map(i => <button key={i.nombre} type="button" onClick={() => setDesglose(i.nombre)}
        aria-label={`Ver desglose: ${i.nombre}`}
        className={`flex min-w-0 items-center gap-3 rounded-xl border border-transparent p-4 text-left transition-shadow hover:shadow-md focus:outline-none focus:ring-2 focus:ring-slate-400 ${i.color}`}>
        <i.icono size={20} className="shrink-0" aria-hidden="true"/>
        <div className="min-w-0"><strong className="block text-2xl">{i.cantidad}</strong><span className="text-xs underline decoration-dotted underline-offset-2">{i.nombre}</span></div>
      </button>)}
    </div>
    <p className="my-2 text-xs leading-relaxed text-slate-600">Vista actual: respeta el filtro de persona e incluye sus contenedores de contexto. Activos = no finalizados. El tiempo sin cambio de estado no implica falta de avance.</p>
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="m-0 text-sm font-bold text-slate-900">Foco de seguimiento</h2>
      {grupos.every(g => !g.filas.length)
        ? <p role="status" className="mb-0 mt-2 text-sm text-slate-700">Sin alertamientos.</p>
        : <p className="mb-3 mt-1 text-xs text-slate-600">Prioriza bloqueantes, después alertas y etapas estancadas. Una etapa puede aparecer en más de un grupo.</p>}
      <div className="grid min-w-0 gap-3">
        {grupos.filter(g => g.filas.length > 0).map(g => <section key={g.nombre} aria-label={`Seguimiento: ${g.nombre}`} className="min-w-0">
          <h3 className={`m-0 flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold [overflow-wrap:anywhere] ${g.color}`}>
            <g.icono size={ICONO.accion} className="shrink-0" aria-hidden="true"/>{g.nombre} · {g.filas.length}
          </h3>
            <ul className="m-0 list-none divide-y divide-slate-100 p-0">
              {g.filas.map(({ etapa, entregable, actividad }) => <li key={etapa.id} className="grid min-w-0 gap-2 px-3 py-3">
                <p className="m-0 text-xs text-slate-600 [overflow-wrap:anywhere]">Entregable: {entregable} → Actividad: {actividad}</p>
                <NombreEtapa etapa={etapa}/>
                <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                  <span>Responsable: {equipo.find(u => u.id === etapa.responsableId)?.name ?? 'Sin asignar'}</span>
                  <span>Estado: {estadoDe(etapa.estado ?? 'backlog').label}</span>
                </div>
                {etapa.estado === 'review' && etapa.alerta?.trim() && <p className={`m-0 text-sm font-bold [overflow-wrap:anywhere] ${
                  etapa.tipoIncidencia === 'bloqueante' ? 'text-red-700' : etapa.tipoIncidencia === 'alerta' ? 'text-amber-600' : 'text-slate-700'}`}>
                  <strong>{etapa.tipoIncidencia === 'bloqueante' ? 'Bloqueante: ' : etapa.tipoIncidencia === 'alerta' ? 'Alerta: ' : 'Justificación: '}</strong><TextoTym>{etapa.alerta}</TextoTym>
                </p>}
                <AntiguedadEstado etapa={etapa} ahora={ahora} umbralDias={umbralDias} onJustificar={onJustificar && (() => onJustificar(etapa.id))}/>
              </li>)}
            </ul>
        </section>)}
      </div>
      {desglose && desgloses[desglose] && <DesgloseSeguimientoTym titulo={desgloses[desglose].titulo}
        filas={desgloses[desglose].filas} modo={desgloses[desglose].modo} equipo={equipo} ahora={ahora}
        onCerrar={() => setDesglose(null)}/>}
      {(resumen.pendientes > 0 || resumen.sinHistorial > 0) && <div className="mt-4 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-600">
        {resumen.pendientes > 0 && <p className="m-0">Revisiones pendientes de completar: {resumen.pendientes}. No se clasifican como Alerta o Bloqueante hasta completar sus datos.</p>}
        {resumen.sinHistorial > 0 && <p className="mb-0 mt-1">Sin historial de estado: {resumen.sinHistorial} {resumen.sinHistorial === 1 ? 'etapa no finalizada' : 'etapas no finalizadas'}. La medición comienza con su próximo cambio de estado.</p>}
      </div>}
    </div>
  </section>;
}
