// ─── Proyectos abiertos (T&M) — dónde se guardan ─────────────────────────────
// El seguimiento usa `timia_tym_planes`, con un plan por proyecto. Va por
// la misma capa que el resto del front: localStorage para leer y, si hay API,
// un PUT por escritura.
//
// La estructura reutiliza timia_plan_configs, pero solo en este navegador:
// todavía no tiene integración de backend.

import { persistSet } from '../../lib/persist';
import { adminStore, type AdminProject } from '../../lib/adminStore';
import { migrarEstado, planVacio, type EstadoTarea, type PlanTym, type TareaTym, type CambioTym, type EstructuraTym, type EntregableTym } from './tipos';
import { esObjeto, esEstructuraLocal, estructuraValida, leerConfiguraciones, PLAN_CONFIGS_KEY } from '../../lib/planStructure';
import { datosCierre, ErrorOperacionTym, errorEtapa, fechaValida, incidenciaCompleta, sanearNombre, textoDeHtml } from './etapas';
import { esVisible, estructuraVisible, mismosDatos, validarJerarquia } from './visibilidad';

function esEstructuraTym(value: unknown): value is EstructuraTym {
  if (!estructuraValida(value)) return false;
  const textoOpcional = (nodo: object, campo: string) =>
    !(campo in nodo) || Reflect.get(nodo, campo) === undefined || typeof Reflect.get(nodo, campo) === 'string';
  const visibilidadValida = (nodo: object) => Reflect.get(nodo, 'visible') === undefined || typeof Reflect.get(nodo, 'visible') === 'boolean';
  return value.entregables.every(e =>
    visibilidadValida(e) && textoOpcional(e, 'descripcion') && textoOpcional(e, 'notas')
    && textoOpcional(e, 'responsableBanco')
    && e.activities.every(a => visibilidadValida(a) && (a.etapas ?? []).every(et => {
      if (!visibilidadValida(et)) return false;
      if (!['alerta', 'creada', 'inicio', 'fin', 'nombreHtml', 'estadoDesde', 'justificacionCierreHtml'].every(c => textoOpcional(et, c))) return false;
      const estadoDesde: unknown = Reflect.get(et, 'estadoDesde');
      if (estadoDesde !== undefined && (typeof estadoDesde !== 'string'
        || !Number.isFinite(Date.parse(estadoDesde)) || new Date(estadoDesde).toISOString() !== estadoDesde)) return false;
      const inicio: unknown = Reflect.get(et, 'inicio');
      const fin: unknown = Reflect.get(et, 'fin');
      const tipo: unknown = Reflect.get(et, 'tipoIncidencia');
      if (tipo !== undefined && tipo !== 'alerta' && tipo !== 'bloqueante') return false;
      if (inicio !== undefined && (typeof inicio !== 'string' || !fechaValida(inicio))) return false;
      if (fin !== undefined && (typeof fin !== 'string' || !fechaValida(fin) || typeof inicio !== 'string' || fin < inicio)) return false;
      const seguimientos: unknown = Reflect.get(et, 'seguimientos');
      if (seguimientos !== undefined && (!Array.isArray(seguimientos) || !seguimientos.every(s =>
        esObjeto(s) && typeof s.fecha === 'string' && Number.isFinite(Date.parse(s.fecha)) && typeof s.texto === 'string'
        && (s.porId === undefined || typeof s.porId === 'string') && (s.porNombre === undefined || typeof s.porNombre === 'string')))) return false;
      const creada: unknown = Reflect.get(et, 'creada');
      if (creada === undefined) return true;
      if (typeof creada !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*Z)?$/.test(creada)) return false;
      const fecha = new Date(creada);
      return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === creada.slice(0, 10);
    }))
  );
}

export function leerEstructura(plan: PlanTym): EstructuraTym {
  const cfg = leerConfiguraciones()[plan.projectId];
  if (cfg !== undefined && (!esEstructuraLocal(cfg) || !esEstructuraTym(cfg) || cfg.projectId !== plan.projectId)) {
    throw new Error('La estructura guardada de este proyecto no es válida. No se sobrescribieron sus datos.');
  }
  const estructura: EstructuraTym = esEstructuraTym(cfg)
    ? structuredClone(cfg)
    : { projectId: plan.projectId, entregables: [] };
  const ids = new Set(estructura.entregables.flatMap(e => e.activities.map(a => a.id)));
  const pendientes = plan.tareas.filter(t => !ids.has(t.id));
  const bloques = cfg === undefined ? [...plan.bloques, ...pendientes.map(t => t.bloque)] : pendientes.map(t => t.bloque);
  for (const bloque of [...new Set(bloques.map(b => b || 'General'))]) {
    let ent = estructura.entregables.find(e => esVisible(e) && e.label === bloque);
    if (!ent) {
      ent = { id: nuevoId(), label: bloque, visible: true, activities: [] };
      estructura.entregables.push(ent);
    }
    ent.activities.push(...pendientes.filter(t => (t.bloque || 'General') === bloque).map(t => ({
      id: t.id, label: t.nombre, visible: true, etapas: [],
    })));
  }
  estructura.entregables = estructura.entregables.map(e => ({
    ...e, ...(!esVisible(e) ? {} : { estado: e.estado ?? 'backlog' }), activities: e.activities.map(a => ({
      ...a, etapas: a.etapas?.map(et => !esVisible(e) || !esVisible(a) || !esVisible(et) ? et : ({ ...et, estado: et.estado ?? 'backlog' })),
    })),
  }));
  return estructura;
}

export function guardarEstructura(projectId: string, entregables: EntregableTym[], planPropuesto = leerPlan(projectId)): EntregableTym[] {
  const estructura: EstructuraTym = { projectId, entregables };
  if (!esEstructuraTym(estructura)) throw new Error('La estructura contiene identificadores, textos, fechas o pesos de etapas no válidos.');
  const all = leerConfiguraciones();
  const anterior = all[projectId];
  if (anterior !== undefined && (!esEstructuraLocal(anterior) || !esEstructuraTym(anterior) || anterior.projectId !== projectId)) {
    throw new Error('No se puede sobrescribir una configuración inválida o un cronograma existente.');
  }
  const antiguas = new Map((esEstructuraTym(anterior) ? anterior.entregables : [])
    .flatMap(e => e.activities).flatMap(a => a.etapas ?? []).map(et => [et.id, et]));
  const siguientes = new Map(entregables.flatMap(e => e.activities).flatMap(a => a.etapas ?? []).map(et => [et.id, et]));
  for (const previa of antiguas.values()) {
    if (previa.estado !== 'done') continue;
    const siguiente = siguientes.get(previa.id);
    if (!siguiente || [...new Set([...Object.keys(previa), ...Object.keys(siguiente)])]
      .some(c => JSON.stringify(Reflect.get(previa, c)) !== JSON.stringify(Reflect.get(siguiente, c)))) {
      throw new ErrorOperacionTym('Una etapa finalizada es de solo lectura y no se puede modificar ni eliminar.');
    }
    validarJerarquia(esEstructuraTym(anterior) ? anterior.entregables : [], entregables, planPropuesto, leerPlan(projectId));
  }
  entregables = entregables.map(e => ({ ...e, activities: e.activities.map(a => ({
    ...a, etapas: a.etapas?.map(et => et.estado === 'done' && antiguas.get(et.id)?.estado !== 'done'
      ? datosCierre(et, et.justificacionCierreHtml ?? '') : et),
  })) }));
  for (const etapa of entregables.flatMap(e => e.activities).flatMap(a => a.etapas ?? [])) {
    const previa = antiguas.get(etapa.id);
    // Los registros heredados incompletos siguen siendo legibles; solo se validan etapas modificadas.
    if (!previa || ['label', 'nombreHtml', 'inicio', 'fin'].some(c => Reflect.get(previa, c) !== Reflect.get(etapa, c))) {
      const error = errorEtapa(etapa);
      if (error) throw new Error(error);
    }
    if (etapa.estado === 'review' && (!previa || previa.estado !== 'review'
      || previa.alerta !== etapa.alerta || previa.tipoIncidencia !== etapa.tipoIncidencia) && !incidenciaCompleta(etapa)) {
      throw new Error('En Revisión debes seleccionar Alerta o Bloqueante y escribir una justificación.');
    }
  }
  const ahora = new Date().toISOString();
  const saneada = { ...estructura, entregables: entregables.map(e => ({ ...e, activities: e.activities.map(a => ({
    ...a, etapas: a.etapas?.map(et => {
      const previa = antiguas.get(et.id);
      if (previa?.estado === 'done' || !esVisible(e) || !esVisible(a) || !esVisible(et)) return et;
      const { estadoDesde: _estadoDesde, ...base } = et;
      const estadoDesde = !previa || (previa.estado ?? 'backlog') !== (et.estado ?? 'backlog')
        ? ahora : previa.estadoDesde;
      return {
        ...base, ...(estadoDesde ? { estadoDesde } : {}),
        ...(et.nombreHtml === undefined ? {} : { nombreHtml: sanearNombre(et.nombreHtml), label: textoDeHtml(et.nombreHtml) }),
      };
    }),
  })) })) };
  // Las dos escrituras, y en este orden, igual que en `timia_tym_planes`:
  //   · El setItem directo primero, para que un fallo de cuota llegue a quien
  //     llamó. persistSet se lo traga, y al pasar esta clave a persistSet se
  //     perdió esa señal: la vista daba por guardado —y por eliminado— algo
  //     que nunca se escribió, sin ofrecer reintentar.
  //   · persistSet después, porque la estructura del frente tiene que llegarle
  //     al resto del equipo. Guardarla solo aquí era lo que hacía que el líder
  //     no viera nada de lo que montaban los suyos.
  const siguienteConfig = { ...all, [projectId]: saneada };
  localStorage.setItem(PLAN_CONFIGS_KEY, JSON.stringify(siguienteConfig));
  persistSet(PLAN_CONFIGS_KEY, siguienteConfig);
  return saneada.entregables;
}

const CLAVE = 'timia_tym_planes';

function todos(): Record<string, unknown> {
  const v: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
  if (!esObjeto(v)) throw new Error('El seguimiento guardado no es válido.');
  return v;
}

export function normalizarPlan(plan: unknown): PlanTym {
  if (!esObjeto(plan) || typeof plan.projectId !== 'string'
    || !Array.isArray(plan.bloques) || !plan.bloques.every(b => typeof b === 'string')
    || !Array.isArray(plan.tareas) || !esObjeto(plan.historial)) {
    throw new Error('El seguimiento guardado no tiene un formato válido.');
  }
  const tareas: TareaTym[] = plan.tareas.map(t => {
    if (!esObjeto(t) || typeof t.id !== 'string' || !t.id || typeof t.nombre !== 'string'
      || typeof t.bloque !== 'string' || typeof t.pct !== 'number' || !Number.isFinite(t.pct) || t.pct < 0 || t.pct > 100
      || typeof t.creada !== 'string' || (t.responsable !== undefined && typeof t.responsable !== 'string')) {
      throw new Error('Las tareas guardadas no tienen un formato válido.');
    }
    const { responsable, ...resto } = t;
    return { ...resto, id: t.id, nombre: t.nombre, bloque: t.bloque, pct: t.pct, creada: t.creada,
      ...(typeof responsable === 'string' ? { responsable } : {}), estado: migrarEstado(t.estado) };
  });
  if (new Set(tareas.map(t => t.id)).size !== tareas.length) throw new Error('Hay tareas con identificadores duplicados.');
  const historial: Record<string, CambioTym[]> = {};
  for (const [id, cambios] of Object.entries(plan.historial)) {
    if (!Array.isArray(cambios)) throw new Error('El historial guardado no tiene un formato válido.');
    historial[id] = cambios.map(c => {
      if (!esObjeto(c) || typeof c.fecha !== 'string' || typeof c.de !== 'number' || !Number.isFinite(c.de)
        || typeof c.a !== 'number' || !Number.isFinite(c.a) || typeof c.quien !== 'string'
        || (c.nota !== undefined && typeof c.nota !== 'string')) {
        throw new Error('Los movimientos guardados no tienen un formato válido.');
      }
      const { nota, ...resto } = c;
      return { ...resto, fecha: c.fecha, de: c.de, a: c.a, quien: c.quien, ...(typeof nota === 'string' ? { nota } : {}) };
    });
  }
  return { ...plan, projectId: plan.projectId, bloques: plan.bloques, tareas, historial };
}

export function leerPlan(projectId: string): PlanTym {
  const p = todos()[projectId];
  if (p === undefined) return planVacio(projectId);
  if (!esObjeto(p) || (p.projectId !== undefined && p.projectId !== projectId)) {
    throw new Error('El seguimiento guardado no corresponde a este proyecto.');
  }
  // Los campos nuevos pueden faltar en lo ya guardado.
  return normalizarPlan({ ...planVacio(projectId), ...p, projectId });
}

export function guardarPlan(plan: PlanTym): void {
  const raw = localStorage.getItem(CLAVE);
  const all: unknown = raw === null ? {} : JSON.parse(raw);
  if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error('El seguimiento guardado no es válido.');
  const normalizado = normalizarPlan(plan);
  const anterior = leerPlan(plan.projectId);
  const cfg = leerConfiguraciones()[plan.projectId];
  if (cfg !== undefined) {
    if (!esEstructuraTym(cfg)) throw new Error('La estructura del proyecto no es válida.');
    validarJerarquia(cfg.entregables, cfg.entregables, normalizado, anterior);
    const actividades = new Set(cfg.entregables.flatMap(e => e.activities).map(a => a.id));
    const visibles = new Set(estructuraVisible(cfg.entregables).flatMap(e => e.activities).map(a => a.id));
    for (const tarea of anterior.tareas) {
      if (!actividades.has(tarea.id)) continue;
      const nueva = normalizado.tareas.find(t => t.id === tarea.id);
      if (!nueva) throw new ErrorOperacionTym('Las actividades no se borran físicamente. Usa Eliminar para ocultarlas.');
      if (!visibles.has(tarea.id) && (!mismosDatos(tarea, nueva)
        || JSON.stringify(anterior.historial[tarea.id]) !== JSON.stringify(normalizado.historial[tarea.id]))) {
        throw new ErrorOperacionTym('Una actividad eliminada es de solo lectura.');
      }
    }
  }
  const siguiente = { ...all, [plan.projectId]: normalizado };
  // persistSet oculta errores de cuota en otras claves; aqui deben poder reintentarse.
  localStorage.setItem(CLAVE, JSON.stringify(siguiente));
  persistSet(CLAVE, siguiente);
}

/** ¿Este proyecto es abierto? Sin `tipo`, es cerrado: así estaban todos. */
export function esTym(proyecto: AdminProject | string | undefined): boolean {
  if (!proyecto) return false;
  const p = typeof proyecto === 'string'
    ? adminStore.getProjects().find(x => x.id === proyecto)
    : proyecto;
  return p?.tipo === 'tym';
}

export const nuevoId = () =>
  `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function nuevaTarea(nombre: string, bloque: string, responsable?: string, estado: EstadoTarea = 'backlog'): TareaTym {
  return {
    id: nuevoId(),
    nombre: nombre.trim(),
    bloque: bloque.trim(),
    responsable: responsable?.trim() || undefined,
    estado,
    pct: 0,
    creada: new Date().toISOString(),
  };
}

/**
 * Cambia el avance de una tarea y deja el movimiento en el historial.
 * Devuelve el plan nuevo; no guarda, para que quien llama decida cuándo.
 */
export function conAvance(
  plan: PlanTym, tareaId: string,
  cambios: Partial<Pick<TareaTym, 'pct' | 'estado' | 'responsable' | 'nombre' | 'bloque'>>,
  quien: string, nota?: string,
): PlanTym {
  const antes = plan.tareas.find(t => t.id === tareaId);
  if (!antes) return plan;
  const tareas = plan.tareas.map(t => (t.id === tareaId ? { ...t, ...cambios } : t));
  const historial = { ...plan.historial };
  const pct = cambios.pct ?? antes.pct;
  if (pct !== antes.pct || nota?.trim()) {
    const linea: CambioTym = { fecha: new Date().toISOString(), de: antes.pct, a: pct, quien, nota: nota?.trim() || undefined };
    historial[tareaId] = [linea, ...(historial[tareaId] ?? [])].slice(0, 60);
  }
  return { ...plan, tareas, historial };
}
