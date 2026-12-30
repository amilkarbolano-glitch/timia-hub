import { useState } from 'react';
import { AlertTriangle, CheckSquare, Clock, ShieldAlert } from 'lucide-react';
import type { AdminUser } from '../../lib/adminStore';
import { etapasConContexto, resumenSeguimiento } from './etapas';
import { useAhoraTym } from './PresentacionTym';
import { esVisible } from './visibilidad';
import type { EntregableTym } from './tipos';
import DesgloseSeguimientoTym, { type FilaSeguimiento } from './DesgloseSeguimientoTym';

export default function SeguimientoTym({ entregables, equipo, umbralDias = 7 }: { entregables: EntregableTym[]; equipo: AdminUser[]; umbralDias?: number }) {
  const ahora = useAhoraTym();
  const resumen = resumenSeguimiento(entregables, ahora, umbralDias);
  const [desglose, setDesglose] = useState<string | null>(null);
  // "Entregables activos" cuenta solo los que están En Proceso (se excluyen
  // Backlog, Revisión y Finalizado). El desglose muestra sus etapas no
  // finalizadas, agrupadas por responsable.
  const enProceso = entregables.filter(e => esVisible(e) && e.estado === 'in-progress');
  const activas: FilaSeguimiento[] = etapasConContexto(enProceso).filter(({ etapa }) => etapa.estado !== 'done');
  const desgloses: Record<string, { titulo: string; filas: FilaSeguimiento[]; modo: 'inicio' | 'incidencia' | 'dias' }> = {
    'Entregables activos': { titulo: 'Entregables activos (en proceso)', filas: activas, modo: 'inicio' },
    'Etapas bloqueadas': { titulo: 'Etapas bloqueadas', filas: resumen.bloqueantes, modo: 'incidencia' },
    'Alertas': { titulo: 'Alertas', filas: resumen.alertas, modo: 'incidencia' },
    [`Etapas sin cambio >${umbralDias} días`]: { titulo: `Etapas sin cambio >${umbralDias} días`, filas: resumen.estancadas, modo: 'dias' },
  };
  const indicadores = [
    { nombre: 'Entregables activos', cantidad: enProceso.length, icono: CheckSquare, color: 'bg-teal-50 text-teal-900' },
    { nombre: 'Etapas bloqueadas', cantidad: resumen.bloqueantes.length, icono: ShieldAlert, color: 'bg-red-50 text-red-700' },
    { nombre: 'Alertas', cantidad: resumen.alertas.length, icono: AlertTriangle, color: 'bg-amber-50 text-amber-800' },
    { nombre: `Etapas sin cambio >${umbralDias} días`, cantidad: resumen.estancadas.length, icono: Clock, color: 'bg-orange-50 text-orange-900' },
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
    <p className="my-2 text-xs leading-relaxed text-slate-600">Toca una tarjeta para ver su desglose por responsable. Activos = entregables en proceso. El tiempo sin cambio de estado no implica falta de avance.</p>
    {(resumen.pendientes > 0 || resumen.sinHistorial > 0) && <div className="text-xs leading-relaxed text-slate-600">
      {resumen.pendientes > 0 && <p className="m-0">Revisiones pendientes de completar: {resumen.pendientes}. No se clasifican como Alerta o Bloqueante hasta completar sus datos.</p>}
      {resumen.sinHistorial > 0 && <p className="mb-0 mt-1">Sin historial de estado: {resumen.sinHistorial} {resumen.sinHistorial === 1 ? 'etapa no finalizada' : 'etapas no finalizadas'}. La medición comienza con su próximo cambio de estado.</p>}
    </div>}
    {desglose && desgloses[desglose] && <DesgloseSeguimientoTym titulo={desgloses[desglose].titulo}
      filas={desgloses[desglose].filas} modo={desgloses[desglose].modo} equipo={equipo} ahora={ahora}
      onCerrar={() => setDesglose(null)}/>}
  </section>;
}
