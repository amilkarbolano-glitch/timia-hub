import { useState } from 'react';
import type { KanbanTask } from '../../lib/adminStore';
import { tiempoEnEstado, ErrorOperacionTym } from './etapas';
import { DialogoTym, NombreEtapa, TextoTym } from './PresentacionTym';
import { agregarSeguimientoSinCambioTym } from './tablero';
import type { UsuarioTym } from './responsables';
import type { EtapaTym } from './tipos';

const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';

/** Modal para justificar una etapa "sin cambio". Al guardar, registra la
 *  justificación (reinicia el conteo de días) y se ve luego en Ver detalle. */
export default function JustificarSinCambioTym({
  tarjeta, etapa, usuario, ahora, onCerrar, onGuardado,
}: {
  tarjeta: KanbanTask; etapa: EtapaTym; usuario: UsuarioTym; ahora: Date;
  onCerrar: () => void; onGuardado: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const dias = Math.floor((tiempoEnEstado(etapa, ahora) ?? 0) / 86400000);
  const previas = [...(etapa.seguimientos ?? [])].reverse();

  function guardar() {
    setError('');
    try {
      agregarSeguimientoSinCambioTym(usuario, tarjeta, texto);
      onGuardado();
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la justificación.');
      if (!(e instanceof ErrorOperacionTym)) setError('No se pudo guardar la justificación. Intenta de nuevo.');
    }
  }

  return <DialogoTym titulo="Justificar sin cambio" onCerrar={onCerrar}>
    <NombreEtapa etapa={etapa}/>
    <p className="m-0 text-xs text-slate-600">
      Lleva {dias} {dias === 1 ? 'día' : 'días'} sin cambio de estado. Al registrar la justificación, el conteo de la alerta vuelve a empezar desde hoy.
    </p>
    {previas.length > 0 && <section className="grid gap-2 border-t border-slate-200 pt-3">
      <h3 className="m-0 text-xs font-bold text-slate-700">Justificaciones anteriores</h3>
      {previas.map((s, i) => <div key={i} className="rounded-lg bg-slate-50 p-2 text-xs [overflow-wrap:anywhere]">
        <strong>{s.porNombre ?? 'Alguien'}</strong> · {new Date(s.fecha).toLocaleString('es-CO')}
        <p className="m-0 mt-1 text-slate-700"><TextoTym>{s.texto}</TextoTym></p>
      </div>)}
    </section>}
    <label className="grid gap-1 text-xs">Justificación
      <textarea aria-label="Justificación de sin cambio" className="w-full min-w-0 rounded-lg border border-slate-300 p-2 text-sm"
        rows={3} value={texto} onChange={e => setTexto(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && texto.trim()) guardar(); }}/>
    </label>
    {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
      <button type="button" className={boton} onClick={onCerrar}>Cancelar</button>
      <button type="button" className={`${boton} border-amber-300 bg-amber-50 text-amber-900`} disabled={!texto.trim()} onClick={guardar}>Guardar justificación</button>
    </div>
  </DialogoTym>;
}
