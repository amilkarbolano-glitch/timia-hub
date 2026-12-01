// El esperado se calcula de una sola manera.
//
// Había dos: la de la estimación —por casillas, interpolada al día hábil— y
// otra de todo o nada por actividad que se usaba cuando la ponderación estaba
// en «por actividad». Sobre los mismos datos daban números distintos, y el que
// veía el líder en el Gantt era el malo.
//
// El caso de abajo es el real: SDATOOL-58, fase «I. Documentación y gobierno»,
// 12 actividades, al 1 de diciembre de 2026. La estimación decía 94% y el
// Gantt enseñaba 91.7%.

import { readFileSync } from 'node:fs';
import { seriePlanFase, enDia, esperadoFase, realFase, type AvanceFase } from '../src/lib/avance';
import { computeBusinessWeekIdx, diaHabilDeSemana } from '../src/lib/businessDays';

let f = 0;
const ok = (c: boolean, s: string) => { if (!c) f++; console.log(`${c ? '✓' : '✗'} ${s}`); };

const FESTIVOS = new Set(['2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25']);
const INICIO = '2026-10-26';
const SEMANAS = 12;
const HOY = new Date('2026-12-01T12:00:00');

// [semanaInicio, semanaFin] de las 12 actividades, y su % real.
const ACTS: [number, number][] = [[1,2],[1,2],[1,1],[1,1],[2,2],[3,4],[2,3],[3,3],[3,4],[4,4],[5,5],[6,6]];
const PCT = [100,100,100,100,100,100,100,100,100,100,0,0];

const fase: AvanceFase = {
  id: 'doc', label: 'I. Documentación y gobierno',
  activities: ACTS.map(([s, e], i) => ({ startWeek: s, endWeek: e, pct: PCT[i] })),
};

console.log('── Dónde cae hoy, con los festivos de por medio ──');
const semana = computeBusinessWeekIdx(INICIO, FESTIVOS, HOY) + 1;
const dia = diaHabilDeSemana(INICIO, FESTIVOS, HOY);
ok(semana === 5, `el 1 de diciembre es la semana 5, no la 6 (salió ${semana}): los festivos del 2 y el 16 de noviembre corren el calendario`);
ok(dia === 5, `y es el último día hábil de esa semana (salió ${dia})`);

console.log('\n── El esperado de la fase ──');
const esp = esperadoFase(fase, Math.max(SEMANAS, semana), semana, dia);
ok(Math.abs(esp - 94.1) < 0.05, `da 94.1% como la estimación (salió ${esp}%)`);

// El cálculo viejo, reproducido aquí para dejar constancia de qué se corrigió.
const viejo = ACTS.reduce((s, [, fin]) => s + (semana >= fin ? 100 : 0), 0) / ACTS.length;
ok(Math.abs(viejo - 91.7) < 0.05, `el de todo-o-nada daba 91.7% (salió ${viejo.toFixed(1)}%)`);
ok(esp > viejo, 'y se quedaba corto, porque una actividad de una semana pesaba igual que una de cuatro');

console.log('\n── Por qué difieren ──');
const casillas = ACTS.reduce((t, [i, fin]) => t + (fin - i + 1), 0);
ok(casillas === 17, `la fase tiene 17 casillas repartidas en 12 actividades (salió ${casillas})`);
ok(Math.abs(16 / casillas * 100 - esp) < 0.05,
   '16 de 17 casillas corridas es exactamente el esperado: no hay más magia que ésa');

console.log('\n── El día hábil cuenta ──');
const serie = seriePlanFase(fase, SEMANAS);
const lunes = enDia(serie, 5, 1), viernes = enDia(serie, 5, 5);
ok(lunes < viernes, 'el lunes no se exige lo que toca entregar el viernes');
ok(Math.abs(enDia(serie, 6, 5) - 100) < 0.05, 'y al cerrar la semana 6 la fase debería estar al 100%');

console.log('\n── El real se mide igual que el esperado ──');
// Si uno va por casillas y el otro por actividad, la diferencia entre ambos
// no significa nada. Pasó: el esperado quedó bien y el real siguió como antes.
const realCasilla = realFase(fase, 'actividad-semana');
const realActividad = realFase(fase, 'actividad');
ok(Math.abs(realCasilla - 88.2) < 0.05, `el real por casillas da 88.2% (salió ${realCasilla.toFixed(1)}%)`);
ok(Math.abs(realActividad - 83.3) < 0.05, `por actividad daba 83.3% (salió ${realActividad.toFixed(1)}%)`);
ok(Math.abs(realCasilla - realActividad) > 1, 'no son lo mismo, por eso importa cuál se usa');

const fuentePlan = readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8');
ok(!/realFase\([^,]+, *pesoModo\)|realPlan\([^,]+, *pesoModo\)/.test(fuentePlan),
   'el real ya no consulta la ponderación del plan');
ok((fuentePlan.match(/realFase\([^)]*'actividad-semana'\)|realPlan\([^)]*'actividad-semana'\)/g) ?? []).length >= 3,
   'y se pide siempre por casillas, en la insignia, el entregable y los KPI');
ok(!/const porSemana =/.test(fuentePlan), 'no queda la bifurcación por ponderación');

const fuenteEst = readFileSync('src/components/Estimaciones.tsx', 'utf8');
ok(!/<option value="actividad">/.test(fuenteEst),
   'y el selector de ponderación no sigue ahí fingiendo que decide algo');

console.log('\n── No queda ningún cálculo alterno ──');
const fuente = readFileSync('src/components/PlanDeTrabajo.tsx', 'utf8');
// Se busca la función, no la palabra: el comentario que cuenta qué se
// corrigió la nombra, y debe poder nombrarla.
ok(!/function computeActExpPct/.test(fuente),
   'computeActExpPct ya no existe: era la otra forma de calcular el esperado');
ok(!/computeActExpPct\(/.test(fuente), 'y nadie la llama');
ok(!/esperadoBase = porSemana|basePctExp[\s\S]{0,120}pesoModo === 'actividad-semana'/.test(fuente),
   'y el esperado ya no depende de la ponderación elegida');

console.log(f ? `\n✗ ${f} fallo(s)` : '\nesperado único OK');
process.exit(f ? 1 : 0);
