/**
 * Links importantes: resolver la URL que de verdad sirve para compartir.
 *
 * El equipo está repartido en varias plataformas (Teams, correo, WhatsApp), así
 * que casi siempre el link no se abre: se copia y se pega en otra parte. Por eso
 * la sección de links deja copiar antes que abrir, y por eso aquí vive la lógica
 * de armar la URL buena a partir de lo que haya escrito la persona.
 *
 * Caso concreto que pidió José el 2 de diciembre: los tickets de Helix. La gente
 * anota "WO0000001234" o "REQ000000456" en el título, en la descripción o en el
 * campo de URL, y eso no es un enlace: hay que colgarlo del buscador de Smart IT.
 */

/** Buscador de Smart IT. El código del ticket se pega al final, sin separador. */
export const HELIX_BUSQUEDA =
  'https://itsmhelixbbva-smartit.onbmc.com/smartit/app/search/app/#/search/';

/**
 * Códigos de Helix. Son los prefijos de BMC: WO (work order), REQ (requerimiento),
 * INC (incidente), CRQ (cambio) y TAS (tarea). El número va con ceros a la
 * izquierda y suele traer 9 o más dígitos, pero no exigimos la longitud exacta
 * porque cada instancia la configura a su manera; con 6 dígitos ya no se confunde
 * con un Jira (`MIGBD-123`) ni con una versión.
 *
 * Sin la bandera global a propósito: `exec` sobre un regex global mueve su
 * lastIndex y la siguiente búsqueda arrancaría desde donde quedó la anterior.
 */
const CODIGO_HELIX = /\b(WO|REQ|INC|CRQ|TAS)[0-9]{6,}\b/i;

/** Dominio de Helix, para reconocer una URL que ya apunta allá. */
const DOMINIO_HELIX = /itsmhelixbbva-smartit\.onbmc\.com/i;

/** Lo que necesitamos de un link para resolverlo; sirve para los dos modelos. */
export interface LinkResoluble {
  title?: string;
  url?: string;
  descripcion?: string;
  category?: string;
}

/**
 * Busca un código de Helix en los textos que se le pasen, en orden, y devuelve
 * el primero que encuentre en mayúsculas. `null` si no hay ninguno.
 */
export function codigoHelix(...textos: (string | undefined)[]): string | null {
  for (const texto of textos) {
    const hallado = texto ? CODIGO_HELIX.exec(texto) : null;
    if (hallado) return hallado[0].toUpperCase();
  }
  return null;
}

/** Arma la URL de seguimiento de un ticket de Helix. */
export function urlHelix(codigo: string): string {
  return HELIX_BUSQUEDA + codigo.trim().toUpperCase();
}

/** `true` si el texto ya es una URL que podemos abrir tal cual. */
function esUrl(texto: string): boolean {
  return /^(https?:)?\/\//i.test(texto.trim());
}

/**
 * La URL que hay que copiar y abrir para un link.
 *
 * Reglas, en este orden:
 *  1. Si el campo URL ya apunta a Helix, se respeta: alguien pegó el enlace
 *     completo y puede traer parámetros que no sabemos reconstruir.
 *  2. Si hay un código de Helix (en la URL, el título o la descripción) y lo que
 *     está en URL no es una URL, se arma el buscador de Smart IT.
 *  3. Si no, se devuelve la URL tal como está, con `https://` por delante cuando
 *     la escribieron sin esquema (`timia.ai/algo`), porque sin esquema el
 *     navegador la toma como ruta relativa de la propia app.
 */
export function urlDeLink(l: LinkResoluble): string {
  const crudo = (l.url ?? '').trim();
  if (crudo && DOMINIO_HELIX.test(crudo)) return crudo;

  const codigo = codigoHelix(crudo, l.title, l.descripcion);
  if (codigo && !esUrl(crudo)) return urlHelix(codigo);

  if (!crudo) return '';
  return esUrl(crudo) ? crudo : 'https://' + crudo;
}

/**
 * El ticket de Helix de un link, si lo tiene. Se usa para mostrar el código al
 * lado del nombre: puesto a copiar y pegar en otra herramienta, el código
 * identifica el ticket mejor que una URL larguísima con `#/search/`.
 */
export function ticketDeLink(l: LinkResoluble): string | null {
  const crudo = (l.url ?? '').trim();
  return codigoHelix(crudo, l.title, l.descripcion);
}

/**
 * Una línea lista para pegar en un chat: `Nombre — URL`. El guion largo va con
 * espacios para que ninguna plataforma lo pegue al final de la URL y rompa el
 * enlace al autodetectarlo.
 */
export function lineaParaPegar(l: LinkResoluble): string {
  const url = urlDeLink(l);
  const nombre = (l.title ?? '').trim();
  if (!nombre) return url;
  return url ? `${nombre} — ${url}` : nombre;
}

/** La lista completa en texto plano, agrupada por categoría, para pegar de una. */
export function listaParaPegar(links: LinkResoluble[]): string {
  const porCategoria = new Map<string, LinkResoluble[]>();
  for (const l of links) {
    const cat = l.category || 'Otros';
    porCategoria.set(cat, [...(porCategoria.get(cat) ?? []), l]);
  }
  return Array.from(porCategoria.entries())
    .map(([cat, ls]) => [cat.toUpperCase(), ...ls.map(lineaParaPegar)].join('\n'))
    .join('\n\n');
}
