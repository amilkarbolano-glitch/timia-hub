import { lazy, Suspense, useState } from 'react';
import { DialogoTym, NombreEtapa } from './PresentacionTym';
import { datosCierre, fechaLocal, sanearNombre, textoDeHtml } from './etapas';
import type { EtapaTym } from './tipos';

const Editor = lazy(() => import('./EditorEtapaTym'));
const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50';

export function CamposCierre({ value, onChange, disabled = false }: {
  value: string; onChange: (html: string) => void; disabled?: boolean;
}) {
  return <fieldset className="grid min-w-0 gap-3 rounded-lg border border-teal-200 bg-teal-50/50 p-3">
    <legend className="px-1 text-sm font-semibold text-teal-900">Justificación de finalización</legend>
    <p className="m-0 text-xs text-slate-700">Obligatoria. El cierre registrará la fecha de hoy y no se podrá deshacer. La etapa quedará en solo lectura.</p>
    <Suspense fallback={<p role="status">Cargando editor…</p>}>
      <Editor value={value} onChange={onChange} disabled={disabled} label="Justificación de finalización"/>
    </Suspense>
  </fieldset>;
}

export function EvidenciaCierre({ etapa }: { etapa: EtapaTym }) {
  if (etapa.estado !== 'done') return null;
  return <div role="note" className="mt-3 min-w-0 rounded-lg border border-teal-200 bg-teal-50/50 p-3 text-sm [overflow-wrap:anywhere]">
    <p className="m-0 font-semibold text-teal-900">Finalizada · solo lectura{etapa.fin ? ` · ${etapa.fin}` : ''}</p>
    {etapa.justificacionCierreHtml && textoDeHtml(etapa.justificacionCierreHtml)
      ? <div className="tym-rich mt-2 text-slate-800" dangerouslySetInnerHTML={{ __html: sanearNombre(etapa.justificacionCierreHtml) }}/>
      : <p className="mb-0 mt-2 text-xs text-slate-600">Cierre anterior sin justificación registrada.</p>}
  </div>;
}

export default function CierreEtapaTym({ etapa, onConfirmar, onCerrar, pendiente = false, errorExterno = '', onReintentar }: {
  etapa: EtapaTym; onConfirmar: (html: string) => boolean; onCerrar: () => void;
  pendiente?: boolean; errorExterno?: string; onReintentar?: () => void;
}) {
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  return <DialogoTym titulo="Finalizar etapa" onCerrar={onCerrar}>
    <NombreEtapa etapa={etapa}/>
    <p className="m-0 text-sm text-slate-600">Fecha de cierre: {fechaLocal()}</p>
    <form className="grid min-w-0 gap-4" onSubmit={ev => {
      ev.preventDefault();
      try { datosCierre(etapa, html); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo validar el cierre.'); return; }
      setError('');
      if (onConfirmar(html)) onCerrar();
    }}>
      <CamposCierre value={html} onChange={setHtml} disabled={pendiente}/>
      {(error || errorExterno) && <p role="alert" className="m-0 text-sm text-red-700">{error || errorExterno}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={boton} onClick={onCerrar}>Cancelar</button>
        {pendiente && onReintentar && <button type="button" className={boton} onClick={onReintentar}>Reintentar guardado</button>}
        <button type="submit" disabled={pendiente} className={`${boton} !border-teal-700 !bg-teal-700 !text-white`}>Finalizar etapa</button>
      </div>
    </form>
  </DialogoTym>;
}
