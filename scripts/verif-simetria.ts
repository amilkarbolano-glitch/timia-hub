// ─── Simetría visual entre módulos ───────────────────────────────────────────
//
// Lo que pidió Omar el 3 de diciembre: que T&M no se vea como otro producto al
// lado de Plan de Trabajo y del Tablero. La parte que se puede comprobar sola
// es que nadie vuelva a escribir los valores a mano en vez de importarlos de
// lib/ui, que es como se desalineó la primera vez.
//
// No valida que algo se vea bonito: valida que no haya dos fuentes de verdad.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const TYM = 'src/modules/tym';
const UI = 'src/lib/ui.ts';

let fallos = 0;
const mal = (msg: string) => { console.error(`  ✗ ${msg}`); fallos++; };
const bien = (msg: string) => console.log(`  ✓ ${msg}`);

const leer = (p: string) => readFileSync(p, 'utf8');
const archivosTym = readdirSync(TYM)
  .filter(f => f.endsWith('.tsx') || f.endsWith('.ts'))
  .map(f => ({ nombre: f, texto: leer(join(TYM, f)) }));

// ── 1. La paleta vive en un solo sitio ───────────────────────────────────────
console.log('\nPaleta de estado');
{
  const ui = leer(UI);
  for (const clave of ['neutro', 'curso', 'espera', 'hecho', 'alerta', 'bloqueo']) {
    if (!ui.includes(`${clave}:`)) mal(`lib/ui no declara el estado "${clave}"`);
  }
  if (fallos === 0) bien('lib/ui declara los seis estados');

  // Los hex de la paleta no se repiten a mano en los módulos: si alguien
  // necesita el color, lo importa.
  const HEX_PALETA = ['#eff6ff', '#fffbeb', '#ecfdf5', '#fef2f2', '#f1f5f9'];
  const culpables = archivosTym.filter(a =>
    a.nombre !== 'tipos.ts' && HEX_PALETA.some(h => a.texto.includes(h)));
  if (culpables.length) {
    mal(`estos escriben un color de estado a mano en vez de usar lib/ui: ${culpables.map(c => c.nombre).join(', ')}`);
  } else {
    bien('ningún componente de T&M repite un color de estado a mano');
  }

  // El ámbar de las alertas del Plan tiene que ser el mismo que el de T&M.
  const plan = leer('src/components/PlanDeTrabajo.tsx');
  if (plan.includes("bg:'#fef9c3'") || plan.includes("tc:'#a16207'")) {
    mal('PlanDeTrabajo conserva su ámbar propio en ISSUE_STYLE');
  } else if (!plan.includes('ESTADO_UI.alerta')) {
    mal('PlanDeTrabajo no toma el color de alerta de la paleta común');
  } else {
    bien('las alertas del Plan usan la paleta común');
  }
}

// ── 2. Una sola escala de títulos ────────────────────────────────────────────
// El h1 de la plataforma es 22/500 (panel de PM). T&M llegó a tener 32, 28, 26
// y 24, casi todos en peso 900.
console.log('\nJerarquía de títulos');
{
  const grandes = /fontSize: ?(2[3-9]|[3-9][0-9])\b/;
  const pesados = /fontWeight: ?900\b/;
  const culpables = archivosTym.filter(a => grandes.test(a.texto) || pesados.test(a.texto));
  if (culpables.length) {
    mal(`títulos fuera de escala en: ${culpables.map(c => c.nombre).join(', ')}`);
  } else {
    bien('ningún título de T&M se sale de la escala de la plataforma');
  }

  const conH1 = archivosTym.filter(a => a.texto.includes('<h1'));
  const sinToken = conH1.filter(a => !a.texto.includes('TITULO_PAGINA'));
  if (sinToken.length) {
    mal(`h1 sin TITULO_PAGINA en: ${sinToken.map(c => c.nombre).join(', ')}`);
  } else {
    bien(`los ${conH1.length} archivos con h1 usan TITULO_PAGINA`);
  }
}

// ── 3. Tarjetas y botones ────────────────────────────────────────────────────
console.log('\nTarjetas y botones');
{
  const radios = archivosTym.filter(a => /borderRadius: ?(1[4-9]|[2-9][0-9])\b/.test(a.texto));
  if (radios.length) {
    mal(`radio de tarjeta fuera del token en: ${radios.map(c => c.nombre).join(', ')}`);
  } else {
    bien('todas las tarjetas usan el radio de la plataforma');
  }

  // El rojo de la marca solo puede salir del botón primario o de una barra de
  // avance; un botón suelto con ese fondo se desalinea al primer retoque.
  const rojos = archivosTym.filter(a =>
    a.texto.includes("background: '#dc2626'") && !a.texto.includes('BOTON_PRIMARIO'));
  if (rojos.length) {
    mal(`botón rojo escrito a mano en: ${rojos.map(c => c.nombre).join(', ')}`);
  } else {
    bien('el rojo de acción sale del token en todos lados');
  }
}

// ── 4. Estados vacíos ────────────────────────────────────────────────────────
// Un vacío sin recuadro ni salida deja al usuario sin saber si está roto.
console.log('\nEstados vacíos');
{
  // Un "Cargando…" no es un estado vacío: dura un instante y no necesita
  // recuadro ni salida. Lo que se exige aquí es lo que se queda en pantalla.
  const sueltos = archivosTym.filter(a =>
    /<p role="status">(?!Cargando)[^<]/.test(a.texto.replace(/\s+/g, ' ')));
  if (sueltos.length) {
    mal(`estado vacío sin estilo en: ${sueltos.map(c => c.nombre).join(', ')}`);
  } else {
    bien('los estados vacíos usan el patrón común');
  }

  const dashed = archivosTym.filter(a =>
    a.texto.includes('border-dashed') && !a.texto.includes('CLASES_VACIO'));
  if (dashed.length) {
    mal(`recuadro punteado a mano en: ${dashed.map(c => c.nombre).join(', ')}`);
  } else {
    bien('ningún recuadro punteado se escribe a mano');
  }
}

// ── 5. Iconos ────────────────────────────────────────────────────────────────
console.log('\nIconografía');
{
  const tallas = new Set<string>();
  for (const a of archivosTym) {
    for (const m of a.texto.matchAll(/size=\{(\d+)\}/g)) tallas.add(m[1]);
  }
  const permitidas = new Set(['14', '16', '20']);
  const fuera = [...tallas].filter(t => !permitidas.has(t));
  if (fuera.length) {
    mal(`tamaños de icono fuera de los tres permitidos (14/16/20): ${fuera.sort().join(', ')}`);
  } else {
    bien(`solo se usan los tamaños permitidos (${[...tallas].sort().join(', ') || 'ninguno'})`);
  }
}

console.log(fallos ? `\n${fallos} fallo(s) de simetría\n` : '\nSimetría visual: todo en orden\n');
process.exit(fallos ? 1 : 0);
