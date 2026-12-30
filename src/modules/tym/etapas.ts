import DOMPurify from 'dompurify';
import type { EntregableTym, EtapaTym, SeguimientoSinCambioTym } from './tipos';
import { esVisible, estructuraVisible } from './visibilidad';

export class ErrorOperacionTym extends Error {}

export function fechaLocal(fecha = new Date()): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

/** Lunes a viernes de la semana que contiene `base` (hora local).
 *  La usan el rango del reporte y la columna Finalizadas del tablero: ambos
 *  deben mirar "esta semana" tomando el lunes y el viernes del día de consulta. */
export function semanaLaboral(base = new Date()): { lunes: Date; viernes: Date } {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const desplazamiento = (d.getDay() + 6) % 7;   // 0 si ya es lunes
  const lunes = new Date(d); lunes.setDate(d.getDate() - desplazamiento); lunes.setHours(0, 0, 0, 0);
  const viernes = new Date(lunes); viernes.setDate(lunes.getDate() + 4); viernes.setHours(23, 59, 59, 999);
  return { lunes, viernes };
}

export function fechaValida(fecha: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && Number.isFinite(Date.parse(fecha))
    && new Date(fecha).toISOString().slice(0, 10) === fecha;
}

export function inicioEtapa(etapa: EtapaTym): string {
  return etapa.inicio ?? (etapa.creada ? etapa.creada.length === 10 ? etapa.creada : fechaLocal(new Date(etapa.creada)) : '');
}

export function sanearNombre(html: string): string {
  const limpio = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a'],
    ALLOWED_ATTR: ['href'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  const plantilla = document.createElement('template');
  plantilla.innerHTML = limpio;
  plantilla.content.querySelectorAll('a').forEach(enlace => {
    if (!/^https?:\/\/[^\s<>"]+$/i.test(enlace.getAttribute('href') ?? '')) {
      enlace.replaceWith(...Array.from(enlace.childNodes));
    } else {
      enlace.setAttribute('target', '_blank');
      enlace.setAttribute('rel', 'noopener noreferrer');
    }
  });
  return plantilla.innerHTML;
}

export function textoDeHtml(html: string): string {
  const plantilla = document.createElement('template');
  plantilla.innerHTML = sanearNombre(html);
  plantilla.content.querySelectorAll('p,li,br').forEach(nodo => nodo.append(document.createTextNode('\n')));
  return (plantilla.content.textContent ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function htmlDeTexto(texto: string): string {
  const p = document.createElement('p');
  p.textContent = texto;
  return p.outerHTML;
}

export const incidenciaCompleta = (et: Pick<EtapaTym, 'alerta' | 'tipoIncidencia'>) =>
  !!et.alerta?.trim() && (et.tipoIncidencia === 'alerta' || et.tipoIncidencia === 'bloqueante');

export function datosCierre(etapa: EtapaTym, html: string, hoy = fechaLocal()): EtapaTym {
  const justificacionCierreHtml = sanearNombre(html);
  if (!textoDeHtml(justificacionCierreHtml)) throw new ErrorOperacionTym('Escribe una justificación de finalización con contenido.');
  const inicio = inicioEtapa(etapa);
  if (!fechaValida(inicio)) throw new ErrorOperacionTym('Registra una fecha de inicio válida antes de finalizar la etapa.');
  if (inicio > hoy) throw new ErrorOperacionTym('No se puede finalizar antes de la fecha de inicio de la etapa.');
  return { ...etapa, inicio, estado: 'done', fin: hoy, justificacionCierreHtml };
}

export function errorEtapa(et: EtapaTym): string {
  if (!et.label.trim() || (et.nombreHtml !== undefined && !textoDeHtml(et.nombreHtml))) return 'Escribe un nombre con contenido.';
  if (!et.inicio || !fechaValida(et.inicio)) return 'Selecciona una fecha de inicio válida.';
  if (et.fin && (!fechaValida(et.fin) || et.fin < et.inicio)) return 'La fecha fin debe ser válida y no anterior al inicio.';
  if (et.estado === 'review' && !incidenciaCompleta(et)) return 'En Revisión debes seleccionar Alerta o Bloqueante y escribir una justificación.';
  if (et.estado === 'done') {
    try { datosCierre(et, et.justificacionCierreHtml ?? ''); }
    catch (error) { if (error instanceof ErrorOperacionTym) return error.message; throw error; }
  }
  return '';
}

export function resumenIncidencias(etapas: EtapaTym[]) {
  let alertas = 0, bloqueantes = 0, pendientes = 0;
  for (const etapa of etapas) {
    if (!esVisible(etapa)) continue;
    if (etapa.estado !== 'review') continue;
    if (!incidenciaCompleta(etapa)) pendientes++;
    else if (etapa.tipoIncidencia === 'bloqueante') bloqueantes++;
    else alertas++;
  }
  return { alertas, bloqueantes, pendientes };
}

export function etapasConContexto(entregables: EntregableTym[]) {
  return estructuraVisible(entregables).flatMap(entregable => entregable.activities.flatMap(actividad =>
    (actividad.etapas ?? []).map(etapa => ({ etapa, entregable: entregable.label, actividad: actividad.label }))));
}

/** Fecha (ms) desde la que se cuenta el "sin cambio": el último cambio de estado
 *  o, si es más reciente, la última justificación registrada en el reloj. Así una
 *  justificación reinicia el conteo sin tocar el estado. */
export function desdeSinCambio(etapa: EtapaTym): number | null {
  if (!etapa.estadoDesde) return null;
  let base = Date.parse(etapa.estadoDesde);
  if (!Number.isFinite(base)) return null;
  for (const s of etapa.seguimientos ?? []) {
    const t = Date.parse(s.fecha);
    if (Number.isFinite(t) && t > base) base = t;
  }
  return base;
}

export function tiempoEnEstado(etapa: EtapaTym, ahora: Date): number | null {
  const base = desdeSinCambio(etapa);
  if (base === null) return null;
  const tiempo = ahora.getTime() - base;
  return tiempo >= 0 ? tiempo : null;
}

/** La última justificación de sin-cambio, si la hay. */
export function ultimoSeguimiento(etapa: EtapaTym): SeguimientoSinCambioTym | null {
  const lista = etapa.seguimientos ?? [];
  return lista.length ? lista.reduce((a, b) => (Date.parse(b.fecha) > Date.parse(a.fecha) ? b : a)) : null;
}

export const UMBRAL_ESTANCAMIENTO = 7 * 24 * 60 * 60 * 1000;

export const diasSinCambioValidos = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0;

export function configuracionSeguimiento(valor: unknown) {
  return { dias: diasSinCambioValidos(valor) ? valor : 7, invalida: valor !== undefined && !diasSinCambioValidos(valor) };
}

export function resumenSeguimiento(entregables: EntregableTym[], ahora: Date, dias = 7) {
  const etapas = etapasConContexto(entregables);
  const incidencias = etapas.filter(({ etapa }) => etapa.estado === 'review' && incidenciaCompleta(etapa));
  const abiertas = etapas.filter(({ etapa }) => etapa.estado !== 'done');
  const estancadas = abiertas.filter(({ etapa }) => (tiempoEnEstado(etapa, ahora) ?? 0) / 86400000 > dias)
    .sort((a, b) => tiempoEnEstado(b.etapa, ahora)! - tiempoEnEstado(a.etapa, ahora)!);
  return {
    activos: entregables.filter(e => esVisible(e) && e.estado !== 'done').length,
    bloqueantes: incidencias.filter(({ etapa }) => etapa.tipoIncidencia === 'bloqueante'),
    alertas: incidencias.filter(({ etapa }) => etapa.tipoIncidencia === 'alerta'),
    estancadas,
    pendientes: etapas.filter(({ etapa }) => etapa.estado === 'review' && !incidenciaCompleta(etapa)).length,
    sinHistorial: abiertas.filter(({ etapa }) => tiempoEnEstado(etapa, ahora) === null).length,
  };
}
