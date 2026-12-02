// Los nombres de entregable salen igual en la imagen del correo y en el PPTX:
// numeral romano delante y caja de frase, porque en la base están escritos de
// cualquier manera. Lo pidió José el 2 de diciembre de 2026, viendo "Componentes
// ADA - Oper Tesorería" en minúsculas al lado de "DOCUMENTACIÓN Y GOBIERNO".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'navigator']) {
  Object.defineProperty(globalThis, k, {
    value: k === 'window' ? dom.window : Reflect.get(dom.window, k), configurable: true, writable: true,
  });
}

const { nombreEntregable } = await import('../src/components/GenerarCorreo');

let fallas = 0;
const bloque = (t: string) => console.log(`\n── ${t} ──`);
const ok = (texto: string, cond: () => void) => {
  try { cond(); console.log(`✓ ${texto}`); }
  catch (e) { fallas++; console.log(`✗ ${texto}\n  ${(e as Error).message.split('\n')[0]}`); }
};

bloque('El numeral romano va siempre delante');
ok('el primero es I', () => assert.ok(nombreEntregable('Documentación', 0).startsWith('I. ')));
ok('el tercero es III', () => assert.ok(nombreEntregable('Documentación', 2).startsWith('III. ')));
ok('el sexto es VI', () => assert.ok(nombreEntregable('Documentación', 5).startsWith('VI. ')));
ok('si el nombre ya traía numeral no se duplica',
  () => assert.equal(nombreEntregable('II. Transmisión de datos', 1), 'II. Transmisión de datos'));
ok('también si venía con paréntesis o guion',
  () => assert.equal(nombreEntregable('IV) Componentes', 3), 'IV. Componentes'));
ok('pasado el duodécimo sigue con el número',
  () => assert.ok(nombreEntregable('Otro', 12).startsWith('13. ')));

bloque('La caja de frase: solo se toca lo que viene todo en mayúsculas');
ok('DOCUMENTACIÓN Y GOBIERNO baja a caja de frase',
  () => assert.equal(nombreEntregable('DOCUMENTACIÓN Y GOBIERNO', 0), 'I. Documentación y gobierno'));
ok('TRANSMISIÓN DE DATOS también',
  () => assert.equal(nombreEntregable('TRANSMISIÓN DE DATOS', 1), 'II. Transmisión de datos'));
ok('lo que ya estaba bien escrito no se toca',
  () => assert.equal(nombreEntregable('Componentes ADA - Oper Tesorería', 2),
                     'III. Componentes ADA - Oper Tesorería'));
ok('una sigla no baja a minúscula',
  () => assert.ok(nombreEntregable('COMPONENTES ADA', 0).includes('ADA')));
ok('un nombre propio recupera su inicial',
  () => assert.equal(nombreEntregable('AJUSTE DE PROCESAMIENTOS DYNAMIC', 4),
                     'V. Ajuste de procesamientos Dynamic'));
ok('un acento que nunca se escribió no se inventa',
  () => assert.equal(nombreEntregable('VALIDACION DE DATOS', 3), 'IV. Validacion de datos'));

bloque('Los dos sitios usan el mismo nombre');
const gc = readFileSync('src/components/GenerarCorreo.tsx', 'utf8');
ok('la imagen del correo lo usa', () => {
  const lienzo = gc.slice(gc.indexOf("ctx.fillText('Entregable / Bloque'"), gc.indexOf("ctx.fillText('Equipo'"));
  assert.ok(lienzo.includes('nombreEntregable(f.label, i)'));
  assert.ok(!/enLineas\(ctx, f\.label/.test(lienzo), 'volvió a pintar la etiqueta cruda');
});
ok('el PPTX lo usa', () => assert.ok(gc.includes('nombreEntregable(f.label, i)')));

console.log(fallas ? `\n${fallas} fallas` : '\nnombres OK');
process.exit(fallas ? 1 : 0);
