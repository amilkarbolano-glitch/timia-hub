import DOMPurify from 'dompurify';
import type { AdminUser } from '../../lib/adminStore';
import { incidenciaCompleta, sanearNombre, textoDeHtml } from './etapas';
import { errorRangoReporte, seleccionarEtapasReporte } from './reporteTym';
import type { EntregableTym, EtapaTym } from './tipos';

export const errorRangoCorreo = errorRangoReporte;

export function seleccionarCorreoTym(entregables: EntregableTym[], equipo: AdminUser[], personaId: string | null, desde: string, hasta: string) {
  const seleccion = seleccionarEtapasReporte(entregables, equipo, personaId, desde, hasta, true);
  const revisionesIncompletas = seleccion.entregables.flatMap(e => e.activities).flatMap(a => a.etapas ?? [])
    .filter(et => et.estado === 'review' && !incidenciaCompleta(et)).length;
  return { ...seleccion, revisionesIncompletas };
}

export type SeleccionCorreoTym = ReturnType<typeof seleccionarCorreoTym>;

const escapar = (texto: string) => {
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
};
const nombre = (et: EtapaTym) => et.nombreHtml === undefined ? escapar(et.label) : sanearNombre(et.nombreHtml);
const cierre = (et: EtapaTym) => et.estado === 'done'
  ? `<div><strong>Justificación de finalización:</strong> ${et.justificacionCierreHtml && textoDeHtml(et.justificacionCierreHtml)
    ? sanearNombre(et.justificacionCierreHtml) : 'Cierre anterior sin justificación registrada.'}</div>` : '';
const tipoActivo = (et: EtapaTym, tipo: 'alerta' | 'bloqueante') =>
  et.estado === 'review' && incidenciaCompleta(et) && et.tipoIncidencia === tipo;

export function sanearCorreoTym(html: string): string {
  const limpio = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['div', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a', 'hr', 'span'],
    ALLOWED_ATTR: ['href', 'data-subtarea'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
  });
  const contenedor = document.createElement('div');
  contenedor.innerHTML = limpio;
  contenedor.querySelectorAll('a').forEach(a => {
    if (!/^https?:\/\/[^\s<>"]+$/i.test(a.getAttribute('href') ?? '')) a.replaceWith(...Array.from(a.childNodes));
    else { a.setAttribute('rel', 'noopener noreferrer'); a.setAttribute('target', '_blank'); }
  });
  contenedor.querySelectorAll<HTMLElement>('*').forEach(el => {
    el.style.color = '#000';
    el.style.background = 'transparent';
    el.style.fontFamily = 'Inter, sans-serif';
    el.style.fontSize = '0.82rem';
    el.style.lineHeight = '1.5';
    if (el.matches('ul,ol')) { el.style.paddingLeft = '24px'; el.style.margin = '4px 0'; }
    if (el.matches('ul')) el.style.listStyleType = 'disc';
    if (el.matches('ol')) el.style.listStyleType = 'decimal';
    if (el.matches('strong,b')) el.style.fontWeight = '700';
    if (el.matches('em,i')) el.style.fontStyle = 'italic';
    if (el.hasAttribute('data-subtarea')) el.style.fontWeight = '600';
    if (el.matches('p')) { el.style.margin = '8px 0'; if (el.closest('li')) { el.style.display = 'inline'; el.style.margin = '0'; } }
    if (el.matches('hr')) { el.style.border = '0'; el.style.borderTop = '1px solid #000'; el.style.margin = '16px 0'; }
  });
  return contenedor.innerHTML;
}

export function generarCorreoTym(seleccion: SeleccionCorreoTym, contexto: { proyecto: string; colaborador: string; desde: string; hasta: string }): string {
  const porIntegrante = (render: (entregables: EntregableTym[]) => string) => seleccion.grupos.map(g => {
    const contenido = render(g.entregables);
    return contenido ? `${seleccion.panorama ? `<p><strong>Desarrollador: ${escapar(g.persona.name)}</strong></p>` : ''}${contenido}` : '';
  }).join('');
  const consolidado = (entregables: EntregableTym[], tipo: 'alerta' | 'bloqueante') => {
    const ramas = entregables.map(e => {
      const actividades = e.activities.map(a => {
        const etapas = (a.etapas ?? []).filter(et => tipoActivo(et, tipo));
        return etapas.length ? `<li><em>${escapar(a.label)}</em><ul>${etapas.map(et =>
          `<li>${nombre(et)}<ul><li>${escapar(et.alerta!)}</li></ul></li>`).join('')}</ul></li>` : '';
      }).join('');
      return actividades ? `<li><strong>${escapar(e.label)}</strong><ul>${actividades}</ul></li>` : '';
    }).join('');
    return ramas ? `<ul>${ramas}</ul>` : '';
  };
  const ejecutivos = porIntegrante(entregables => entregables.map(e => {
    const etapas = e.activities.flatMap(a => a.etapas ?? []);
    const iconos = `${etapas.some(et => tipoActivo(et, 'alerta')) ? ' ⚠️' : ''}${etapas.some(et => tipoActivo(et, 'bloqueante')) ? ' 🔴' : ''}`;
    return `<p><strong>${escapar(e.label)}${iconos}</strong></p><ul>${e.activities.map(a =>
      `<li><span data-subtarea="true">${escapar(a.label)}</span><ul>${(a.etapas ?? []).map(et =>
        `<li>${nombre(et)}${et.estado === 'review' ? ' <strong>[Detenido]</strong>' : et.estado === 'done' ? ' <strong>[Completado]</strong>' : ''}${cierre(et)}</li>`
      ).join('')}</ul></li>`).join('')}</ul>`;
  }).join(''));
  return sanearCorreoTym(`
    <p><strong>${escapar(contexto.proyecto)}</strong></p>
    <p>Colaborador: ${escapar(contexto.colaborador)}<br>Período: ${escapar(contexto.desde)} — ${escapar(contexto.hasta)}</p>
    <p>Estado actual de etapas sin fecha fin o con fecha fin dentro del período, incluidos ambos extremos; no reconstruye estados históricos.</p>
    ${seleccion.revisionesIncompletas ? `<p>Revisiones pendientes de completar: ${seleccion.revisionesIncompletas}. No se clasifican como alertas o bloqueantes.</p>` : ''}
    <p><strong>Avances Ejecutivos</strong></p>
    ${ejecutivos || '<p>No hay etapas que cumplan los criterios del reporte.</p>'}
    <hr>
    <p><strong>⚠️ Alertas</strong></p>${porIntegrante(entregables => consolidado(entregables, 'alerta')) || '<p>No se reportan alertas.</p>'}
    <p><strong>🔴 Bloqueantes</strong></p>${porIntegrante(entregables => consolidado(entregables, 'bloqueante')) || '<p>No se reportan bloqueantes.</p>'}
  `);
}
