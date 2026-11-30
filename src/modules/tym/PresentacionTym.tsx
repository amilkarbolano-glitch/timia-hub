import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { urlSegura } from '../../lib/markdownMini';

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

export function FechaEtapa({ creada }: { creada?: string }) {
  const [hoy, setHoy] = useState(() => new Date());
  useEffect(() => {
    if (!creada) return;
    const refrescar = () => setHoy(new Date());
    const timer = window.setInterval(refrescar, 60000);
    window.addEventListener('focus', refrescar);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refrescar); };
  }, [creada]);
  if (!creada) return <span className="text-xs text-slate-500">Sin fecha registrada</span>;
  const { fecha, dias } = metadatosFecha(creada, hoy);
  return <span className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-600">
    <time dateTime={creada} className="inline-flex items-center gap-1 whitespace-nowrap" aria-label={`Fecha de creación: ${fecha}`}>
      <Calendar size={13} aria-hidden="true"/>{fecha}
    </time>
    <span aria-label={`${dias} días desde su creación`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-amber-900">
      <Clock size={13} aria-hidden="true"/>{dias}d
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
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]',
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
      className="grid max-h-[90vh] w-full max-w-lg gap-4 overflow-y-auto rounded-xl bg-white p-6 text-slate-800 shadow-xl">
      <h2 className="m-0 text-lg font-bold">{titulo}</h2>
      {children}
    </div>
  </div>;
}
