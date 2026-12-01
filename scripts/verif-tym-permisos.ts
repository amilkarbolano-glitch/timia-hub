// Los permisos de T&M.
//
// El módulo no tenía ninguno: quien entraba podía todo —mover el avance de
// cualquiera, reasignar y leer el historial del equipo—. Son cuatro
// decisiones distintas y confundirlas obliga a dar de más.
//
// Lo que más se comprueba aquí es que el front y el servidor pidan lo mismo:
// si la vista enseña un control que el servidor va a rechazar, la persona
// escribe, guarda y se come un 403 sin entender por qué.

import { readFileSync } from 'node:fs';
import { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } from '../src/lib/permissions';

let f = 0;
const ok = (c: boolean, s: string) => { if (!c) f++; console.log(`${c ? '✓' : '✗'} ${s}`); };
const ids = PERMISSIONS.map(p => p.id);
const LOS_CUATRO = ['tym.view', 'tym.reassign', 'tym.create_for_others', 'tym.history_all'];

console.log('── Están en el catálogo ──');
for (const p of [...LOS_CUATRO, 'tym.edit_own']) {
  ok(ids.includes(p), `${p} se puede conceder desde Admin`);
}

console.log('\n── Quién los tiene ──');
const dev = DEFAULT_ROLE_PERMISSIONS.developer;
const tl = DEFAULT_ROLE_PERMISSIONS.tech_lead;
ok(dev.includes('tym.view'), 'el desarrollador entra al módulo');
ok(dev.includes('tym.edit_own'), 'y registra lo suyo');
for (const p of ['tym.reassign', 'tym.create_for_others', 'tym.history_all']) {
  ok(!dev.includes(p), `pero no ${p}: eso es de quien lleva el proyecto`);
}
for (const p of [...LOS_CUATRO, 'tym.edit_own']) ok(tl.includes(p), `el líder técnico sí tiene ${p}`);

console.log('\n── El front y el servidor piden lo mismo ──');
const api = readFileSync('../timia-hub-api/app/permissions.py', 'utf8');
for (const p of [...LOS_CUATRO, 'tym.edit_own']) {
  ok(api.includes(`"${p}"`), `${p} existe también en el servidor`);
}
ok(/"timia_tym_planes":\s*\{"perm": "tym\.edit_own"/.test(api),
   'y escribir el plan de T&M pide tym.edit_own, no el permiso del plan de los cerrados');

console.log('\n── La vista los aplica ──');
const vista = readFileSync('src/modules/tym/ProyectoTym.tsx', 'utf8');
const panel = readFileSync('src/modules/tym/PanelAvance.tsx', 'utf8');
ok(/canInProject\(user, 'tym\.view'/.test(vista), 'sin tym.view no se entra');
ok(/canInProject\(user, 'tym\.reassign'/.test(vista), 'reasignar se consulta');
ok(/canInProject\(user, 'tym\.create_for_others'/.test(vista), 'crear a nombre de otro, también');
ok(/canInProject\(user, 'tym\.history_all'/.test(vista), 'y ver el historial ajeno');
ok(/puedeVerTodoElHistorial \? todos : todos\.filter/.test(panel),
   'sin ese permiso el historial se recorta a lo propio, no se oculta entero');
ok(/puedeAvanzar=\{\(puedeEditarSuyo && \(!t\.responsable \|\| t\.responsable === yo\)\) \|\| puedeReasignar\}/.test(vista),
   'lo propio lo mueve su dueño; lo ajeno, solo quien puede reasignar');
ok(/!t\.responsable \|\| /.test(vista),
   'y una tarea sin responsable la puede tomar cualquiera: si no, nadie podría empezarla');
ok(/puedeCrearAOtros \? t : \{ \.\.\.t, responsable: yo \}/.test(vista),
   'quien no puede crear a nombre de otro, crea a su nombre');

console.log('\n── Texto con formato ──');
const rico = readFileSync('src/modules/tym/TextoRico.tsx', 'utf8');
ok(/from '\.\.\/\.\.\/lib\/markdownMini'/.test(rico),
   'usa el markdown del repo, que escapa antes de pintar, en vez de meter HTML del usuario');
ok(!/innerHTML: *valor|__html: *\{? *valor/.test(rico),
   'y nunca pinta lo escrito sin pasarlo por ahí');
ok(/descripcion/.test(panel) && /TextoRico/.test(panel),
   'la descripción del entregable admite formato');
ok(/VistaTextoRico texto=\{h\.nota\}/.test(panel),
   'y el comentario del historial se pinta con formato, no en crudo');

console.log('\n── Responsable del banco ──');
const tipos = readFileSync('src/modules/tym/tipos.ts', 'utf8');
ok(/responsableBanco\?: string/.test(tipos), 'el entregable guarda quién responde en BBVA');
ok(/Texto libre a propósito/.test(tipos), 'y está escrito por qué es texto libre');
ok(/id="tym-resp-banco"/.test(panel), 'se puede escribir desde el panel');
ok(/disabled=\{!puedeReasignar\}/.test(panel.slice(panel.indexOf('tym-resp-banco') - 400, panel.indexOf('tym-resp-banco') + 400)),
   'y cambiarlo pide el mismo permiso que reasignar: es parte de la asignación');
ok(/Resp\. banco/.test(vista), 'y se ve en la tabla sin abrir la tarea');

console.log(f ? `\n✗ ${f} fallo(s)` : '\npermisos T&M OK');
process.exit(f ? 1 : 0);
