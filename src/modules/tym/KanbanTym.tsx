import React, { useEffect, useState } from 'react';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { adminStore, type KanbanTask } from '../../lib/adminStore';
import { persist } from '../../lib/persist';
import { CAMBIO_TYM, guardarDesdeTableroTym, puedeMoverTym, TIPOS_TYM } from './tablero';
import { type UsuarioTym } from './responsables';
import { ESTADOS, esEstado, type EntregableTym, type EstadoTarea, type PlanTym } from './tipos';
import { CLASES_VACIO } from '../../lib/ui';
import { AntiguedadEstado, colorIncidencias, DialogoTym, ResumenIncidencias, useAhoraTym } from './PresentacionTym';
import JustificarSinCambioTym from './JustificarSinCambioTym';
import { CamposIncidencia } from './CamposEtapaTym';
import { ErrorOperacionTym, etapasConContexto, incidenciaCompleta, semanaLaboral } from './etapas';
import CierreEtapaTym from './CierreEtapaTym';
import DetalleTarjetaTym from './DetalleTarjetaTym';
import { puedeOperarTym } from './permisosTym';

type Incidencia = { alerta: string; tipoIncidencia: 'alerta' | 'bloqueante' };
const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';
const campo = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-sm';

export default function KanbanTym({ plan, entregables, usuario, bloqueado, personaId, personal, onPendiente, umbralDias = 7 }: {
  plan: PlanTym; entregables: EntregableTym[]; usuario: UsuarioTym; bloqueado: boolean; personaId: string | null; personal: boolean;
  onPendiente: (pendiente: boolean) => void;
  umbralDias?: number;
}) {
  const [tarjetas, setTarjetas] = useState(() => adminStore.getKanbanTasks());
  const [detalle, setDetalle] = useState<string | null>(null);
  const [justificar, setJustificar] = useState<KanbanTask | null>(null);
  const [revision, setRevision] = useState<{ tarjeta: KanbanTask; alerta: string; tipoIncidencia: string } | null>(null);
  const [error, setError] = useState('');
  const [pendiente, setPendiente] = useState<{ tarjeta: KanbanTask; incidencia?: Incidencia; cierreHtml?: string } | null>(null);
  const [cierre, setCierre] = useState<KanbanTask | null>(null);
  useEffect(() => { onPendiente(!!pendiente); return () => onPendiente(false); }, [pendiente, onPendiente]);
  useEffect(() => {
    const actualizar = () => setTarjetas(adminStore.getKanbanTasks());
    window.addEventListener(CAMBIO_TYM, actualizar);
    window.addEventListener('storage', actualizar);
    const unsubscribe = persist.onChange(actualizar);
    return () => { window.removeEventListener(CAMBIO_TYM, actualizar); window.removeEventListener('storage', actualizar); unsubscribe(); };
  }, []);
  useEffect(() => { setDetalle(null); setJustificar(null); setRevision(null); setCierre(null); setError(''); }, [personaId]);
  const ahora = useAhoraTym();
  const nodos = new Map(etapasConContexto(entregables).map(n => [n.etapa.id, n]));
  // La columna Finalizadas muestra solo lo cerrado en la semana en curso
  // (lunes a viernes del día de consulta). Se mide por la fecha fin de la etapa.
  const { lunes, viernes } = semanaLaboral(ahora);
  const cerradaEstaSemana = (t: KanbanTask) => {
    const et = nodos.get(t.tym!.nodoId)?.etapa;
    const iso = et?.fin ? `${et.fin}T12:00:00` : et?.estadoDesde;
    if (!iso) return false;
    const d = new Date(iso);
    return !Number.isNaN(d.getTime()) && d >= lunes && d <= viernes;
  };
  const rangoSemana = `${lunes.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit' })}–${viernes.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit' })}`;
  const visibles = tarjetas.filter(t => t.projectId === plan.projectId && t.tym?.tipo === 'etapa' && nodos.has(t.tym.nodoId));
  const seleccionada = visibles.find(t => t.id === detalle);
  const puedeMover = (t: KanbanTask) => !bloqueado && !pendiente && puedeMoverTym(usuario, t)
    && (!personaId || t.assigneeIds.includes(personaId));

  function guardar(tarjeta: KanbanTask, incidencia?: Incidencia, cierreHtml?: string) {
    try {
      guardarDesdeTableroTym(usuario, tarjeta, incidencia, cierreHtml);
      setTarjetas(adminStore.getKanbanTasks()); setPendiente(null); setError(''); setRevision(null); setCierre(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la tarjeta.');
      if (!(e instanceof ErrorOperacionTym)) setPendiente({ tarjeta, incidencia, cierreHtml });
      return false;
    }
  }
  function mover(tarjeta: KanbanTask, estado: EstadoTarea) {
    if (!puedeMover(tarjeta) || estado === tarjeta.status) return;
    setError('');
    const responsableId = tarjeta.assigneeIds[0];
    if (estado === 'done') {
      if (!puedeOperarTym(usuario, plan.projectId, responsableId, 'tym.complete_own', 'tym.complete_any')) {
        setError('No tienes permiso para finalizar esta etapa T&M.'); return;
      }
      setCierre({ ...tarjeta, status: estado }); return;
    }
    if (tarjeta.tym?.tipo === 'etapa' && estado === 'review') {
      if (!puedeOperarTym(usuario, plan.projectId, responsableId, 'tym.incidents.manage_own', 'tym.incidents.manage_any')) {
        setError('No tienes permiso para gestionar alertas o bloqueantes.'); return;
      }
      const etapa = nodos.get(tarjeta.tym.nodoId)?.etapa;
      setRevision({ tarjeta: { ...tarjeta, status: estado }, alerta: etapa?.alerta ?? '', tipoIncidencia: etapa?.tipoIncidencia ?? '' });
    } else guardar({ ...tarjeta, status: estado });
  }
  function arrastrar({ destination, draggableId }: DropResult) {
    if (!destination || !esEstado(destination.droppableId)) return;
    const tarjeta = visibles.find(t => t.id === draggableId);
    if (tarjeta) mover(tarjeta, destination.droppableId);
  }
  const selector = (t: KanbanTask) => <label className="block text-xs text-slate-600">Estado
    <select aria-label={`Estado de tarjeta T&M ${t.tym!.nodoId}`} className={`${campo} mt-1`} value={t.status} disabled={!puedeMover(t)}
      onChange={ev => { if (esEstado(ev.target.value)) mover(t, ev.target.value); }}>
      {ESTADOS.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
    </select>
  </label>;
  return <section aria-label="Kanban T&M" className="min-w-0">
    <h2 className="text-sm font-bold text-slate-900">Kanban T&M</h2>
    <p className="mb-4 text-xs leading-relaxed text-slate-600">Solo etapas de la vista actual. Arrastra una tarjeta o usa su selector de estado. Entregables y actividades se cierran manualmente desde Tareas Activas.</p>
    {!visibles.length && <p className={`mb-4 ${CLASES_VACIO}`}>No hay etapas en esta vista. Puedes agregarlas desde Tareas Activas.</p>}
    {error && <div role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      {error} {pendiente && <button className={boton} onClick={() => guardar(pendiente.tarjeta, pendiente.incidencia, pendiente.cierreHtml)}>Reintentar guardado</button>}
    </div>}
    <DragDropContext onDragEnd={arrastrar}>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ESTADOS.map(estado => {
          const columna = visibles.filter(t => t.status === estado.id && (estado.id !== 'done' || cerradaEstaSemana(t)));
          return <section key={estado.id} aria-label={`Columna ${estado.label}`} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2">
            <h3 className="m-0 flex items-baseline justify-between gap-2 p-2 text-sm font-semibold" style={{ color: estado.texto }}>
              <span>{estado.label}{estado.id === 'done' && <span className="ml-1 font-normal text-[10px] text-slate-500">· semana {rangoSemana}</span>}</span>
              <span>{columna.length}</span>
            </h3>
            <Droppable droppableId={estado.id}>{provided => <div ref={provided.innerRef} {...provided.droppableProps} className="min-h-24">
              {columna.map((t, i) => <Draggable key={t.id} draggableId={t.id} index={i} isDragDisabled={!puedeMover(t)}>
                {drag => <article ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps}
                  className="mb-2 min-w-0 rounded-lg border border-slate-200 border-l-4 bg-white p-3"
                  style={{ ...drag.draggableProps.style, borderLeftColor: colorIncidencias([nodos.get(t.tym!.nodoId)!.etapa]) }}>
                  <span className="text-xs font-semibold text-slate-500">{TIPOS_TYM[t.tym!.tipo]} T&M</span>
                  <h4 className="my-2 text-sm font-semibold text-slate-800 [overflow-wrap:anywhere]">{t.title}</h4>
                  <div className="mb-2 space-y-1 text-xs text-slate-600 [overflow-wrap:anywhere]">
                    <p><strong>Entregable:</strong> {nodos.get(t.tym!.nodoId)!.entregable}</p>
                    <p><strong>Actividad:</strong> {nodos.get(t.tym!.nodoId)!.actividad}</p>
                  </div>
                  <ResumenIncidencias etapas={[nodos.get(t.tym!.nodoId)!.etapa]}/>
                  <div className="mt-2"><AntiguedadEstado etapa={nodos.get(t.tym!.nodoId)!.etapa} ahora={ahora} umbralDias={umbralDias} onJustificar={bloqueado ? undefined : () => { setJustificar(t); setError(''); }}/></div>
                  <div className="mt-3">{selector(t)}</div>
                  <button type="button" className={`${boton} mt-2`} aria-label={`Detalle tarjeta T&M ${t.tym!.nodoId}`}
                    onClick={() => { setDetalle(t.id); setError(''); }}>Ver detalle</button>
                </article>}
              </Draggable>)}
              {provided.placeholder}
              {!columna.length && <p className="p-3 text-xs text-slate-500">Sin elementos.</p>}
            </div>}</Droppable>
          </section>;
        })}
      </div>
    </DragDropContext>
    {seleccionada && !revision && !cierre && <DetalleTarjetaTym key={seleccionada.id}
      tarjeta={seleccionada} {...nodos.get(seleccionada.tym!.nodoId)!} usuario={usuario}
      bloqueado={bloqueado} personal={personal} selectorEstado={selector(seleccionada)}
      onGuardar={guardar} error={error} pendiente={!!pendiente}
      onReintentar={() => { if (pendiente) guardar(pendiente.tarjeta, pendiente.incidencia, pendiente.cierreHtml); }}
      onCerrar={() => setDetalle(null)}/>}
    {justificar && <JustificarSinCambioTym key={`j-${justificar.id}`} tarjeta={justificar} etapa={nodos.get(justificar.tym!.nodoId)!.etapa}
      usuario={usuario} ahora={ahora} onGuardado={() => {}} onCerrar={() => setJustificar(null)}/>}
    {cierre && <CierreEtapaTym etapa={nodos.get(cierre.tym!.nodoId)!.etapa} pendiente={!!pendiente}
      errorExterno={error} onCerrar={() => setCierre(null)}
      onReintentar={() => { if (pendiente) guardar(pendiente.tarjeta, pendiente.incidencia, pendiente.cierreHtml); }}
      onConfirmar={html => guardar(cierre, undefined, html)}/>}
    {revision && <DialogoTym titulo="Pasar etapa a Revisión" onCerrar={() => setRevision(null)}>
      <form className="grid gap-4" onSubmit={ev => {
        ev.preventDefault();
        if (!incidenciaCompleta({ alerta: revision.alerta, tipoIncidencia: revision.tipoIncidencia === 'alerta' ? 'alerta' : revision.tipoIncidencia === 'bloqueante' ? 'bloqueante' : undefined })) {
          setError('Selecciona el tipo y escribe una justificación.'); return;
        }
        guardar(revision.tarjeta, { alerta: revision.alerta.trim(), tipoIncidencia: revision.tipoIncidencia === 'bloqueante' ? 'bloqueante' : 'alerta' });
      }}>
        <CamposIncidencia alerta={revision.alerta} tipoIncidencia={revision.tipoIncidencia} disabled={!!pendiente} onChange={c => setRevision({ ...revision, ...c })}/>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={boton} onClick={() => setRevision(null)}>Cancelar</button>
          {pendiente && <button type="button" className={boton} onClick={() => guardar(pendiente.tarjeta, pendiente.incidencia)}>Reintentar guardado</button>}
          <button type="submit" className={boton} disabled={!!pendiente}>Confirmar Revisión</button>
        </div>
      </form>
    </DialogoTym>}
  </section>;
}
