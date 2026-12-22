// ─── Estimación → Excel, con las cuentas vivas ───────────────────────────────
//
// Reproduce la hoja "Plan de trabajo" que el PM llevaba a mano, con la misma
// forma y los mismos nombres de fila que describe `avance.ts`:
//
//   Factor estático  = 100 / casillas de la fase
//   Total semana     = casillas marcadas esa semana × factor de la fase
//   T (fase)         = acumulado de "Total semana"
//   Consolidado      = casillas acumuladas de todo el plan × factor global
//
// Lo importante es que van como **fórmulas**, no como números cocinados: quien
// abra el archivo puede mover una casilla y ver cómo cambia el porcentaje, que
// es justo lo que se hacía en el Excel y lo que se pierde al exportar valores.
//
// Un aviso para quien venga a ponerle colores: la edición comunidad de `xlsx`
// —la que usa el front— descarta los estilos al escribir. Anchos de columna y
// celdas combinadas sí pasan; negritas, fondos y bordes no. Para el formato
// visual hay que cambiar a `xlsx-js-style`, que tiene la misma API, o generar
// el archivo en la API. Comprobado, no supuesto.

import * as XLSX from 'xlsx';
import type { PlanConfig, AdminProject } from './adminStore';
import { marcasDe, marcasFase } from './avance';
import { respDe } from './adminStore';

/** Columna donde empiezan las semanas: A=entregable/actividad, B=resp, C=cuenta. */
const COL_S1 = 3;
const ETIQUETA_RESP: Record<string, string> = { timia: 'Timia', bbva: 'BBVA', mixto: 'Mixto' };

const celda = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });
const col = (c: number) => XLSX.utils.encode_col(c);

/** Etiqueta de cada semana: la del plan si existe, si no S1, S2, … */
function etiquetasSemana(cfg: PlanConfig): string[] {
  return Array.from({ length: cfg.totalWeeks }, (_, i) =>
    cfg.weekLabels?.[i]?.trim() || `S${i + 1}`);
}

export function construirLibro(cfg: PlanConfig, proyecto?: AdminProject): XLSX.WorkBook {
  const semanas = etiquetasSemana(cfg);
  const ultimaCol = COL_S1 + semanas.length - 1;
  const hoja: XLSX.WorkSheet = {};
  let r = 0;

  const poner = (c: number, v: string | number) => { hoja[celda(r, c)] = typeof v === 'number' ? { t: 'n', v } : { t: 's', v }; };
  const formula = (c: number, f: string) => { hoja[celda(r, c)] = { t: 'n', f }; };

  // ── Encabezado ─────────────────────────────────────────────────────────────
  poner(0, `Plan de trabajo — ${proyecto?.name ?? cfg.projectId}`);
  r++;
  if (proyecto?.sda) { poner(0, 'SDA'); poner(1, proyecto.sda); r++; }
  poner(0, 'Cronograma'); poner(1, cfg.cronoName || 'Principal'); r++;
  poner(0, 'Generado'); poner(1, new Date().toISOString().slice(0, 10)); r++;
  r++;

  // ── Cabecera de la rejilla ─────────────────────────────────────────────────
  poner(0, 'Entregable / Actividad'); poner(1, 'Responsable'); poner(2, 'Casillas');
  semanas.forEach((s, i) => poner(COL_S1 + i, s));
  r++;

  //  Se apuntan las filas de casillas de cada fase para el consolidado del final.
  const filasCasillasFase: number[] = [];

  for (const ent of cfg.entregables) {
    poner(0, ent.label);
    r++;
    const primeraAct = r;

    for (const act of ent.activities) {
      const marcas = new Set(marcasDe(act));
      poner(0, `    ${act.label}`);
      poner(1, ETIQUETA_RESP[respDe(act)] ?? '');
      formula(2, `SUM(${col(COL_S1)}${r + 1}:${col(ultimaCol)}${r + 1})`);
      semanas.forEach((_, i) => { if (marcas.has(i + 1)) poner(COL_S1 + i, 1); });
      r++;
    }

    const ultimaAct = r - 1;
    const hayActs = ent.activities.length > 0;

    // Casillas de la fase: por semana y en total.
    const filaCasillas = r;
    filasCasillasFase.push(filaCasillas);
    poner(0, '  Casillas de la fase');
    formula(2, hayActs ? `SUM(${col(2)}${primeraAct + 1}:${col(2)}${ultimaAct + 1})` : '0');
    semanas.forEach((_, i) => {
      const c = COL_S1 + i;
      formula(c, hayActs ? `SUM(${col(c)}${primeraAct + 1}:${col(c)}${ultimaAct + 1})` : '0');
    });
    r++;

    // Factor estático: 100 / casillas. El IF evita el #¡DIV/0! de una fase vacía.
    const filaFactor = r;
    poner(0, '  Factor estático');
    formula(2, `IF(${col(2)}${filaCasillas + 1}>0,100/${col(2)}${filaCasillas + 1},0)`);
    r++;

    // Total semana = casillas de esa semana × factor de la fase.
    const filaTotal = r;
    poner(0, '  Total semana');
    semanas.forEach((_, i) => {
      const c = col(COL_S1 + i);
      formula(COL_S1 + i, `${c}${filaCasillas + 1}*$${col(2)}$${filaFactor + 1}`);
    });
    r++;

    // T (fase) = acumulado de Total semana.
    poner(0, '  T (fase)');
    semanas.forEach((_, i) => {
      const c = COL_S1 + i;
      formula(c, i === 0
        ? `${col(c)}${filaTotal + 1}`
        : `${col(c - 1)}${r + 1}+${col(c)}${filaTotal + 1}`);
    });
    r++;
    r++;
  }

  // ── Consolidado del plan ───────────────────────────────────────────────────
  const sumaFases = (c: number) => filasCasillasFase.map(f => `${col(c)}${f + 1}`).join('+') || '0';

  const filaCasillasPlan = r;
  poner(0, 'Casillas del plan');
  formula(2, sumaFases(2));
  semanas.forEach((_, i) => formula(COL_S1 + i, sumaFases(COL_S1 + i)));
  r++;

  const filaFactorGlobal = r;
  poner(0, 'Factor global');
  formula(2, `IF(${col(2)}${filaCasillasPlan + 1}>0,100/${col(2)}${filaCasillasPlan + 1},0)`);
  r++;

  const filaAporte = r;
  poner(0, 'Aporte de la semana');
  semanas.forEach((_, i) => {
    const c = col(COL_S1 + i);
    formula(COL_S1 + i, `${c}${filaCasillasPlan + 1}*$${col(2)}$${filaFactorGlobal + 1}`);
  });
  r++;

  poner(0, 'Consolidado');
  semanas.forEach((_, i) => {
    const c = COL_S1 + i;
    formula(c, i === 0
      ? `${col(c)}${filaAporte + 1}`
      : `${col(c - 1)}${r + 1}+${col(c)}${filaAporte + 1}`);
  });
  r++;

  // El rango lo decide el autor: lo que quede fuera de `!ref` se descarta al
  // escribir, y las fórmulas se pierden sin avisar.
  hoja['!ref'] = `A1:${col(ultimaCol)}${r}`;
  hoja['!cols'] = [{ wch: 52 }, { wch: 13 }, { wch: 10 },
    ...semanas.map(() => ({ wch: 9 }))];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja, 'Plan de trabajo');
  XLSX.utils.book_append_sheet(wb, hojaResumen(cfg), 'Resumen');
  return wb;
}

/** Una fila por entregable con sus casillas y su peso dentro del plan. */
function hojaResumen(cfg: PlanConfig): XLSX.WorkSheet {
  const total = cfg.entregables.reduce((s, e) => s + marcasFase(e), 0);
  const filas: (string | number)[][] = [
    ['Entregable', 'Actividades', 'Casillas', 'Peso en el plan (%)'],
    ...cfg.entregables.map(e => [e.label, e.activities.length, marcasFase(e), 0]),
    ['Total', cfg.entregables.reduce((s, e) => s + e.activities.length, 0), total, 0],
  ];
  const ws = XLSX.utils.aoa_to_sheet(filas);
  // El peso se deja como fórmula para que siga cuadrando si se toca una casilla.
  cfg.entregables.forEach((_, i) => {
    const fila = i + 2;
    ws[`D${fila}`] = { t: 'n', f: `IF($C$${filas.length}>0,C${fila}/$C$${filas.length}*100,0)` };
  });
  ws[`D${filas.length}`] = { t: 'n', f: `SUM(D2:D${filas.length - 1})` };
  ws['!cols'] = [{ wch: 52 }, { wch: 13 }, { wch: 11 }, { wch: 20 }];
  return ws;
}

/** Nombre del archivo, con el SDA delante como las plantillas del equipo. */
export function nombreArchivo(cfg: PlanConfig, proyecto?: AdminProject): string {
  const base = proyecto?.sda || proyecto?.id || cfg.projectId;
  const crono = cfg.cronoName ? `_${cfg.cronoName.replace(/[^\w-]+/g, '-')}` : '';
  return `${base}_Plan_de_trabajo${crono}_${new Date().toISOString().slice(0, 10)}.xlsx`;
}

export function descargarEstimacion(cfg: PlanConfig, proyecto?: AdminProject): void {
  XLSX.writeFile(construirLibro(cfg, proyecto), nombreArchivo(cfg, proyecto));
}
