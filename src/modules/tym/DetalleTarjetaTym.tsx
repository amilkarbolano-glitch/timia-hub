import React, { useEffect, useState } from 'react';
import { adminStore, type KanbanTask } from '../../lib/adminStore';
import { urlSegura } from '../../lib/markdownMini';
import { EvidenciaCierre } from './CierreEtapaTym';
import { ErrorOperacionTym } from './etapas';
import { DialogoTym, NombreEtapa, TextoTym } from './PresentacionTym';
import { accesoTym, type UsuarioTym } from './responsables';
import { guardarDesdeTableroTym, TIPOS_TYM } from './tablero';
import type { EtapaTym } from './tipos';
import { cumplePermisoApiTym, puedeOperarTym } from './permisosTym';

const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';
const campo = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-sm';

export interface DetalleTarjetaTymProps {
  /** Tarjeta canónica del tablero; no construir otra a partir de la etapa. */
  tarjeta: KanbanTask;
  etapa?: EtapaTym;
  entregable?: string;
  actividad?: string;
  usuario: UsuarioTym;
  soloLectura?: boolean;
  bloqueado?: boolean;
  personal?: boolean;
  selectorEstado?: React.ReactNode;
  onCerrar: () => void;
  /** Permite compartir el guardado y reintento con el tablero contenedor. */
  onGuardar?: (tarjeta: KanbanTask) => boolean;
  error?: string;
  pendiente?: boolean;
  onReintentar?: () => void;
  onPendiente?: (pendiente: boolean) => void;
  onGuardado?: () => void;
}

export default function DetalleTarjetaTym({
  tarjeta, etapa, entregable, actividad, usuario, soloLectura = false, bloqueado = false,
  selectorEstado, onCerrar, onGuardar, error = '', pendiente = false, onReintentar, onPendiente, onGuardado,
}: DetalleTarjetaTymProps) {
  const [comentario, setComentario] = useState('');
  const [enlace, setEnlace] = useState({ titulo: '', url: '' });
  const [errorLocal, setErrorLocal] = useState('');
  const [reintento, setReintento] = useState<KanbanTask | null>(null);
  useEffect(() => {
    setComentario(''); setEnlace({ titulo: '', url: '' }); setErrorLocal(''); setReintento(null);
  }, [tarjeta.id]);
  useEffect(() => {
    onPendiente?.(!!reintento);
    return () => onPendiente?.(false);
  }, [reintento, onPendiente]);

  const responsableId = tarjeta.assigneeIds[0];
  const editable = !soloLectura && !bloqueado && tarjeta.tym?.visible !== false
    && etapa?.visible !== false && tarjeta.status !== 'done' && etapa?.estado !== 'done'
    && !!tarjeta.tym && !!tarjeta.projectId && accesoTym(usuario, tarjeta.projectId);
  const puedeCambiarEstado = editable && puedeOperarTym(
    usuario, tarjeta.projectId!, responsableId, 'tym.status.update_own', 'tym.status.update_any',
  );
  const puedeDocumentar = (permiso: 'tasks.comment' | 'tasks.link') =>
    editable && !pendiente && !reintento
    && puedeOperarTym(usuario, tarjeta.projectId!, responsableId, 'tym.documentation.own', 'tym.documentation.any')
    && cumplePermisoApiTym(usuario, tarjeta.projectId!, permiso);

  function guardar(siguiente: KanbanTask) {
    if (!editable) return false;
    setErrorLocal('');
    try {
      if (onGuardar) return onGuardar(siguiente);
      guardarDesdeTableroTym(usuario, siguiente);
      setReintento(null);
      onGuardado?.();
      return true;
    } catch (e) {
      setErrorLocal(e instanceof Error ? e.message : 'No se pudo guardar la tarjeta.');
      if (!(e instanceof ErrorOperacionTym)) setReintento(siguiente);
      else setReintento(null);
      return false;
    }
  }

  return <DialogoTym titulo={`${tarjeta.tym ? TIPOS_TYM[tarjeta.tym.tipo] : 'Tarjeta'} T&M`} onCerrar={onCerrar}>
    {etapa ? <NombreEtapa etapa={etapa}/> : <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{tarjeta.title}</h3>}
    {(entregable || actividad) && <p className="m-0 text-xs text-slate-600 [overflow-wrap:anywhere]">
      {entregable && <>Entregable: {entregable}</>}{entregable && actividad && ' → '}{actividad && <>Actividad: {actividad}</>}
    </p>}
    {selectorEstado && !soloLectura && <fieldset className="min-w-0" disabled={!puedeCambiarEstado || pendiente || !!reintento}>{selectorEstado}</fieldset>}
    {etapa && <EvidenciaCierre etapa={etapa}/>}
    {etapa && (etapa.seguimientos?.length ?? 0) > 0 && <section className="grid min-w-0 gap-2 border-t border-slate-200 pt-4">
      <h3 className="text-sm font-bold text-slate-800">Justificaciones de sin cambio</h3>
      {[...(etapa.seguimientos ?? [])].reverse().map((sg, i) => <div key={i} className="rounded-lg bg-amber-50 p-2.5 text-xs [overflow-wrap:anywhere]">
        <strong>{sg.porNombre ?? 'Alguien'}</strong> · {new Date(sg.fecha).toLocaleString('es-CO')}
        <p className="mt-1 text-slate-700"><TextoTym>{sg.texto}</TextoTym></p>
      </div>)}
    </section>}
    <section className="grid min-w-0 gap-2 border-t border-slate-200 pt-4"><h3 className="text-sm font-bold text-slate-800">Comentarios</h3>
      {tarjeta.comments.length === 0 && <p role="status" className="text-xs text-slate-500">Sin comentarios todavía.</p>}
      {tarjeta.comments.map(c => <div key={c.id} className="rounded-lg bg-slate-50 p-2.5 text-xs [overflow-wrap:anywhere]"><strong>{c.userName}</strong> · {c.date}<p className="mt-1 text-slate-700">{c.text}</p></div>)}
      {puedeDocumentar('tasks.comment') && <form className="grid gap-2" onSubmit={ev => {
        ev.preventDefault();
        if (!puedeDocumentar('tasks.comment')) return;
        if (!comentario.trim()) { setErrorLocal('Escribe un comentario.'); return; }
        const persona = adminStore.getUsers().find(u => u.id === usuario.id);
        if (guardar({ ...tarjeta, comments: [...tarjeta.comments, {
          id: crypto.randomUUID(), userId: usuario.id, userName: usuario.name, userInitials: persona?.initials ?? '',
          userColor: persona?.avatarColor ?? '#475569', date: new Date().toISOString(), text: comentario.trim(),
        }] })) setComentario('');
      }}>
        <label className="text-xs">Comentario<textarea aria-label="Comentario T&M" className={`${campo} mt-1`} value={comentario} onChange={ev => setComentario(ev.target.value)}/></label>
        <button type="submit" className={boton}>Agregar comentario</button>
      </form>}
    </section>
    <section className="grid min-w-0 gap-2 border-t border-slate-200 pt-4"><h3 className="text-sm font-bold text-slate-800">Enlaces</h3>
      {tarjeta.links.length === 0 && <p role="status" className="text-xs text-slate-500">Sin enlaces todavía.</p>}
      {tarjeta.links.map(l => {
        const url = urlSegura(l.url);
        return <div key={l.id} className="flex min-w-0 flex-wrap gap-2">
          {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 text-sm text-sky-800 underline [overflow-wrap:anywhere]">{l.title}</a>
            : <span className="text-xs text-slate-500">{l.title} · URL no válida</span>}
          {puedeDocumentar('tasks.link') && <button type="button" className={boton}
            onClick={() => { if (puedeDocumentar('tasks.link')) guardar({ ...tarjeta, links: tarjeta.links.filter(x => x.id !== l.id) }); }}
            aria-label={`Quitar enlace ${l.title}`}>Quitar</button>}
        </div>;
      })}
      {puedeDocumentar('tasks.link') && <form className="grid gap-2" onSubmit={ev => {
        ev.preventDefault();
        if (!puedeDocumentar('tasks.link')) return;
        const url = urlSegura(enlace.url);
        if (!enlace.titulo.trim() || !url) { setErrorLocal('Escribe un título y una URL HTTP/HTTPS válida.'); return; }
        if (guardar({ ...tarjeta, links: [...tarjeta.links, { id: crypto.randomUUID(), title: enlace.titulo.trim(), url }] })) setEnlace({ titulo: '', url: '' });
      }}>
        <label className="text-xs">Título del enlace<input aria-label="Título del enlace T&M" className={campo} value={enlace.titulo} onChange={ev => setEnlace({ ...enlace, titulo: ev.target.value })}/></label>
        <label className="text-xs">URL<input aria-label="URL del enlace T&M" className={campo} value={enlace.url} onChange={ev => setEnlace({ ...enlace, url: ev.target.value })}/></label>
        <button type="submit" className={boton}>Agregar enlace</button>
      </form>}
    </section>
    {(errorLocal || error) && <div role="alert" className="text-sm text-red-700">{errorLocal || error}
      {editable && (reintento || (pendiente && onReintentar)) && <button type="button" className={boton}
        onClick={() => { if (reintento) guardar(reintento); else onReintentar?.(); }}>Reintentar guardado</button>}
    </div>}
    <div className="flex justify-end border-t border-slate-200 pt-4">
      <button type="button" className={boton} onClick={onCerrar}>Cerrar</button>
    </div>
  </DialogoTym>;
}
