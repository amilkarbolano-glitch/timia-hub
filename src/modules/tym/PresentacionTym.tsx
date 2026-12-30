import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, X } from 'lucide-react';
import { urlSegura } from '../../lib/markdownMini';
import { inicioEtapa, resumenIncidencias, sanearNombre, tiempoEnEstado } from './etapas';
import type { EtapaTym } from './tipos';
import { ICONO } from '../../lib/ui';

export function NombreEtapa({ etapa }: { etapa: EtapaTym }) {
  return etapa.nombreHtml !== undefined
    ? <div className="tym-rich min-w-0 text-sm text-slate-800" dangerouslySetInnerHTML={{ __html: sanearNombre(etapa.nombreHtml) }}/>
    : <TextoTym>{etapa.label || 'Sin nombre'}</TextoTym>;
}

export function ResumenIncidencias({ etapas }: { etapas: EtapaTym[] }) {
  const { alertas, bloqueantes, pendientes } = resumenIncidencias(etapas);
  return <div aria-label="Incidencias de etapas visibles" className="flex flex-wrap gap-2 text-xs">
    <span className={`rounded-full border px-2 py-1 ${alertas ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-500'}`}>Alertas: {alertas}</span>
    <span className={`rounded-full border px-2 py-1 ${bloqueantes ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 text-slate-500'}`}>Bloqueantes: {bloqueantes}</span>
    {pendientes > 0 && <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">{pendientes} revisiones pendientes de completar</span>}
  </div>;
}

export function colorIncidencias(etapas: EtapaTym[]): string {
  const { alertas, bloqueantes } = resumenIncidencias(etapas);
  return bloqueantes ? '#dc2626' : alertas ? '#d97706' : '#e2e8f0';
}

export function FechasEtapa({ etapa, sinReloj = false }: { etapa: EtapaTym; sinReloj?: boolean }) {
  const inicio = inicioEtapa(etapa);
  return <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
    <span>Inicio: {inicio ? <time dateTime={inicio}>{inicio}</time> : 'Sin fecha de inicio'}</span>
    <span>Fin: {etapa.fin ? <time dateTime={etapa.fin}>{etapa.fin}</time> : 'Sin fecha fin'}</span>
    {!sinReloj && <span aria-label="Antigüedad desde el registro"><FechaEtapa creada={etapa.creada}/></span>}
  </div>;
}

export function TextoTym({ children }: { children: string }) {
  const partes: React.ReactNode[] = [];
  const enlaces = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+)/gi;
  let anterior = 0;
  for (const match of children.matchAll(enlaces)) {
    const inicio = match.index!;
    partes.push(children.slice(anterior, inicio));
    const url = urlSegura(match[2] ?? match[3]);
    partes.push(url
      ? <a key={inicio} href={url} target="_blank" rel="noopener noreferrer"
          className="font-medium text-sky-800 underline underline-offset-2 hover:text-sky-950">{match[1] ?? url}</a>
      : match[0]);
    anterior = inicio + match[0].length;
  }
  partes.push(children.slice(anterior));
  return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{partes}</span>;
}

export function metadatosFecha(creada: string, hoy: Date) {
  const fecha = new Date(creada.length === 10 ? `${creada}T00:00:00` : creada);
  const dia = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return {
    fecha: `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`,
    dias: Math.max(0, Math.round((dia(hoy) - dia(fecha)) / 86400000)),
  };
}

export function useAhoraTym() {
  const [, actualizar] = useState(0);
  useEffect(() => {
    const refrescar = () => actualizar(valor => valor + 1);
    const timer = window.setInterval(refrescar, 60000);
    window.addEventListener('focus', refrescar);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refrescar); };
  }, []);
  return new Date();
}

export function AntiguedadEstado({ etapa, ahora, umbralDias = 7, onJustificar }: { etapa: EtapaTym; ahora: Date; umbralDias?: number; onJustificar?: () => void }) {
  const tiempo = tiempoEnEstado(etapa, ahora);
  if (tiempo === null) return <span className="text-xs text-slate-500">Sin historial de estado</span>;
  const dias = Math.floor(tiempo / 86400000);
  const horas = Math.floor(tiempo / 3600000) % 24;
  const estancada = etapa.estado !== 'done' && tiempo / 86400000 > umbralDias;
  const cuerpo = <>
    <Clock size={ICONO.linea} aria-hidden="true"/>
    {estancada ? `Más de ${umbralDias} días sin cambio` : 'En este estado'} · {dias}d {horas}h
    {etapa.estadoDesde && <time dateTime={etapa.estadoDesde} className="basis-full font-normal text-slate-500">
      Desde {new Date(etapa.estadoDesde).toLocaleString('es-CO')}
    </time>}
  </>;
  // Cuando la etapa alerta por sin-cambio y se puede justificar, el reloj es un
  // botón: al pulsarlo se abre el modal para registrar la justificación, que
  // reinicia el conteo.
  if (estancada && onJustificar) return <button type="button" onClick={onJustificar}
    aria-label={`Justificar sin cambio (${dias} días)`}
    className="inline-flex flex-wrap items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-left text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100">
    {cuerpo}<span className="basis-full font-semibold underline">Justificar y reiniciar conteo</span>
  </button>;
  return <span className={`inline-flex flex-wrap items-center gap-1 text-xs ${estancada ? 'font-medium text-amber-800' : 'text-slate-600'}`}>{cuerpo}</span>;
}

export function FechaEtapa({ creada }: { creada?: string }) {
  const hoy = useAhoraTym();
  if (!creada) return <span className="text-xs text-slate-500">Sin fecha registrada</span>;
  const { fecha, dias } = metadatosFecha(creada, hoy);
  return <span className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-600">
    <time dateTime={creada} className="inline-flex items-center gap-1 whitespace-nowrap" aria-label={`Fecha de creación: ${fecha}`}>
      <Calendar size={ICONO.linea} aria-hidden="true"/>{fecha}
    </time>
    <span aria-label={`${dias} días desde su creación`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
      <Clock size={ICONO.linea} aria-hidden="true"/>{dias}d
    </span>
  </span>;
}

export function DialogoTym({ titulo, onCerrar, children }: {
  titulo: string; onCerrar: () => void; children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const invocador = document.activeElement;
    const seccion = invocador?.closest('section');
    const contenedor = panel.current!;
    const controles = () => Array.from(contenedor.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [contenteditable="true"], [tabindex="0"]',
    ));
    (controles()[0] ?? contenedor).focus();
    const teclado = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { ev.preventDefault(); cerrar.current(); }
      if (ev.key === 'Tab') {
        const lista = controles();
        const primero = lista[0] ?? contenedor;
        const ultimo = lista.at(-1) ?? contenedor;
        if (ev.shiftKey && (document.activeElement === primero || !contenedor.contains(document.activeElement))) {
          ev.preventDefault(); ultimo.focus();
        } else if (!ev.shiftKey && (document.activeElement === ultimo || !contenedor.contains(document.activeElement))) {
          ev.preventDefault(); primero.focus();
        }
      }
    };
    const enfocar = (ev: FocusEvent) => {
      if (ev.target instanceof Node && !contenedor.contains(ev.target)) (controles()[0] ?? contenedor).focus();
    };
    document.addEventListener('keydown', teclado);
    document.addEventListener('focusin', enfocar);
    return () => {
      document.removeEventListener('keydown', teclado);
      document.removeEventListener('focusin', enfocar);
      if (invocador instanceof HTMLElement && invocador.isConnected) invocador.focus();
      else seccion?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    };
  }, []);
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4">
    <div ref={panel} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}
      className="relative grid max-h-[90vh] w-full max-w-2xl gap-4 overflow-y-auto rounded-xl bg-white p-6 text-slate-800 shadow-xl">
      <h2 className="m-0 pr-8 text-sm font-bold text-slate-900">{titulo}</h2>
      {children}
      {/* El botón de cerrar va al final del DOM (aunque se vea arriba a la
          derecha) para no robarse el foco inicial del diálogo. */}
      <button type="button" onClick={onCerrar} aria-label="Cerrar"
        className="absolute right-4 top-4 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
        <X size={16} aria-hidden="true"/>
      </button>
    </div>
  </div>;
}
