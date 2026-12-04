import DOMPurify from 'dompurify';
import type { AdminUser } from '../../lib/adminStore';
import { incidenciaCompleta, sanearNombre } from './etapas';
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

/** Una URL http(s) suelta dentro de un texto. La puntuación final se deja fuera
 *  del enlace: en "mira https://x.com/a, gracias" la coma no es parte de la URL. */
const URL_SUELTA = /https?:\/\/[^\s<>"']+/gi;
/** Sin la bandera global, a propósito: `test` sobre un regex global mueve su
 *  lastIndex y el siguiente texto empezaría a buscar desde donde quedó. */
const TIENE_URL = /https?:\/\/[^\s<>"']+/i;
const RECORTE_FINAL = /[.,;:!?)\]}>'"]+$/;

/** Convierte el texto que escribió una persona en HTML para el correo: escapa
 *  TODO y después enlaza las URLs que haya escrito.
 *
 *  Acordado con Omar por correo el 2 de diciembre: pidió que un enlace escrito en
 *  el avance llegue clickeable al correo. Se hace así, y no renderizando el HTML
 *  del campo, porque ese texto lo escribe cualquier integrante y el correo sale
 *  firmado por nosotros hacia los buzones del equipo y del cliente: renderizar su
 *  HTML sin escapar sería inyección en el buzón de quien lo abre. Escapando
 *  primero, lo único que puede producir el usuario es un enlace http(s).
 *  `anclaSegura` construye el <a> con el DOM, nunca pegando cadenas. */
function anclaSegura(url: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('rel', 'noopener noreferrer');
  a.setAttribute('target', '_blank');
  a.textContent = url;
  return a;
}

export function autoenlazarTexto(texto: string): string {
  const contenedor = document.createElement('div');
  let desde = 0;
  for (const encontrado of texto.matchAll(URL_SUELTA)) {
    const bruta = encontrado[0];
    const url = bruta.replace(RECORTE_FINAL, '');
    if (!url) continue;
    const inicio = encontrado.index!;
    contenedor.append(document.createTextNode(texto.slice(desde, inicio)));
    contenedor.append(anclaSegura(url));
    desde = inicio + url.length;
  }
  contenedor.append(document.createTextNode(texto.slice(desde)));
  return contenedor.innerHTML;
}

/** Lo mismo, sobre un HTML ya saneado: enlaza las URLs sueltas que quedaron como
 *  texto, sin tocar los enlaces que ya existen ni volver a enlazar su contenido. */
export function autoenlazarHtml(htmlSaneado: string): string {
  const contenedor = document.createElement('div');
  contenedor.innerHTML = htmlSaneado;
  // Recorrido propio en vez de TreeWalker: `NodeFilter` no es global en el jsdom
  // de los scripts de verificación y el recorrido se caía antes de enlazar nada.
  const textos: Text[] = [];
  const recoger = (nodo: Node) => {
    for (const hijo of Array.from(nodo.childNodes)) {
      if (hijo.nodeType === 3) textos.push(hijo as Text);
      else if (hijo.nodeType === 1 && (hijo as Element).tagName !== 'A') recoger(hijo);
    }
  };
  recoger(contenedor);
  for (const nodo of textos) {
    const texto = nodo.nodeValue ?? '';
    if (!TIENE_URL.test(texto)) continue;
    const piezas = document.createDocumentFragment();
    let desde = 0;
    for (const encontrado of texto.matchAll(URL_SUELTA)) {
      const url = encontrado[0].replace(RECORTE_FINAL, '');
      if (!url) continue;
      const inicio = encontrado.index!;
      piezas.append(document.createTextNode(texto.slice(desde, inicio)));
      piezas.append(anclaSegura(url));
      desde = inicio + url.length;
    }
    piezas.append(document.createTextNode(texto.slice(desde)));
    nodo.replaceWith(piezas);
  }
  return contenedor.innerHTML;
}

const nombre = (et: EtapaTym) => et.nombreHtml === undefined
  ? autoenlazarTexto(et.label) : autoenlazarHtml(sanearNombre(et.nombreHtml));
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
          `<li>${nombre(et)}<ul><li>${autoenlazarTexto(et.alerta!)}</li></ul></li>`).join('')}</ul></li>` : '';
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
        // La justificación de finalización NO va en el correo: es de uso interno,
        // pedido por Omar por correo el 2 de diciembre. Se sigue viendo en la
        // aplicación (EvidenciaCierre, en Reporte Histórico y en el detalle).
        `<li>${nombre(et)}${et.estado === 'review' ? ' <strong>[Detenido]</strong>' : et.estado === 'done' ? ' <strong>[Completado]</strong>' : ''}</li>`
      ).join('')}</ul></li>`).join('')}</ul>`;
  }).join(''));
  return sanearCorreoTym(`
    ${ejecutivos || '<p>No hay etapas que cumplan los criterios del reporte.</p>'}
    ${seleccion.revisionesIncompletas ? `<p>Revisiones pendientes de completar: ${seleccion.revisionesIncompletas}. No se clasifican como alertas o bloqueantes.</p>` : ''}
    <hr>
    <p><strong>⚠️ Alertas</strong></p>${porIntegrante(entregables => consolidado(entregables, 'alerta')) || '<p>No se reportan alertas.</p>'}
    <p><strong>🔴 Bloqueantes</strong></p>${porIntegrante(entregables => consolidado(entregables, 'bloqueante')) || '<p>No se reportan bloqueantes.</p>'}
  `);
}
