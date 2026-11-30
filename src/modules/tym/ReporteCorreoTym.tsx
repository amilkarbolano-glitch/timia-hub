import { useEffect, useRef, useState } from 'react';
import { adminStore } from '../../lib/adminStore';
import { DialogoTym } from './PresentacionTym';
import { accesoTym, consultaAmpliadaTym, developersDelProyecto, type UsuarioTym } from './responsables';
import { errorRangoCorreo, generarCorreoTym, sanearCorreoTym, seleccionarCorreoTym } from './correoTym';
import type { EntregableTym } from './tipos';

const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';

export default function ReporteCorreoTym({ projectId, entregables, personaId, usuario, bloqueado, desde, hasta, onDesde, onHasta }: {
  projectId: string; entregables: EntregableTym[]; personaId: string | null; usuario: UsuarioTym; bloqueado: boolean;
  desde: string; hasta: string; onDesde: (valor: string) => void; onHasta: (valor: string) => void;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState('');
  const puedeConsultar = accesoTym(usuario, projectId) && (personaId === usuario.id || consultaAmpliadaTym(usuario, projectId));
  useEffect(() => { setHtml(null); setError(''); }, [personaId, projectId, puedeConsultar]);
  function generar() {
    if (!puedeConsultar || bloqueado) return;
    const problema = errorRangoCorreo(desde, hasta);
    if (problema) { setError(problema); return; }
    const equipo = developersDelProyecto(projectId);
    const colaborador = personaId ? equipo.find(u => u.id === personaId)?.name : 'Vista global';
    if (!colaborador) { setError('El colaborador ya no tiene una asignación vigente en este proyecto.'); return; }
    try {
      const seleccion = seleccionarCorreoTym(entregables, equipo, personaId, desde, hasta);
      setHtml(generarCorreoTym(seleccion, {
        proyecto: adminStore.getProjects().find(p => p.id === projectId)?.name ?? projectId,
        colaborador, desde, hasta,
      }));
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar el reporte.'); }
  }
  return <div className="mb-4 grid min-w-0 gap-2">
    <div className="flex min-w-0 flex-wrap items-end gap-2">
      <label className="grid min-w-0 gap-1 text-xs text-slate-600">Fecha inicio del reporte
        <input aria-label="Fecha inicio del reporte" type="date" value={desde} onChange={ev => onDesde(ev.target.value)}
          className="min-w-0 rounded-lg border border-slate-300 bg-white p-2" disabled={bloqueado}/>
      </label>
      <label className="grid min-w-0 gap-1 text-xs text-slate-600">Fecha fin del reporte
        <input aria-label="Fecha fin del reporte" type="date" value={hasta} onChange={ev => onHasta(ev.target.value)}
          className="min-w-0 rounded-lg border border-slate-300 bg-white p-2" disabled={bloqueado}/>
      </label>
      <button type="button" className={boton} disabled={bloqueado || !puedeConsultar} onClick={generar}>📋 VER REPORTE PARA CORREO</button>
    </div>
    <p className="m-0 text-xs text-slate-600">Rango compartido por Histórico y correo: etapas sin fecha fin o con fecha fin dentro del período.</p>
    {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    {html !== null && puedeConsultar && <EditorReporte html={html} onCerrar={() => setHtml(null)}/>}
  </div>;
}

function EditorReporte({ html, onCerrar }: { html: string; onCerrar: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (area.current) area.current.innerHTML = html; }, [html]);
  useEffect(() => () => clearTimeout(timer.current), []);
  function copiar() {
    setError(''); setCopiado(false); clearTimeout(timer.current);
    try {
      if (!area.current) throw new Error('El reporte no está disponible.');
      area.current.innerHTML = sanearCorreoTym(area.current.innerHTML);
      const seleccion = window.getSelection();
      if (!seleccion) throw new Error('No se pudo seleccionar el reporte.');
      const rango = document.createRange();
      rango.selectNodeContents(area.current);
      seleccion.removeAllRanges(); seleccion.addRange(rango);
      if (!document.execCommand('copy')) throw new Error('El navegador no permitió copiar. Reintenta o copia manualmente el contenido.');
      setCopiado(true);
      timer.current = setTimeout(() => setCopiado(false), 2000);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo copiar el reporte.'); }
    finally { window.getSelection()?.removeAllRanges(); }
  }
  return <DialogoTym titulo="Reporte para correo" onCerrar={onCerrar}>
    <p className="m-0 text-xs text-slate-600">Puedes editar antes de copiar. Estos cambios no modifican el proyecto. Cierra el reporte para cambiar fechas o regenerarlo.</p>
    <div ref={area} role="textbox" aria-label="Contenido del reporte para correo" aria-multiline="true"
      contentEditable suppressContentEditableWarning
      className="min-h-48 min-w-0 rounded-lg border border-slate-300 p-3 outline-offset-2 [overflow-wrap:anywhere] [&_*]:!bg-transparent [&_*]:!text-black"
      style={{ fontFamily: 'Inter, sans-serif', fontSize: '0.82rem', lineHeight: 1.5, color: '#000' }}
      onPaste={ev => {
        ev.preventDefault(); setError('');
        try {
          const htmlPegado = ev.clipboardData.getData('text/html');
          const texto = document.createElement('div'); texto.textContent = ev.clipboardData.getData('text/plain');
          if (!document.execCommand('insertHTML', false, sanearCorreoTym(htmlPegado || texto.innerHTML))) {
            throw new Error('No se pudo pegar el contenido. Puedes escribirlo manualmente.');
          }
        } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo pegar el contenido.'); }
      }}/>
    {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={boton} onClick={onCerrar}>Cerrar reporte</button>
      <button type="button" className={boton} onClick={copiar}>{copiado ? '✅ COPIADO' : '📋 COPIAR TODO'}</button>
    </div>
    <span role="status" className="sr-only">{copiado ? 'Reporte copiado' : ''}</span>
  </DialogoTym>;
}
