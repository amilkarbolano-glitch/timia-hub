/**
 * Impacto real de los bloqueantes, en días.
 *
 * Hasta ahora el seguimiento sumaba los días perdidos tarea por tarea y lo
 * llamaba «holgura». Eso infla la cifra: dos tareas bloqueadas los mismos diez
 * días salían como veinte, y un plan normal terminaba enseñando treinta y dos
 * días de holgura, que no se parece a lo que pasó. Lo que de verdad cuenta es
 * el calendario: cuántos días hábiles distintos estuvo el frente con algún
 * bloqueante abierto, contando cada día una sola vez aunque hubiera tres.
 *
 * Por eso aquí no se suma nada: se unen las ventanas y se cuentan los días.
 */
import { isBusyDay } from './businessDays';

/** Una ventana de bloqueo, con los dos extremos incluidos. */
export interface VentanaBloqueo {
  desde: string;   // ISO yyyy-mm-dd
  hasta: string;   // ISO yyyy-mm-dd, incluido
}

/** Lo mínimo que necesitamos de un bloqueante para fecharlo. */
export interface BloqueoFechable {
  startDate: string;
  endDate?: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Tope de seguridad: una ventana más larga que esto es un dato malo, no un bloqueo. */
const MAX_DIAS = 366 * 5;

const aDia = (iso: string) => new Date(iso + 'T12:00:00');
const aIso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Las ventanas de los bloqueantes, ya unidas. Un bloqueante sin fecha de cierre
 * sigue abierto, así que cuenta hasta hoy: es lo que está costando ahora mismo.
 */
export function ventanasDeBloqueo(bloqueos: BloqueoFechable[], hoyISO: string): VentanaBloqueo[] {
  const crudas: VentanaBloqueo[] = [];
  for (const b of bloqueos) {
    if (!ISO.test(b.startDate ?? '')) continue;
    const hasta = b.endDate && ISO.test(b.endDate) ? b.endDate : hoyISO;
    // Un cierre anterior a la apertura es un dato mal metido: se ignora en vez
    // de contarlo al revés, que daría una ventana negativa.
    if (hasta < b.startDate) continue;
    crudas.push({ desde: b.startDate, hasta });
  }
  crudas.sort((a, b) => a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta));

  const unidas: VentanaBloqueo[] = [];
  for (const v of crudas) {
    const ultima = unidas[unidas.length - 1];
    // Se unen las que se solapan y también las pegadas (el día siguiente):
    // dos bloqueantes encadenados son un único periodo sin trabajar.
    if (ultima) {
      const siguiente = new Date(aDia(ultima.hasta));
      siguiente.setDate(siguiente.getDate() + 1);
      if (v.desde <= aIso(siguiente)) {
        if (v.hasta > ultima.hasta) ultima.hasta = v.hasta;
        continue;
      }
    }
    unidas.push({ ...v });
  }
  return unidas;
}

/**
 * Días hábiles con algún bloqueante abierto, contando cada día una sola vez.
 * Un bloqueante que se abre y se cierra el mismo día hábil cuenta uno.
 */
export function diasBloqueados(
  bloqueos: BloqueoFechable[], holidays: Set<string>, hoyISO: string,
): number {
  let dias = 0;
  for (const v of ventanasDeBloqueo(bloqueos, hoyISO)) {
    const fin = aDia(v.hasta);
    const d = aDia(v.desde);
    let guarda = 0;
    while (d <= fin && guarda++ < MAX_DIAS) {
      if (!isBusyDay(d, holidays)) dias++;
      d.setDate(d.getDate() + 1);
    }
  }
  return dias;
}

/** Texto corto para la insignia: «12 d bloqueado», o nada si no hubo bloqueos. */
export function etiquetaBloqueo(dias: number): string | undefined {
  if (dias <= 0) return undefined;
  return `${dias} d bloqueado${dias === 1 ? '' : 's'}`;
}
