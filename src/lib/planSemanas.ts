/**
 * Las casillas de una actividad nunca pueden salirse del cronograma.
 *
 * La matriz de Estimaciones solo dibuja tantas columnas como semanas tenga el
 * cronograma, así que al bajar el número de semanas las casillas que quedaban
 * más allá dejaban de verse… pero seguían guardadas. El Plan de Trabajo sí las
 * lee, y su rejilla crece hasta la última semana marcada: por eso un plan
 * cuadrado a 6 semanas salía con fases de 14. En la estimación se veía bien
 * justo porque lo que sobraba estaba fuera de cuadro.
 *
 * Peor que el dibujo: el factor de la fase es 100 / casillas, y contaba también
 * las invisibles, así que el avance esperado se repartía entre semanas que no
 * existían en el plan.
 *
 * Aquí vive el recorte, en un solo sitio, para que lo usen tanto el campo de
 * semanas como la generación del plan.
 */
import { marcasDe } from './avance';

export interface ActividadConSemanas {
  startWeek: number;
  endWeek: number;
  weeks?: number[];
}

export interface EntregableConActividades<A extends ActividadConSemanas> {
  activities: A[];
}

/** Las casillas de una actividad que caen fuera del cronograma. */
export function casillasFuera(act: ActividadConSemanas, totalSemanas: number): number[] {
  return marcasDe(act as never).filter(w => w > totalSemanas);
}

/**
 * Recorta una actividad al cronograma. Si TODAS sus casillas quedaban fuera no
 * se borra la actividad —el usuario la escribió y la quiere— sino que se trae a
 * la última semana, donde la ve y puede recolocarla.
 */
export function recortarActividad<A extends ActividadConSemanas>(act: A, totalSemanas: number): A {
  const tope = Math.max(1, Math.floor(totalSemanas));
  const dentro = marcasDe(act as never).filter(w => w >= 1 && w <= tope);
  const marcas = dentro.length ? dentro : [tope];
  return { ...act, weeks: marcas, startWeek: marcas[0], endWeek: marcas[marcas.length - 1] };
}

export interface ResultadoRecorte<E> {
  entregables: E[];
  /** Cuántas actividades había que tocar. */
  actividades: number;
  /** Cuántas casillas se quedaron fuera. */
  casillas: number;
}

/** Recorta todas las fases y cuenta lo que se perdió, para poder avisar antes. */
export function recortarEntregables<A extends ActividadConSemanas, E extends EntregableConActividades<A>>(
  entregables: E[], totalSemanas: number,
): ResultadoRecorte<E> {
  let actividades = 0, casillas = 0;
  const recortados = entregables.map(ent => ({
    ...ent,
    activities: ent.activities.map(act => {
      const fuera = casillasFuera(act, totalSemanas);
      if (!fuera.length) return act;
      actividades++; casillas += fuera.length;
      return recortarActividad(act, totalSemanas);
    }),
  }));
  return { entregables: recortados, actividades, casillas };
}

/** La última semana marcada en todo el cronograma. 0 si no hay ninguna. */
export function ultimaSemanaMarcada<A extends ActividadConSemanas>(
  entregables: EntregableConActividades<A>[],
): number {
  let ultima = 0;
  for (const ent of entregables) {
    for (const act of ent.activities) {
      for (const w of marcasDe(act as never)) if (w > ultima) ultima = w;
    }
  }
  return ultima;
}
