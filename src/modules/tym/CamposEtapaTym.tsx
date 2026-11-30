import React, { lazy, Suspense } from 'react';
import { ESTADOS } from './tipos';
import { CamposCierre } from './CierreEtapaTym';
import { fechaLocal } from './etapas';

const Editor = lazy(() => import('./EditorEtapaTym'));
export interface BorradorEtapa {
  nombreHtml: string;
  inicio: string;
  fin: string;
  estado: string;
  alerta: string;
  tipoIncidencia: string;
  justificacionCierreHtml: string;
}
const campo = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800';

export function CamposIncidencia({ alerta, tipoIncidencia, onChange, disabled = false }: {
  alerta: string; tipoIncidencia: string; disabled?: boolean;
  onChange: (cambio: { alerta?: string; tipoIncidencia?: string }) => void;
}) {
  return <fieldset className="grid min-w-0 gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
    <legend className="px-1 text-sm font-semibold text-amber-900">Justificación de Revisión</legend>
    <p className="m-0 text-xs text-amber-900">Indica qué requiere atención. Ambos campos son obligatorios.</p>
    <label className="text-sm">Tipo de incidencia
      <select aria-label="Tipo de incidencia" required className={campo} disabled={disabled} value={tipoIncidencia}
        onChange={ev => onChange({ tipoIncidencia: ev.target.value })}>
        <option value="">Selecciona un tipo</option><option value="alerta">Alerta</option><option value="bloqueante">Bloqueante</option>
      </select>
    </label>
    <label className="text-sm">Justificación
      <textarea aria-label="Justificación de Revisión" required rows={3} className={campo} disabled={disabled}
        value={alerta} onChange={ev => onChange({ alerta: ev.target.value })}/>
    </label>
  </fieldset>;
}

export default function CamposEtapaTym({ value, onChange, disabled, nombreLabel }: {
  value: BorradorEtapa; disabled?: boolean; nombreLabel: string; onChange: (cambio: Partial<BorradorEtapa>) => void;
}) {
  return <>
    <div className="min-w-0"><span className="mb-1 block text-sm">Nombre</span>
      <Suspense fallback={<p role="status">Cargando editor…</p>}>
        <Editor value={value.nombreHtml} label={nombreLabel} disabled={disabled} onChange={nombreHtml => onChange({ nombreHtml })}/>
      </Suspense>
    </div>
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="text-sm">Fecha de inicio
        <input aria-label="Fecha de inicio de la etapa" type="date" required className={campo} value={value.inicio}
          disabled={disabled} onChange={ev => onChange({ inicio: ev.target.value })}/>
      </label>
      <label className="text-sm">Fecha fin <span className="text-slate-500">{value.estado === 'done' ? '(automática)' : '(opcional)'}</span>
        <input aria-label="Fecha fin de la etapa" type="date" min={value.inicio || undefined} className={campo}
          value={value.estado === 'done' ? fechaLocal() : value.fin} disabled={disabled || value.estado === 'done'} onChange={ev => onChange({ fin: ev.target.value })}/>
        {value.estado === 'done' && <span className="text-xs text-slate-600">Se registrará hoy al finalizar.</span>}
      </label>
    </div>
    <label className="text-sm">Estado
      <select aria-label="Estado de la etapa en formulario" required className={campo} disabled={disabled} value={value.estado}
        onChange={ev => onChange({ estado: ev.target.value })}>
        <option value="">Selecciona un estado</option>{ESTADOS.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
      </select>
    </label>
    {value.estado === 'review' && <CamposIncidencia alerta={value.alerta} tipoIncidencia={value.tipoIncidencia} disabled={disabled} onChange={onChange}/>}
    {value.estado === 'done' && <CamposCierre value={value.justificacionCierreHtml} onChange={justificacionCierreHtml => onChange({ justificacionCierreHtml })} disabled={disabled}/>}
  </>;
}
