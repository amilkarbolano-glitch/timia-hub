// Los links importantes se copian antes que abrirse: el equipo está repartido en
// varias plataformas y el link casi siempre se pega en otra parte. Y un ticket de
// Helix anotado como código (WO, REQ, INC, CRQ, TAS) se convierte en su URL de
// seguimiento en Smart IT. Petición de José, 2 de diciembre de 2026.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  HELIX_BUSQUEDA, codigoHelix, urlHelix, urlDeLink, ticketDeLink, lineaParaPegar, listaParaPegar,
} = await import('../src/lib/links');

let fallas = 0;
const bloque = (titulo: string) => console.log(`\n── ${titulo} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

bloque('El código de Helix se reconoce donde esté escrito');
ok('en el campo de URL', () => assert.equal(codigoHelix('WO0000001234'), 'WO0000001234'));
ok('en el título, en minúsculas, y se devuelve en mayúsculas',
  () => assert.equal(codigoHelix('', 'Pendiente req000000456 de seguridad'), 'REQ000000456'));
ok('en la descripción, cuando el título no lo trae',
  () => assert.equal(codigoHelix(undefined, 'Cambio de malla', 'quedó en CRQ000000987'), 'CRQ000000987'));
ok('gana el primer texto que se pasa, que es el campo de URL',
  () => assert.equal(codigoHelix('INC000000111', 'WO0000002222'), 'INC000000111'));
ok('un Jira no es un ticket de Helix', () => assert.equal(codigoHelix('MIGBD-1234'), null));
ok('ni una versión suelta', () => assert.equal(codigoHelix('v2.0.546'), null));
ok('ni un número de pocos dígitos pegado al prefijo', () => assert.equal(codigoHelix('WO12345'), null));
ok('buscar dos veces seguidas da el mismo resultado: el regex no es global',
  () => assert.equal(codigoHelix('WO0000001234'), codigoHelix('WO0000001234')));

bloque('La URL de seguimiento se arma sobre el buscador de Smart IT');
ok('el código se pega al final, sin separador',
  () => assert.equal(urlHelix('WO0000001234'), HELIX_BUSQUEDA + 'WO0000001234'));
ok('el buscador es el de Helix de BBVA',
  () => assert.ok(HELIX_BUSQUEDA.startsWith('https://itsmhelixbbva-smartit.onbmc.com/smartit/app/search/app/#/search/')));
ok('un código escrito con espacios o en minúsculas se normaliza',
  () => assert.equal(urlHelix(' wo0000001234 '), HELIX_BUSQUEDA + 'WO0000001234'));

bloque('urlDeLink resuelve lo que la persona escribió');
ok('un código suelto en URL se vuelve el enlace de seguimiento',
  () => assert.equal(urlDeLink({ title:'Ampliación de cuota', url:'WO0000001234' }),
                     HELIX_BUSQUEDA + 'WO0000001234'));
ok('un código solo en el título también',
  () => assert.equal(urlDeLink({ title:'REQ000000456 permisos de Athena', url:'' }),
                     HELIX_BUSQUEDA + 'REQ000000456'));
ok('una URL de Helix completa se respeta tal cual: puede traer parámetros que no sabemos rearmar',
  () => assert.equal(urlDeLink({ title:'t', url:HELIX_BUSQUEDA + 'WO0000009999?foo=1' }),
                     HELIX_BUSQUEDA + 'WO0000009999?foo=1'));
ok('una URL normal no se toca',
  () => assert.equal(urlDeLink({ title:'Jira', url:'https://jira.bbva.com/browse/MIGBD-1' }),
                     'https://jira.bbva.com/browse/MIGBD-1'));
ok('una URL sin esquema recibe https://, para que el navegador no la tome como ruta de la app',
  () => assert.equal(urlDeLink({ title:'Timia', url:'timia.ai/gobierno' }), 'https://timia.ai/gobierno'));
ok('una URL normal gana sobre un código mencionado en la descripción',
  () => assert.equal(urlDeLink({ title:'Evidencia', url:'https://sharepoint/doc', descripcion:'del WO0000001234' }),
                     'https://sharepoint/doc'));
ok('sin URL y sin código no se inventa nada',
  () => assert.equal(urlDeLink({ title:'Pendiente', url:'' }), ''));

bloque('El ticket se muestra al lado del nombre');
ok('cuando hay código, se expone para pintarlo',
  () => assert.equal(ticketDeLink({ title:'t', url:'wo0000001234' }), 'WO0000001234'));
ok('cuando no hay, no se pinta nada',
  () => assert.equal(ticketDeLink({ title:'Confluence', url:'https://confluence/x' }), null));

bloque('Lo que se copia sirve para pegar en otra plataforma');
ok('la línea trae nombre y URL separados por guion largo con espacios',
  () => assert.equal(lineaParaPegar({ title:'Ampliación', url:'WO0000001234' }),
                     `Ampliación — ${HELIX_BUSQUEDA}WO0000001234`));
ok('sin nombre queda solo la URL',
  () => assert.equal(lineaParaPegar({ title:'', url:'https://a.b' }), 'https://a.b'));
ok('la lista agrupa por categoría y usa la URL resuelta', () => {
  const texto = listaParaPegar([
    { title:'Ampliación', url:'WO0000001234', category:'Ticket' },
    { title:'Jira', url:'https://jira/x', category:'Jira' },
    { title:'Permisos', url:'REQ000000456', category:'Ticket' },
  ]);
  assert.ok(texto.includes('TICKET\nAmpliación — ' + HELIX_BUSQUEDA + 'WO0000001234'));
  assert.ok(texto.includes('Permisos — ' + HELIX_BUSQUEDA + 'REQ000000456'));
  assert.ok(texto.includes('JIRA\nJira — https://jira/x'));
  assert.equal(texto.split('\n\n').length, 2, 'una categoría por bloque');
});
ok('sin categoría los deja en Otros',
  () => assert.ok(listaParaPegar([{ title:'x', url:'https://a' }]).startsWith('OTROS\n')));

bloque('La sección del plan copia en vez de solo abrir');
const plan = readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8');
const seccion = plan.slice(plan.indexOf('function LinksPlegable('), plan.indexOf('// ─── IssuesPanel'));
ok('cada fila usa la URL resuelta, no el campo crudo', () => {
  assert.ok(seccion.includes('urlDeLink(l)'));
  assert.ok(!seccion.includes('href={l.url}'), 'quedó un href al campo crudo');
});
ok('hay botón de copiar en la fila', () => assert.ok(seccion.includes('<BotonCopiar texto={url}')));
ok('y uno que copia la lista completa de la cabecera',
  () => assert.ok(seccion.includes('listaParaPegar(links)')));
ok('el ticket de Helix se muestra en la fila', () => assert.ok(seccion.includes('ticketDeLink(l)')));

const bitacora = readFileSync('src/components/Bitacora.tsx', 'utf8');
ok('la vista completa de Links también resuelve la URL', () => {
  assert.ok(bitacora.includes('<CopyBtn text={urlDeLink(l)}/>'));
  assert.ok(!bitacora.includes('<CopyBtn text={l.url}/>'), 'quedó copiando el campo crudo');
});

console.log(fallas ? `\n${fallas} fallas` : '\nlinks OK');
process.exit(fallas ? 1 : 0);
