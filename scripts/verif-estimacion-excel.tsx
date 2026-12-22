/**
 * La estimación se exporta a Excel con las cuentas vivas.
 *
 * No basta con que el archivo abra: lo que se promete es que las fórmulas
 * estén dentro y den el mismo número que la pantalla. Si salieran valores
 * cocinados, mover una casilla en Excel no cambiaría nada y el archivo sería
 * una foto, que es justo lo que se quería dejar atrás.
 *
 * Se comprueba la forma, las referencias y —si hay LibreOffice a mano— que las
 * fórmulas *evalúen* al número correcto. Donde no lo haya, ese último tramo se
 * salta en vez de romper: una comprobación que exige herramientas que CI no
 * tiene se acaba desactivando entera, y entonces no queda ninguna.
 */
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { construirLibro, nombreArchivo } from '../src/lib/estimacionExcel';
import type { PlanConfig, AdminProject } from '../src/lib/adminStore';

const CFG = {
  projectId: 'MIGBD', cronoName: 'SDATOOL-58', totalWeeks: 4,
  weekLabels: ['S1', 'S2', 'S3', 'S4'],
  entregables: [
    { id: 'e1', label: 'I. Documentación y gobierno', activities: [
      { id: 'a1', label: 'Análisis y resolución de dudas', resp: 'timia', startWeek: 1, endWeek: 2 },
      { id: 'a2', label: 'Diccionarios técnicos',        resp: 'bbva',  startWeek: 2, endWeek: 2 },
    ] },
    { id: 'e2', label: 'II. Componentes ADA', activities: [
      // Tramo discontinuo: es el caso que el Excel del PM sí permitía.
      { id: 'a3', label: 'Inicialización en Nebula', resp: 'timia', startWeek: 1, endWeek: 1, weeks: [1, 4] },
    ] },
  ],
} as unknown as PlanConfig;

const PROY = { id: 'MIGBD', name: 'Migración BD a ADA', sda: 'SDATOOL-54364' } as AdminProject;

const wb = construirLibro(CFG, PROY);
assert.deepEqual(wb.SheetNames, ['Plan de trabajo', 'Resumen']);

const ws = wb.Sheets['Plan de trabajo'];
const celdas = Object.keys(ws).filter(k => !k.startsWith('!'));
const conFormula = celdas.filter(k => (ws[k] as XLSX.CellObject).f);
assert.ok(conFormula.length > 10, `se esperaban fórmulas y solo hay ${conFormula.length}`);

// El rango tiene que cubrir la última columna de semanas: lo que queda fuera
// de `!ref` se descarta al escribir y la fórmula se pierde sin avisar.
const ref = XLSX.utils.decode_range(ws['!ref']!);
assert.equal(ref.e.c, 3 + CFG.totalWeeks - 1, '!ref no llega a la última semana');

const texto = (k: string) => String((ws[k] as XLSX.CellObject | undefined)?.v ?? '');
const filaDe = (etiqueta: string) => {
  for (let r = 0; r <= ref.e.r; r++) if (texto(XLSX.utils.encode_cell({ r, c: 0 })).trim() === etiqueta) return r;
  return -1;
};

for (const fila of ['Casillas de la fase', 'Factor estático', 'Total semana', 'T (fase)']) {
  assert.ok(filaDe(fila) >= 0, `falta la fila «${fila}» del Excel del PM`);
}
for (const fila of ['Casillas del plan', 'Factor global', 'Consolidado']) {
  assert.ok(filaDe(fila) >= 0, `falta la fila «${fila}»`);
}

// El factor es una fórmula, no el número ya resuelto.
const fFactor = (ws[XLSX.utils.encode_cell({ r: filaDe('Factor estático'), c: 2 })] as XLSX.CellObject).f;
assert.ok(/100\//.test(String(fFactor)), `el factor debería calcularse en la hoja: ${fFactor}`);

// Y protege de la fase vacía, que en el Excel a mano daba #¡DIV/0!
assert.ok(/^IF\(/.test(String(fFactor)), 'el factor debe evitar la división por cero');

// El nombre del archivo lleva el SDA delante, como las plantillas del equipo.
assert.ok(nombreArchivo(CFG, PROY).startsWith('SDATOOL-54364_'), nombreArchivo(CFG, PROY));

XLSX.writeFile(wb, '/tmp/estimacion-prueba.xlsx');

// ── Que además den el número correcto ───────────────────────────────────────
// Con estas marcas: fase I son 3 casillas (factor 33,33) y fase II son 2 con
// tramo discontinuo (factor 50); el plan son 5, factor global 20. Las dos
// fases tienen que cerrar en 100 y el consolidado hacer 40 → 80 → 80 → 100.
const { execFileSync } = await import('node:child_process');
const { readFileSync, existsSync, rmSync } = await import('node:fs');

let evaluado = false;
for (const bin of ['soffice', 'libreoffice']) {
  try {
    rmSync('/tmp/estimacion-prueba.csv', { force: true });
    execFileSync(bin, ['--headless', '--convert-to', 'csv', '--outdir', '/tmp', '/tmp/estimacion-prueba.xlsx'],
      { stdio: 'ignore', timeout: 120000 });
    if (existsSync('/tmp/estimacion-prueba.csv')) { evaluado = true; break; }
  } catch { /* se prueba el siguiente */ }
}

if (!evaluado) {
  console.log('· sin LibreOffice: no se comprobó que las fórmulas evalúen (la forma sí)');
} else {
  const filas = readFileSync('/tmp/estimacion-prueba.csv', 'utf8').split('\n').map(l => l.split(','));
  const fila = (etiqueta: string) => filas.find(f => (f[0] ?? '').trim() === etiqueta);
  const num = (v?: string) => Math.round(Number(v ?? 'NaN') * 100) / 100;

  const tFases = filas.filter(f => (f[0] ?? '').trim() === 'T (fase)');
  assert.equal(tFases.length, 2, 'deberían evaluarse las dos fases');
  for (const t of tFases) assert.equal(num(t[6]), 100, `una fase no cierra en 100: ${t[6]}`);

  assert.equal(num(fila('Factor global')?.[2]), 20, 'el factor global debería ser 100/5');
  const cons = fila('Consolidado')!;
  assert.deepEqual([num(cons[3]), num(cons[4]), num(cons[5]), num(cons[6])], [40, 80, 80, 100],
    'el consolidado no sigue el acumulado del plan');
  console.log('· LibreOffice evaluó las fórmulas: las fases cierran en 100 y el consolidado hace 40/80/80/100');
}

console.log('OK: estimación a Excel — fórmulas vivas, filas del PM y rango completo');
