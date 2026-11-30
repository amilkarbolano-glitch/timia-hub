import React, { useEffect, useState } from 'react';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { adminStore, type KanbanTask } from '../../lib/adminStore';
import { canInProject } from '../../lib/permissions';
import { persist } from '../../lib/persist';
import { urlSegura } from '../../lib/markdownMini';
import { CAMBIO_TYM, guardarDesdeTableroTym, puedeMoverTym, TIPOS_TYM } from './tablero';
import { type UsuarioTym } from './responsables';
import { ESTADOS, esEstado, type EntregableTym, type EtapaTym, type EstadoTarea, type PlanTym } from './tipos';
import { colorIncidencias, DialogoTym, NombreEtapa, ResumenIncidencias } from './PresentacionTym';
import { CamposIncidencia } from './CamposEtapaTym';
import { ErrorOperacionTym, incidenciaCompleta } from './etapas';

type Incidencia = { alerta: string; tipoIncidencia: 'alerta' | 'bloqueante' };
const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';
const campo = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-sm';

export default function KanbanTym({ plan, entregables, usuario, bloqueado, personaId, personal, onPendiente }: {
  plan: PlanTym; entregables: EntregableTym[]; usuario: UsuarioTym; bloqueado: boolean; personaId: string | null; personal: boolean;
  onPendiente: (pendiente: boolean) => void;
}) {
  const [tarjetas, setTarjetas] = useState(() => adminStore.getKanbanTasks());
  const [detalle, setDetalle] = useState<string | null>(null);
  const [revision, setRevision] = useState<{ tarjeta: KanbanTask; alerta: string; tipoIncidencia: string } | null>(null);
  const [error, setError] = useState('');
  const [pendiente, setPendiente] = useState<{ tarjeta: KanbanTask; incidencia?: Incidencia } | null>(null);
  const [comentario, setComentario] = useState('');
  const [enlace, setEnlace] = useState({ titulo: '', url: '' });
  useEffect(() => { onPendiente(!!pendiente); return () => onPendiente(false); }, [pendiente, onPendiente]);
  useEffect(() => {
    const actualizar = () => setTarjetas(adminStore.getKanbanTasks());
    window.addEventListener(CAMBIO_TYM, actualizar);
    window.addEventListener('storage', actualizar);
    const unsubscribe = persist.onChange(actualizar);
    return () => { window.removeEventListener(CAMBIO_TYM, actualizar); window.removeEventListener('storage', actualizar); unsubscribe(); };
  }, []);
  useEffect(() => { setDetalle(null); setRevision(null); setError(''); }, [personaId]);
  const nodos = new Map<string, { etapas: EtapaTym[]; etapa?: EtapaTym; responsableId?: string }>();
  for (const e of entregables) {
    nodos.set(e.id, { etapas: e.activities.flatMap(a => a.etapas ?? []), responsableId: e.responsableId });
    for (const a of e.activities) {
      nodos.set(a.id!, { etapas: a.etapas ?? [], responsableId: a.responsableId });
      for (const et of a.etapas ?? []) nodos.set(et.id, { etapas: [et], etapa: et, responsableId: et.responsableId });
    }
  }
  const visibles = tarjetas.filter(t => t.projectId === plan.projectId && t.tym && nodos.has(t.tym.nodoId));
  const seleccionada = visibles.find(t => t.id === detalle);
  const puedeMover = (t: KanbanTask) => !bloqueado && !pendiente && puedeMoverTym(usuario, t)
    && (!personal || t.assigneeIds.includes(usuario.id))
    && (!personaId || t.assigneeIds.includes(personaId));
  const puedeDocumentar = (t: KanbanTask, permiso: 'tasks.comment' | 'tasks.link') =>
    !bloqueado && !pendiente && canInProject(usuario, permiso, plan.projectId)
    && (!personal || t.assigneeIds.includes(usuario.id));

  function guardar(tarjeta: KanbanTask, incidencia?: Incidencia) {
    try {
      guardarDesdeTableroTym(usuario, tarjeta, incidencia);
      setTarjetas(adminStore.getKanbanTasks()); setPendiente(null); setError(''); setRevision(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la tarjeta.');
      if (!(e instanceof ErrorOperacionTym)) setPendiente({ tarjeta, incidencia });
      return false;
    }
  }
  function mover(tarjeta: KanbanTask, estado: EstadoTarea) {
    if (!puedeMover(tarjeta) || estado === tarjeta.status) return;
    setError('');
    if (tarjeta.tym?.tipo === 'etapa' && estado === 'review') {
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
    <h2 className="text-lg font-bold">Kanban T&M</h2>
    <p className="mb-4 text-xs leading-relaxed text-slate-600">Solo este proyecto y las ramas de la vista actual. Arrastra una tarjeta o usa su selector de estado. La estructura se conserva en este navegador.</p>
    {error && <div role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error} {pendiente && <button className={boton} onClick={() => guardar(pendiente.tarjeta, pendiente.incidencia)}>Reintentar guardado</button>}
    </div>}
    <DragDropContext onDragEnd={arrastrar}>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ESTADOS.map(estado => {
          const columna = visibles.filter(t => t.status === estado.id);
          return <section key={estado.id} aria-label={`Columna ${estado.label}`} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2">
            <h3 className="m-0 flex justify-between p-2 text-sm font-semibold" style={{ color: estado.texto }}>{estado.label}<span>{columna.length}</span></h3>
            <Droppable droppableId={estado.id}>{provided => <div ref={provided.innerRef} {...provided.droppableProps} className="min-h-24">
              {columna.map((t, i) => <Draggable key={t.id} draggableId={t.id} index={i} isDragDisabled={!puedeMover(t)}>
                {drag => <article ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps}
                  className="mb-2 min-w-0 rounded-lg border border-slate-200 border-l-4 bg-white p-3"
                  style={{ ...drag.draggableProps.style, borderLeftColor: colorIncidencias(nodos.get(t.tym!.nodoId)!.etapas) }}>
                  <span className="text-xs font-semibold text-slate-500">{TIPOS_TYM[t.tym!.tipo]} T&M</span>
                  <h4 className="my-2 text-sm font-semibold text-slate-800 [overflow-wrap:anywhere]">{t.title}</h4>
                  <p className="mb-2 text-xs text-slate-500 [overflow-wrap:anywhere]">{t.description}</p>
                  <ResumenIncidencias etapas={nodos.get(t.tym!.nodoId)!.etapas}/>
                  <div className="mt-3">{selector(t)}</div>
                  <button type="button" className={`${boton} mt-2`} aria-label={`Detalle tarjeta T&M ${t.tym!.nodoId}`}
                    onClick={() => { setDetalle(t.id); setComentario(''); setEnlace({ titulo: '', url: '' }); setError(''); }}>Ver detalle</button>
                </article>}
              </Draggable>)}
              {provided.placeholder}
              {!columna.length && <p className="p-3 text-xs text-slate-500">Sin elementos.</p>}
            </div>}</Droppable>
          </section>;
        })}
      </div>
    </DragDropContext>
    {seleccionada && !revision && <DialogoTym titulo={`${TIPOS_TYM[seleccionada.tym!.tipo]} T&M`} onCerrar={() => setDetalle(null)}>
      {nodos.get(seleccionada.tym!.nodoId)?.etapa
        ? <NombreEtapa etapa={nodos.get(seleccionada.tym!.nodoId)!.etapa!}/>
        : <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{seleccionada.title}</h3>}
      {selector(seleccionada)}
      <section className="grid min-w-0 gap-2"><h3 className="text-sm font-bold">Comentarios</h3>
        {seleccionada.comments.map(c => <div key={c.id} className="rounded bg-slate-50 p-2 text-xs [overflow-wrap:anywhere]"><strong>{c.userName}</strong> · {c.date}<p>{c.text}</p></div>)}
        {puedeDocumentar(seleccionada, 'tasks.comment') && <form className="grid gap-2" onSubmit={ev => {
          ev.preventDefault(); if (!comentario.trim()) { setError('Escribe un comentario.'); return; }
          const persona = adminStore.getUsers().find(u => u.id === usuario.id);
          if (guardar({ ...seleccionada, comments: [...seleccionada.comments, {
            id: crypto.randomUUID(), userId: usuario.id, userName: usuario.name, userInitials: persona?.initials ?? '',
            userColor: persona?.avatarColor ?? '#475569', date: new Date().toISOString(), text: comentario.trim(),
          }] })) setComentario('');
        }}>
          <label className="text-xs">Comentario<textarea aria-label="Comentario T&M" className={`${campo} mt-1`} value={comentario} onChange={ev => setComentario(ev.target.value)}/></label>
          <button type="submit" className={boton}>Agregar comentario</button>
        </form>}
      </section>
      <section className="grid min-w-0 gap-2"><h3 className="text-sm font-bold">Enlaces</h3>
        {seleccionada.links.map(l => <div key={l.id} className="flex min-w-0 flex-wrap gap-2">
          {urlSegura(l.url) ? <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 text-sm text-sky-800 underline [overflow-wrap:anywhere]">{l.title}</a> : <span className="text-xs text-slate-500">{l.title} · URL no válida</span>}
          {puedeDocumentar(seleccionada, 'tasks.link') && <button type="button" className={boton}
            onClick={() => guardar({ ...seleccionada, links: seleccionada.links.filter(x => x.id !== l.id) })} aria-label={`Quitar enlace ${l.title}`}>Quitar</button>}
        </div>)}
        {puedeDocumentar(seleccionada, 'tasks.link') && <form className="grid gap-2" onSubmit={ev => {
          ev.preventDefault(); if (!enlace.titulo.trim() || !urlSegura(enlace.url)) { setError('Escribe un título y una URL HTTP/HTTPS válida.'); return; }
          if (guardar({ ...seleccionada, links: [...seleccionada.links, { id: crypto.randomUUID(), title: enlace.titulo.trim(), url: enlace.url.trim() }] })) setEnlace({ titulo: '', url: '' });
        }}>
          <label className="text-xs">Título del enlace<input aria-label="Título del enlace T&M" className={campo} value={enlace.titulo} onChange={ev => setEnlace({ ...enlace, titulo: ev.target.value })}/></label>
          <label className="text-xs">URL<input aria-label="URL del enlace T&M" className={campo} value={enlace.url} onChange={ev => setEnlace({ ...enlace, url: ev.target.value })}/></label>
          <button type="submit" className={boton}>Agregar enlace</button>
        </form>}
      </section>
      {error && <div role="alert" className="text-sm text-red-700">{error}
        {pendiente && <button type="button" className={boton} onClick={() => guardar(pendiente.tarjeta, pendiente.incidencia)}>Reintentar guardado</button>}
      </div>}
      <button type="button" className={boton} onClick={() => setDetalle(null)}>Cerrar</button>
    </DialogoTym>}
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
