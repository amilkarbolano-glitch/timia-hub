import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Folder, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { guardarEstructura, leerEstructura, leerPlan, nuevoId, nuevaTarea, conAvance } from './almacen';
import { ESTADOS, esEstado, estadoDe, type PlanTym, type EntregableTym, type ActividadTym, type EstadoTarea, type EtapaTym } from './tipos';
import { adminStore, type AdminUser, type KanbanTask } from '../../lib/adminStore';
import { estructuraConResponsables, filtrarEntregables, reasignarActividad, reasignarEntregable, type UsuarioTym } from './responsables';
import PanelAvance from './PanelAvance';
import { avisarCambioTym, CAMBIO_TYM, sincronizarTableroTym } from './tablero';
import { AntiguedadEstado, colorIncidencias, DialogoTym, FechasEtapa, NombreEtapa, ResumenIncidencias, TextoTym, useAhoraTym } from './PresentacionTym';
import CamposEtapaTym, { CamposIncidencia, type BorradorEtapa } from './CamposEtapaTym';
import { ErrorOperacionTym, errorEtapa, fechaLocal, htmlDeTexto, incidenciaCompleta, inicioEtapa, sanearNombre, semanaLaboral, textoDeHtml } from './etapas';
import KanbanTym from './KanbanTym';
import SeguimientoTym from './SeguimientoTym';
import JustificarSinCambioTym from './JustificarSinCambioTym';
import ReporteCorreoTym from './ReporteCorreoTym';
import CierreEtapaTym, { EvidenciaCierre } from './CierreEtapaTym';
import HistoricoTym from './HistoricoTym';
import EliminarTym from './EliminarTym';
import { esVisible, estructuraVisible, impedimentoActividad, impedimentoEntregable, normalizarEstadosPadres, validarJerarquia } from './visibilidad';
import DetalleTarjetaTym from './DetalleTarjetaTym';
import { puedeAsignarTym, puedeCrearParaTym, puedeOperarTym, puedeTym } from './permisosTym';
import { ESTADO_UI, ICONO, SEPARADOR, TITULO_TARJETA } from '../../lib/ui';

const mensajeError = (error: unknown) => error instanceof Error ? error.message : 'No se pudo acceder al almacenamiento de este navegador.';

const campo: React.CSSProperties = {
  minWidth: 0, flex: '1 1 180px', padding: '7px 10px', fontSize: 12,
  border: '1px solid #e2e8f0', borderRadius: 6, background: '#fff', color: '#334155',
};
const accion: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  minHeight: 36, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
  border: '1px solid #cbd5e1', borderRadius: 7, background: '#fff', color: '#334155',
  flexShrink: 0,
};
const desplegar: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 36,
  minHeight: 36, padding: 4, border: 0, background: 'transparent', cursor: 'pointer',
};
const badge: React.CSSProperties = {
  padding: '4px 8px', borderRadius: 12, background: ESTADO_UI.neutro.fondo, color: '#64748b', fontSize: 11,
  minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere',
};
const texto: React.CSSProperties = { minWidth: 0, flex: '1 1 180px', overflowWrap: 'anywhere', fontSize: 12, color: '#334155' };
const PESTANAS = [
  { id: 'activas', nombre: 'Tareas Activas' },
  { id: 'historico', nombre: 'Reporte Histórico' },
  { id: 'kanban', nombre: 'Kanban T&M' },
] as const;

interface Props {
  plan: PlanTym;
  onGuardarPlan: (plan: PlanTym) => void;
  equipo: AdminUser[];
  personaId: string | null;
  personal: boolean;
  usuario: UsuarioTym;
  onPendiente: (pendiente: boolean) => void;
  bloqueado?: boolean;
  umbralDias?: number;
}

export default function DetalleTym({ plan, onGuardarPlan, equipo, personaId, personal, usuario, onPendiente, bloqueado = false, umbralDias = 7 }: Props) {
  const [pestana, setPestana] = useState<typeof PESTANAS[number]['id']>('activas');
  const pestanas = PESTANAS.filter(tab => tab.id === 'activas'
    || (tab.id === 'historico' && puedeTym(usuario, plan.projectId, 'tym.history.view'))
    || (tab.id === 'kanban' && puedeTym(usuario, plan.projectId, 'tym.kanban.view')));
  const soloLectura = pestana === 'historico';
  const panorama = personaId === null;
  // El reporte arranca en la semana en curso: lunes a viernes del día de hoy.
  const [desde, setDesde] = useState(() => fechaLocal(semanaLaboral().lunes));
  const [hasta, setHasta] = useState(() => fechaLocal(semanaLaboral().viernes));
  const [inicial] = useState<{ entregables: EntregableTym[]; error: string }>(() => {
    try { return { entregables: estructuraConResponsables(leerEstructura(plan).entregables, plan, equipo), error: '' }; }
    catch (error) { return { entregables: [], error: mensajeError(error) }; }
  });
  const [entregables, setEntregables] = useState(inicial.entregables);
  const [errorGuardado, setErrorGuardado] = useState(inicial.error);
  const [errorOperacion, setErrorOperacion] = useState('');
  const [guardado, setGuardado] = useState(false);
  const [pendiente, setPendiente] = useState<PlanTym | null>(null);
  const [pendienteKanban, setPendienteKanban] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [creacion, setCreacion] = useState<{
    tipo: 'entregable' | 'actividad' | 'etapa'; entId?: string; actId?: string;
    nombre: string; estado: string; responsableId: string; peso: number; descripcion?: string; alerta?: string;
    responsableBanco?: string;
  } | null>(null);
  const vacioEtapa = (): BorradorEtapa => ({ nombreHtml: htmlDeTexto('Nueva etapa'), inicio: fechaLocal(), fin: '', estado: 'backlog', alerta: '', tipoIncidencia: '', justificacionCierreHtml: '' });
  const [camposEtapa, setCamposEtapa] = useState<BorradorEtapa>(vacioEtapa);
  const [revision, setRevision] = useState<{ entId: string; actId: string; etapa: EtapaTym; alerta: string; tipoIncidencia: string } | null>(null);
  const [errorRevision, setErrorRevision] = useState('');
  const [cierre, setCierre] = useState<{ entId: string; actId: string; etapa: EtapaTym } | null>(null);
  const [edicion, setEdicion] = useState<{
    tipo: 'entregable' | 'actividad' | 'etapa' | 'notas';
    entId: string; actId?: string; etapaId?: string; etiqueta: string;
    nombre: string; descripcion: string; notas: string; alerta: string; peso: number;
    responsableBanco: string;
  } | null>(null);
  const [eliminacion, setEliminacion] = useState<{ entId: string; actId?: string; etapaId?: string; tipo: 'entregable' | 'actividad' | 'etapa'; nombre: string } | null>(null);
  const [detalleTarjeta, setDetalleTarjeta] = useState<KanbanTask | null>(null);
  const [justificar, setJustificar] = useState<KanbanTask | null>(null);
  const ahoraTym = useAhoraTym();
  const [errorEdicion, setErrorEdicion] = useState('');
  const [errorCreacion, setErrorCreacion] = useState('');
  const planActual = pendiente ?? plan;
  useEffect(() => {
    if (!pestanas.some(tab => tab.id === pestana)) setPestana('activas');
  }, [pestana, pestanas]);
  useEffect(() => { onPendiente((!!errorGuardado && !inicial.error) || pendienteKanban); }, [errorGuardado, inicial.error, onPendiente, pendienteKanban]);
  useEffect(() => { setAbierta(null); setCreacion(null); setEdicion(null); setRevision(null); setCierre(null); setEliminacion(null); setDetalleTarjeta(null); setJustificar(null); setErrorOperacion(''); }, [personaId, pestana, bloqueado]);
  useEffect(() => {
    function actualizar() {
      if (pendiente || errorGuardado) return;
      try {
        const siguientes = estructuraConResponsables(leerEstructura(plan).entregables, plan, equipo);
        setEntregables(actual => JSON.stringify(actual) === JSON.stringify(siguientes) ? actual : siguientes);
      } catch (error) { setErrorGuardado(mensajeError(error)); }
    }
    window.addEventListener(CAMBIO_TYM, actualizar);
    window.addEventListener('storage', actualizar);
    return () => {
      window.removeEventListener(CAMBIO_TYM, actualizar);
      window.removeEventListener('storage', actualizar);
    };
  }, [plan, equipo, pendiente, errorGuardado]);
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set(entregables.slice(0, 1).map(e => e.id)));
  const visibles = filtrarEntregables(entregables, personaId);
  // Tareas Activas muestra solo lo que no está finalizado. Lo cerrado se
  // consulta en Reporte Histórico. Se filtra en los tres niveles; un padre
  // finalizado implica hijos finalizados (lo normaliza el tablero), así que no
  // se oculta trabajo en curso.
  // Tareas Activas oculta lo finalizado. Las etapas finalizadas ya las esconde
  // cada actividad más abajo (con su aviso de cuántas quedaron ocultas), así que
  // aquí NO se tocan las etapas: se dejan completas para que ese conteo funcione.
  // Lo que se añade es ocultar la actividad entera cuando todas sus etapas están
  // finalizadas, y el entregable cuando además él mismo está finalizado y no le
  // queda ninguna actividad activa. Una actividad sin etapas sigue visible: es
  // trabajo por arrancar.
  const actividadActiva = (a: ActividadTym) => (a.etapas?.length ?? 0) === 0 || (a.etapas ?? []).some(et => et.estado !== 'done');
  const activas = visibles
    .filter(e => e.estado !== 'done' || e.activities.some(actividadActiva))
    .map(e => ({ ...e, activities: e.activities.filter(actividadActiva) }));
  const persona = equipo.find(u => u.id === personaId);
  const disponibles = estructuraVisible(entregables);
  const disponible = (nodo: { id?: string }) => disponibles.some(e => e.id === nodo.id
    || e.activities.some(a => a.id === nodo.id || a.etapas?.some(et => et.id === nodo.id)));
  const etapaCerrada = (nodo: { id?: string; responsableId?: string }) => entregables.some(e => e.activities.some(a =>
    a.etapas?.some(et => et.id === nodo.id && et.estado === 'done')));
  const operable = (nodo: { id?: string; responsableId?: string }) =>
    disponible(nodo) && !etapaCerrada(nodo) && !bloqueado && !soloLectura && !inicial.error
    && !!persona && nodo.responsableId === persona.id;
  const puedeEditar = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.items.edit_own', 'tym.items.edit_any');
  const puedeEliminar = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.items.delete_own', 'tym.items.delete_any');
  const puedeEstado = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.status.update_own', 'tym.status.update_any');
  const puedeIncidencia = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.incidents.manage_own', 'tym.incidents.manage_any');
  const puedeFinalizar = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.complete_own', 'tym.complete_any');
  const puedeAvance = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.progress.update_own', 'tym.progress.update_any');
  const puedeDocumentar = (nodo: { id?: string; responsableId?: string }) =>
    operable(nodo) && puedeOperarTym(usuario, plan.projectId, nodo.responsableId, 'tym.documentation.own', 'tym.documentation.any');
  const puedeCrear = !bloqueado && !soloLectura && !inicial.error && !!persona
    && puedeCrearParaTym(usuario, plan.projectId, persona.id);
  const puedeCrearCualquiera = puedeTym(usuario, plan.projectId, 'tym.items.create_any');
  const puedeAsignar = (nodo: { id?: string; responsableId?: string }) =>
    disponible(nodo) && !etapaCerrada(nodo) && !bloqueado && !soloLectura && !inicial.error
    && puedeAsignarTym(usuario, plan.projectId);
  const buscarTarjeta = (tipo: 'entregable' | 'actividad' | 'etapa', nodoId: string) =>
    adminStore.getKanbanTasks().find(t => t.projectId === plan.projectId && t.tym?.tipo === tipo
      && t.tym.nodoId === nodoId && t.tym.visible !== false);
  const abrirDetalle = (tipo: 'entregable' | 'actividad' | 'etapa', nodoId: string) => {
    const tarjeta = buscarTarjeta(tipo, nodoId);
    if (tarjeta) setDetalleTarjeta(tarjeta);
  };
  const contextoDetalle = detalleTarjeta ? entregables.flatMap(ent => [
    ...(detalleTarjeta.tym?.tipo === 'entregable' && detalleTarjeta.tym.nodoId === ent.id
      ? [{ entregable: ent.label, actividad: undefined, etapa: undefined }] : []),
    ...ent.activities.flatMap(act => [
      ...(detalleTarjeta.tym?.tipo === 'actividad' && detalleTarjeta.tym.nodoId === act.id
        ? [{ entregable: ent.label, actividad: act.label, etapa: undefined }] : []),
      ...(act.etapas ?? []).filter(et => detalleTarjeta.tym?.tipo === 'etapa' && detalleTarjeta.tym.nodoId === et.id)
        .map(etapa => ({ entregable: ent.label, actividad: act.label, etapa })),
    ]),
  ])[0] : undefined;

  function aplicar(siguiente: EntregableTym[], seguimiento = planActual): boolean {
    if (inicial.error || bloqueado) return false;
    const tareas = seguimiento.tareas.map(t => {
      if (!disponibles.some(e => e.activities.some(a => a.id === t.id))) return t;
      const ent = siguiente.find(e => e.activities.some(a => a.id === t.id));
      const act = ent?.activities.find(a => a.id === t.id);
      if (!ent || !act) return t;
      const anterior = entregables.flatMap(e => e.activities).find(a => a.id === t.id);
      const entAnterior = entregables.find(e => e.activities.some(a => a.id === t.id));
      const asignado = equipo.find(u => u.id === act.responsableId);
      return {
        ...t,
        ...(act.label !== anterior?.label ? { nombre: act.label } : {}),
        ...(ent.label !== entAnterior?.label ? { bloque: ent.label } : {}),
        ...(act.responsableId !== anterior?.responsableId && asignado ? { responsable: asignado.name } : {}),
      };
    });
    const normalizados = normalizarEstadosPadres(siguiente, { ...seguimiento, tareas });
    siguiente = normalizados.entregables;
    const nuevoPlan = normalizados.plan;
    try {
      const canonico = leerPlan(plan.projectId);
      validarJerarquia(leerEstructura(canonico).entregables, siguiente, nuevoPlan, canonico);
    } catch (error) {
      setErrorOperacion(mensajeError(error));
      return false;
    }
    setErrorOperacion('');
    setEntregables(siguiente);
    setPendiente(nuevoPlan);
    try {
      const guardadas = guardarEstructura(plan.projectId, siguiente, nuevoPlan);
      setEntregables(guardadas);
      if (JSON.stringify(nuevoPlan) !== JSON.stringify(plan)) onGuardarPlan(nuevoPlan);
      sincronizarTableroTym(nuevoPlan, guardadas);
      setPendiente(null);
      setErrorGuardado('');
      setGuardado(true);
      avisarCambioTym();
      return true;
    } catch (error) {
      if (error instanceof ErrorOperacionTym) {
        setEntregables(entregables);
        setPendiente(null);
        setErrorOperacion(error.message);
        return false;
      }
      setErrorGuardado(mensajeError(error));
      setGuardado(false);
      return false;
    }
  }

  function abrir(id: string) {
    setAbiertos(actual => new Set([...actual, id]));
  }

  function alternar(id: string) {
    setAbiertos(actual => {
      const siguiente = new Set(actual);
      if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
      return siguiente;
    });
  }

  function cambiarActividad(entId: string, actId: string, transformar: (a: ActividadTym) => ActividadTym) {
    return aplicar(entregables.map(e => e.id !== entId ? e : {
      ...e, activities: e.activities.map(a => a.id === actId ? transformar(a) : a),
    }));
  }

  function agregarEntregable() {
    if (!puedeCrear || pendiente) return;
    setErrorCreacion('');
    setCreacion({ tipo: 'entregable', nombre: 'Nuevo entregable', estado: 'backlog', responsableId: personaId!, peso: 0 });
  }

  function agregarActividad(entId: string) {
    if (!puedeCrear || pendiente || !visibles.some(e => e.id === entId)) return;
    setErrorCreacion('');
    setCreacion({ tipo: 'actividad', entId, nombre: 'Nueva actividad', estado: 'backlog', responsableId: personaId!, peso: 0 });
  }

  function agregarEtapa(entId: string, actId: string) {
    if (!puedeCrear || pendiente || !visibles.some(e => e.id === entId && e.activities.some(a => a.id === actId))) return;
    const act = entregables.find(e => e.id === entId)!.activities.find(a => a.id === actId)!;
    setErrorCreacion('');
    setCamposEtapa(vacioEtapa());
    setCreacion({ tipo: 'etapa', entId, actId, nombre: 'Nueva etapa', estado: 'backlog', responsableId: personaId!,
      peso: Math.max(0, 100 - (act.etapas ?? []).filter(esVisible).reduce((s, et) => s + et.peso, 0)) });
  }

  function crearElemento(ev: React.FormEvent) {
    ev.preventDefault();
    if (!creacion || !puedeCrear || pendiente) return;
    const asignado = equipo.find(u => u.id === creacion.responsableId
      && puedeCrearParaTym(usuario, plan.projectId, u.id));
    const estadoCreacion = creacion.tipo === 'etapa' ? camposEtapa.estado : creacion.estado;
    if (!creacion.nombre.trim() || !esEstado(estadoCreacion) || !asignado
      || !Number.isInteger(creacion.peso) || creacion.peso < 0 || creacion.peso > 100) {
      setErrorCreacion('Selecciona nombre, estado, responsable y peso válidos.');
      return;
    }
    // Al crear un entregable, descripción y responsable son obligatorios: lo pidió
    // Omar por correo el 2 de diciembre y eligió que aplique solo al crear, para no
    // bloquear la edición de los entregables viejos que nacieron sin descripción.
    // El responsable ya era obligatorio para los tres tipos (`asignado`, arriba).
    if (creacion.tipo === 'entregable' && !creacion.descripcion?.trim()) {
      setErrorCreacion('Escribe la descripción del entregable.');
      return;
    }
    const id = nuevoId();
    const comun = { id, label: creacion.nombre.trim(), responsableId: asignado.id, visible: true };
    let exito: boolean;
    if (creacion.tipo === 'entregable') {
      exito = aplicar([...entregables, { ...comun, estado: estadoCreacion, activities: [],
        ...(creacion.descripcion?.trim() ? { descripcion: creacion.descripcion.trim() } : {}),
        ...(creacion.responsableBanco?.trim() ? { responsableBanco: creacion.responsableBanco.trim() } : {}) }]);
      abrir(id);
    } else {
      const ent = entregables.find(e => e.id === creacion.entId);
      if (!ent || !visibles.some(e => e.id === ent.id)) {
        setErrorCreacion('El entregable ya no está disponible en esta vista.'); return;
      }
      if (creacion.tipo === 'actividad') {
        const tarea = { ...nuevaTarea(comun.label, ent.label, asignado.name, estadoCreacion), id };
        exito = aplicar(entregables.map(e => e.id === ent.id ? { ...e, activities: [...e.activities, { ...comun, etapas: [] }] } : e),
          { ...planActual, tareas: [...planActual.tareas, tarea] });
        setAbiertos(actual => new Set([...actual, ent.id, id]));
      } else {
        if (!visibles.some(e => e.activities.some(a => a.id === creacion.actId))) {
          setErrorCreacion('La actividad ya no está disponible en esta vista.'); return;
        }
        const etapa = etapaConCampos({ ...comun, estado: estadoCreacion, peso: creacion.peso, creada: new Date().toISOString() });
        const error = errorEtapa(etapa);
        if (error) { setErrorCreacion(error); return; }
        exito = cambiarActividad(ent.id, creacion.actId!, a => ({ ...a, etapas: [...(a.etapas ?? []), etapa] }));
        abrir(creacion.actId!);
      }
    }
    if (exito) setCreacion(null);
  }

  function editar(tipo: NonNullable<typeof edicion>['tipo'], entId: string, etiqueta: string, actId?: string, etapaId?: string) {
    const ent = entregables.find(e => e.id === entId);
    const act = ent?.activities.find(a => a.id === actId);
    const etapa = act?.etapas?.find(et => et.id === etapaId);
    const nodo = etapaId ? etapa : actId ? act : ent;
    if (!ent || !nodo || (tipo !== 'notas' && !puedeEditar(nodo))) return;
    setErrorEdicion('');
    if (etapa) setCamposEtapa({ nombreHtml: etapa.nombreHtml ?? htmlDeTexto(etapa.label), inicio: inicioEtapa(etapa),
      fin: etapa.fin ?? '', estado: etapa.estado ?? 'backlog', alerta: etapa.alerta ?? '', tipoIncidencia: etapa.tipoIncidencia ?? '',
      justificacionCierreHtml: etapa.justificacionCierreHtml ?? '' });
    setEdicion({ tipo, entId, actId, etapaId, etiqueta, nombre: nodo.label,
      descripcion: ent.descripcion ?? '', notas: ent.notas ?? '', alerta: etapa?.alerta ?? '', peso: etapa?.peso ?? 0,
      responsableBanco: ent.responsableBanco ?? '' });
  }

  function guardarEdicion(ev: React.FormEvent) {
    ev.preventDefault();
    if (!edicion || pendiente) return;
    const ent = entregables.find(e => e.id === edicion.entId);
    const act = ent?.activities.find(a => a.id === edicion.actId);
    const etapa = act?.etapas?.find(et => et.id === edicion.etapaId);
    const nodo = edicion.etapaId ? etapa : edicion.actId ? act : ent;
    const autorizado = edicion.tipo === 'notas' ? puedeDocumentar(nodo) : puedeEditar(nodo);
    if (!ent || !nodo || !autorizado) {
      setErrorEdicion('El elemento ya no está disponible para editar en esta vista.'); return;
    }
    if (edicion.tipo === 'etapa' && etapa) {
      const error = errorEtapa(etapaConCampos({ ...etapa, peso: edicion.peso }));
      if (error) { setErrorEdicion(error); return; }
    }
    if (edicion.tipo !== 'notas' && (!edicion.nombre.trim()
      || (edicion.tipo === 'etapa' && (!Number.isInteger(edicion.peso) || edicion.peso < 0 || edicion.peso > 100)))) {
      setErrorEdicion('Escribe un nombre y un peso entero entre 0 y 100.'); return;
    }
    const siguientes = entregables.map(e => {
      if (e.id !== ent.id) return e;
      if (edicion.tipo === 'entregable') return { ...e, label: edicion.nombre.trim(), descripcion: edicion.descripcion.trim(),
        responsableBanco: edicion.responsableBanco.trim() || undefined };
      if (edicion.tipo === 'notas') return { ...e, notas: edicion.notas.trim() };
      return { ...e, activities: e.activities.map(a => {
        if (a.id !== edicion.actId) return a;
        if (edicion.tipo === 'actividad') return { ...a, label: edicion.nombre.trim() };
        return { ...a, etapas: (a.etapas ?? []).map(et => et.id === edicion.etapaId
            ? etapaConCampos({ ...et, peso: edicion.peso }) : et) };
      }) };
    });
    if (aplicar(siguientes)) setEdicion(null);
  }

  function pedirEliminacion(entId: string, actId?: string, etapaId?: string) {
    const ent = entregables.find(e => e.id === entId);
    const act = ent?.activities.find(a => a.id === actId);
    const nodo = etapaId ? act?.etapas?.find(et => et.id === etapaId) : actId ? act : ent;
    if (!nodo || !puedeEliminar(nodo) || pendiente) return;
    setErrorOperacion('');
    setEliminacion({ entId, actId, etapaId, nombre: nodo.label, tipo: etapaId ? 'etapa' : actId ? 'actividad' : 'entregable' });
  }

  const entEliminar = entregables.find(e => e.id === eliminacion?.entId);
  const actEliminar = entEliminar?.activities.find(a => a.id === eliminacion?.actId);
  const impedimentoEliminar = !eliminacion ? '' : eliminacion.tipo === 'actividad' && actEliminar
    ? impedimentoActividad(actEliminar) : eliminacion.tipo === 'entregable' && entEliminar
      ? impedimentoEntregable(entEliminar, planActual) : '';

  function eliminarElemento() {
    if (!eliminacion || pendiente || impedimentoEliminar) return;
    const nodo = eliminacion.etapaId ? actEliminar?.etapas?.find(et => et.id === eliminacion.etapaId)
      : eliminacion.actId ? actEliminar : entEliminar;
    if (!nodo || !puedeEliminar(nodo)) { setErrorOperacion('El elemento ya no está disponible para eliminar.'); return; }
    const siguientes = entregables.map(e => e.id !== eliminacion.entId ? e : eliminacion.tipo === 'entregable'
      ? { ...e, visible: false } : { ...e, activities: e.activities.map(a => a.id !== eliminacion.actId ? a
        : eliminacion.tipo === 'actividad' ? { ...a, visible: false }
          : { ...a, etapas: a.etapas?.map(et => et.id === eliminacion.etapaId ? { ...et, visible: false } : et) }) });
    if (aplicar(siguientes)) setEliminacion(null);
  }

  function reintentar() {
    if (aplicar(entregables)) { setCreacion(null); setEdicion(null); setRevision(null); setCierre(null); setEliminacion(null); }
  }

  function etapaConCampos(etapa: EtapaTym): EtapaTym {
    const { fin: _fin, tipoIncidencia: _tipo, ...base } = etapa;
    return { ...base, nombreHtml: sanearNombre(camposEtapa.nombreHtml), label: textoDeHtml(camposEtapa.nombreHtml),
      inicio: camposEtapa.inicio, ...(camposEtapa.estado === 'done' ? { fin: fechaLocal() } : camposEtapa.fin ? { fin: camposEtapa.fin } : {}),
      estado: esEstado(camposEtapa.estado) ? camposEtapa.estado : etapa.estado,
      alerta: camposEtapa.alerta.trim(),
      ...(camposEtapa.estado === 'done' ? { justificacionCierreHtml: sanearNombre(camposEtapa.justificacionCierreHtml) } : {}),
      ...(camposEtapa.tipoIncidencia === 'alerta' || camposEtapa.tipoIncidencia === 'bloqueante' ? { tipoIncidencia: camposEtapa.tipoIncidencia } : {}) };
  }

  function cambiarEstadoEtapa(entId: string, actId: string, etapa: EtapaTym, estado: EstadoTarea) {
    if (!puedeEstado(etapa) || pendiente) return;
    if (estado === 'done') {
      if (puedeFinalizar(etapa)) setCierre({ entId, actId, etapa });
      return;
    }
    if (estado === 'review') {
      if (!puedeIncidencia(etapa)) return;
      setErrorRevision('');
      setRevision({ entId, actId, etapa, alerta: etapa.alerta ?? '', tipoIncidencia: etapa.tipoIncidencia ?? '' }); return;
    }
    cambiarActividad(entId, actId, a => ({ ...a, etapas: a.etapas?.map(et => et.id === etapa.id ? { ...et, estado } : et) }));
  }

  function selectorEstadoEtapa(nodo: { id?: string; responsableId?: string }, valor: EstadoTarea, label: string, guardar: (estado: EstadoTarea) => void) {
    if (!puedeEstado(nodo)) {
      const estado = estadoDe(valor);
      return <span style={{ ...badge, background: estado.fondo, color: estado.texto }}>{estado.label}</span>;
    }

    return <label style={{ fontSize: 11, color: '#64748b', minWidth: 0, maxWidth: '100%' }}>Estado{' '}
      <select aria-label={`Estado ${label}`} value={valor} disabled={!!pendiente}
        onChange={ev => { if (!pendiente && puedeEstado(nodo) && esEstado(ev.target.value)) guardar(ev.target.value); }}
        style={{ ...campo, minHeight: 36, maxWidth: '100%' }}>
        {ESTADOS.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
      </select>
    </label>;
  }

  function estadoPadre(nodo: EntregableTym | ActividadTym, valor: EstadoTarea, label: string, finalizar: () => void, impedimento: string) {
    const estado = estadoDe(valor);
    return <>
      <span aria-label={`Estado ${label}`} style={{ ...badge, background: estado.fondo, color: estado.texto }}>{estado.label}</span>
      {valor !== 'done' && puedeFinalizar(nodo) && !impedimento && <button type="button" disabled={!!pendiente}
        aria-label={`Finalizar ${label}`} onClick={finalizar}
        style={{ ...accion, borderColor: '#15803d', color: '#166534' }}>
        <CheckCircle2 size={ICONO.linea} aria-hidden="true"/>Finalizar
      </button>}
    </>;
  }

  function responsable(nodo: { id?: string; responsableId?: string }, label: string, asignar: (id: string) => void) {
    const nombre = equipo.find(u => u.id === nodo.responsableId)?.name;
    if (!puedeAsignar(nodo)) return <span style={badge}>Responsable: {nombre ?? 'Sin asignar'}</span>;
    const opciones = equipo;
    return <label style={{ fontSize: 11, color: '#64748b', minWidth: 0, maxWidth: '100%', flex: '0 1 220px', display: 'flex', flexWrap: 'wrap', gap: 4 }}>Responsable{' '}
      <select aria-label={`Responsable ${label}`} value={nombre ? nodo.responsableId : ''} disabled={!!pendiente}
        onChange={ev => {
          if (!pendiente && puedeAsignar(nodo) && opciones.some(u => u.id === ev.target.value)) asignar(ev.target.value);
        }} style={{ ...campo, width: '100%', maxWidth: '100%', boxSizing: 'border-box', minHeight: 36 }}>
        {!nombre && <option value="">Sin asignar</option>}
        {opciones.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    </label>;
  }

  function tareaPara(act: ActividadTym, ent: EntregableTym) {
    return planActual.tareas.find(t => t.id === act.id)
      ?? { ...nuevaTarea(act.label, ent.label, equipo.find(u => u.id === act.responsableId)?.name), id: act.id! };
  }

  const entAbierto = entregables.find(e => e.activities.some(a => a.id === abierta));
  const actAbierta = entAbierto?.activities.find(a => a.id === abierta);
  const tareaAbierta = entAbierto && actAbierta && puedeAvance(actAbierta) ? tareaPara(actAbierta, entAbierto) : null;

  function guardarAvance(cambios: { pct: number; estado: EstadoTarea; responsable?: string; responsableId?: string }, nota: string) {
    if (!actAbierta || !entAbierto || !tareaAbierta || !puedeAvance(actAbierta) || !esEstado(cambios.estado)) return;
    const cambiaResponsable = cambios.responsableId !== actAbierta.responsableId;
    const candidatos = equipo.filter(u => u.id === cambios.responsableId
      && (!cambiaResponsable || puedeAsignarTym(usuario, plan.projectId)));
    if (candidatos.length !== 1) {
      setErrorGuardado('Selecciona un integrante T&M válido del proyecto.');
      return;
    }
    const id = candidatos[0].id;
    const base = planActual.tareas.some(t => t.id === tareaAbierta.id) ? planActual
      : { ...planActual, tareas: [...planActual.tareas, tareaAbierta] };
    const siguiente = entregables.map(e => ({ ...e, activities: e.activities.map(a =>
      a.id === actAbierta.id ? { ...a, responsableId: id } : a) }));
    if (aplicar(siguiente, conAvance(base, tareaAbierta.id, {
      pct: cambios.pct, estado: tareaAbierta.estado, responsable: candidatos[0].name,
    }, usuario.name, nota))) setAbierta(null);
  }

  return (
    <section aria-label="Detalle del proyecto">
      {!inicial.error && puedeTym(usuario, plan.projectId, 'tym.report.email') && <ReporteCorreoTym projectId={plan.projectId} entregables={entregables} personaId={personaId}
        usuario={usuario} bloqueado={!!pendiente || pendienteKanban || bloqueado}
        desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta}/>}
      <div role="tablist" aria-label="Vistas del proyecto" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18, borderBottom: '1px solid #e2e8f0', paddingBottom: 8 }}>
        {pestanas.map((tab, i) => (
          <button key={tab.id} type="button" role="tab" id={`tym-tab-${tab.id}`}
            disabled={!!pendiente || pendienteKanban}
            aria-controls={`tym-panel-${tab.id}`} aria-selected={pestana === tab.id} tabIndex={pestana === tab.id ? 0 : -1}
            onClick={() => setPestana(tab.id)}
            onKeyDown={ev => {
              let siguiente: number;
              if (ev.key === 'ArrowRight') siguiente = (i + 1) % pestanas.length;
              else if (ev.key === 'ArrowLeft') siguiente = (i + pestanas.length - 1) % pestanas.length;
              else if (ev.key === 'Home') siguiente = 0;
              else if (ev.key === 'End') siguiente = pestanas.length - 1;
              else return;
              ev.preventDefault();
              setPestana(pestanas[siguiente].id);
              document.getElementById(`tym-tab-${pestanas[siguiente].id}`)?.focus();
            }}
            style={{ ...accion, borderColor: pestana === tab.id ? '#0d9488' : 'transparent', background: pestana === tab.id ? '#0d9488' : 'transparent', color: pestana === tab.id ? '#fff' : '#64748b' }}>
            {tab.nombre}
          </button>
        ))}
      </div>
      {pestanas.filter(tab => tab.id !== pestana).map(tab => (
        <div key={tab.id} role="tabpanel" id={`tym-panel-${tab.id}`} aria-labelledby={`tym-tab-${tab.id}`} hidden/>
      ))}
      <div role="tabpanel" id={`tym-panel-${pestana}`} aria-labelledby={`tym-tab-${pestana}`} tabIndex={0}>
      {errorGuardado && <div role="alert" style={{ padding: 14, marginBottom: 16, border: `1px solid ${ESTADO_UI.bloqueo.borde}`, borderRadius: 8, color: ESTADO_UI.bloqueo.texto, background: ESTADO_UI.bloqueo.fondo }}>
        No se pudieron guardar o cargar los cambios: {errorGuardado} Los cambios visibles sin guardar se perderán al salir.
        {!inicial.error && !soloLectura && <button type="button" onClick={reintentar} style={{ ...accion, marginLeft: 10 }}>Reintentar guardado</button>}
      </div>}
      {!errorGuardado && guardado && <p role="status" style={{ fontSize: 12, color: '#15803d' }}>Cambios guardados en este navegador.</p>}
      {errorOperacion && <p role="alert" className="text-sm text-red-700">{errorOperacion}</p>}
      {!inicial.error && !soloLectura && <SeguimientoTym entregables={visibles} equipo={equipo} umbralDias={umbralDias}/>}
      {soloLectura ? !inicial.error && <HistoricoTym entregables={entregables} equipo={equipo} personaId={personaId}
        desde={desde} hasta={hasta} usuario={usuario} projectId={plan.projectId} umbralDias={umbralDias} plan={planActual}
        onVerDetalle={abrirDetalle}/>
        : pestana === 'kanban' ? <KanbanTym plan={planActual} entregables={visibles} usuario={usuario}
        bloqueado={!!pendiente || bloqueado} personaId={personaId} personal={personal} onPendiente={setPendienteKanban} umbralDias={umbralDias}/> : <>
      {panorama && <p className="mb-3 text-xs text-slate-600">Panorama General es de consulta.
        {puedeAsignarTym(usuario, plan.projectId) ? ' Puedes cambiar responsables en Tareas Activas.' : ' Las acciones dependen de tus permisos sobre cada elemento.'}
      </p>}
      {soloLectura && <p className="mb-3 text-xs text-slate-600">Este reporte refleja la estructura actual, no versiones históricas guardadas.</p>}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h2 style={TITULO_TARJETA}>{soloLectura ? 'Reporte Histórico' : 'Detalle del proyecto'}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>Entregables, actividades y etapas de avance · sin cronograma</p>
        </div>
        {puedeCrear && <button type="button" disabled={!!pendiente} onClick={agregarEntregable} style={{ ...accion, background: '#0d9488', color: '#fff', borderColor: '#0d9488' }}>
          <Plus size={ICONO.linea}/> Agregar entregable
        </button>}
      </div>

      {!activas.length && !inicial.error && (
        <p style={{ padding: 32, textAlign: 'center', fontSize: 13, color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: 10 }}>
          {visibles.length ? 'No hay tareas activas: todo lo visible está finalizado. Lo cerrado se consulta en Reporte Histórico.'
            : panorama ? 'Este proyecto todavía no tiene entregables para mostrar.' : 'No hay elementos asignados a esta persona. Puedes crear su primer entregable desde Tareas Activas.'}
        </p>
      )}
      {activas.map((ent, ei) => (
        <section key={ent.id} aria-label={`Entregable ${ei + 1}`} className="mb-4 min-w-0 rounded-xl border border-slate-200 border-l-4 bg-white"
          style={{ borderLeftColor: colorIncidencias(ent.activities.flatMap(a => a.etapas ?? [])) }}>
          <div className="flex flex-wrap items-start gap-3 p-4 sm:p-5">
            {!soloLectura && <button type="button" aria-label={`Desplegar entregable ${ei + 1}`} aria-expanded={abiertos.has(ent.id)} aria-controls={`contenido-${ent.id}`} onClick={() => alternar(ent.id)} style={{ ...desplegar, color: '#475569' }}>
              {abiertos.has(ent.id) ? <ChevronDown size={16} aria-hidden="true"/> : <ChevronRight size={16} aria-hidden="true"/>}
            </button>}
            <div className="min-w-0 flex-[1_1_240px]">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0 min-w-0 text-base font-bold text-slate-900 [overflow-wrap:anywhere]">{ent.label || 'Sin nombre'}</h3>
                <span style={{ ...badge, background: estadoDe(ent.estado ?? 'backlog').fondo, color: estadoDe(ent.estado ?? 'backlog').texto }}>
                  {estadoDe(ent.estado ?? 'backlog').label}
                </span>
              </div>
              {ent.descripcion && <p className="mt-1 mb-0 text-sm leading-relaxed text-slate-600"><TextoTym>{ent.descripcion}</TextoTym></p>}
              {ent.responsableBanco && <p className="mt-1 mb-0 text-sm text-slate-600">
                <strong className="font-semibold">Responsable banco:</strong> <span className="[overflow-wrap:anywhere]">{ent.responsableBanco}</span>
              </p>}
              <div className="mt-2"><ResumenIncidencias etapas={ent.activities.flatMap(a => a.etapas ?? [])}/></div>
            </div>
            <div className="ml-auto flex max-w-full flex-wrap gap-2">
              {puedeEditar(ent) && <button type="button" aria-label={`Editar entregable ${ei + 1}`} disabled={!!pendiente}
                onClick={() => editar('entregable', ent.id, `entregable ${ei + 1}`)} style={accion}><Pencil size={ICONO.linea} aria-hidden="true"/>Editar</button>}
              {buscarTarjeta('entregable', ent.id) && <button type="button" aria-label={`Ver detalle del entregable ${ei + 1}`}
                onClick={() => abrirDetalle('entregable', ent.id)} style={accion}>Ver detalle</button>}
              {puedeEliminar(ent) && !impedimentoEntregable(ent, planActual) && <button type="button" aria-label={`Eliminar entregable ${ei + 1}`} disabled={!!pendiente}
                onClick={() => pedirEliminacion(ent.id)} style={{ ...accion, borderColor: '#b91c1c', background: '#b91c1c', color: '#fff' }}><Trash2 size={ICONO.linea} aria-hidden="true"/>Eliminar</button>}
              {!soloLectura && <button type="button" aria-label={`Notas del entregable ${ei + 1}`}
                onClick={() => editar('notas', ent.id, `entregable ${ei + 1}`)} style={accion}><MessageSquare size={ICONO.linea} aria-hidden="true"/>Notas</button>}
              {puedeCrear && <button type="button" disabled={!!pendiente} onClick={() => agregarActividad(ent.id)} style={accion}><Plus size={ICONO.linea} aria-hidden="true"/> Agregar actividad</button>}
            </div>
            <div className="flex w-full min-w-0 flex-wrap items-center gap-3">
              {responsable(ent, `del entregable ${ei + 1}`, id =>
                aplicar(entregables.map(e => e.id === ent.id ? reasignarEntregable(e, id) : e)))}
              {estadoPadre(ent, ent.estado ?? 'backlog', `del entregable ${ei + 1}`, () =>
                aplicar(entregables.map(e => e.id === ent.id ? { ...e, estado: 'done' } : e)),
              impedimentoEntregable(ent, planActual))}
              {!panorama && !puedeEditar(ent) && !soloLectura && <span style={badge}>Contexto · acciones según permisos</span>}
              <span style={badge}>{ent.activities.length} {ent.activities.length === 1 ? 'actividad' : 'actividades'}</span>
            </div>
            {soloLectura && ent.notas && <div role="note" className="w-full min-w-0 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
              <strong>Notas del entregable: </strong><TextoTym>{ent.notas}</TextoTym>
            </div>}
          </div>
          {(soloLectura || abiertos.has(ent.id)) && (
            <div id={`contenido-${ent.id}`} className="min-w-0 border-t border-slate-100 p-3 sm:p-5">
              {!ent.activities.length && <p style={{ margin: '8px 0', color: '#64748b', fontSize: 12 }}>{soloLectura ? 'Sin actividades.' : 'Sin actividades. Agrega una actividad a este entregable.'}</p>}
              {ent.activities.map((act, ai) => {
                const tarea = planActual.tareas.find(t => t.id === act.id);
                // Tareas Activas enseña solo lo que sigue abierto, acordado con Omar por
                // correo el 2 de diciembre: las etapas finalizadas se consultan en el
                // Reporte Histórico. El peso sigue sumándose sobre TODAS las etapas de la
                // actividad (`completa`), porque el 100% no cambia al cerrar una etapa.
                const etapasActividad = (act.etapas ?? []).filter(et => et.estado !== 'done');
                const finalizadasOcultas = (act.etapas ?? []).length - etapasActividad.length;
                const completa = entregables.find(e => e.id === ent.id)!.activities.find(a => a.id === act.id)!;
                const total = (completa.etapas ?? []).filter(esVisible).reduce((s, et) => s + et.peso, 0);
                const correcto = total === 100;
                return (
                  <section key={act.id} aria-label={`Actividad ${ei + 1}.${ai + 1}`}
                    className="mb-4 ml-1 min-w-0 rounded-r-lg border-l-2 pl-2 sm:ml-4 sm:pl-4"
                    style={{ borderLeftColor: colorIncidencias(etapasActividad) }}>
                    <div className="flex flex-wrap items-center gap-2 py-3">
                      {!soloLectura && <button type="button" aria-label={`Desplegar actividad ${ei + 1}.${ai + 1}`} aria-expanded={abiertos.has(act.id)} aria-controls={`contenido-${act.id}`} onClick={() => alternar(act.id)} style={{ ...desplegar, color: '#0d9488' }}>
                        {abiertos.has(act.id) ? <ChevronDown size={ICONO.linea}/> : <ChevronRight size={ICONO.linea}/>}
                      </button>}
                      <Folder size={ICONO.accion} className="shrink-0 text-amber-800" aria-hidden="true"/>
                      <h4 style={{ ...texto, margin: 0, fontSize: 14, fontWeight: 600 }}><TextoTym>{act.label || 'Sin nombre'}</TextoTym></h4>
                      <ResumenIncidencias etapas={etapasActividad}/>
                      {responsable(act, `de la actividad ${ei + 1}.${ai + 1}`, id =>
                        cambiarActividad(ent.id, act.id!, a => reasignarActividad(a, id)))}
                      {estadoPadre(act, tarea?.estado ?? 'backlog', `de la actividad ${ei + 1}.${ai + 1}`, () => {
                        const base = tarea ? planActual : { ...planActual, tareas: [...planActual.tareas, tareaPara(act, ent)] };
                        aplicar(entregables, { ...base, tareas: base.tareas.map(t => t.id === act.id ? { ...t, estado: 'done' } : t) });
                      }, impedimentoActividad(completa))}
                      {!panorama && !puedeEditar(act) && !soloLectura && <span style={badge}>Contexto · acciones según permisos</span>}
                      {tarea ? (
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>{tarea.pct}%</span>
                      ) : <span style={{ ...badge, background: ESTADO_UI.neutro.fondo, color: '#64748b' }}>Sin seguimiento</span>}
                      <div className="ml-auto flex max-w-full flex-wrap gap-2">
                        {buscarTarjeta('actividad', act.id!) && <button type="button" style={accion}
                          aria-label={`Ver detalle de la actividad ${ei + 1}.${ai + 1}`}
                          onClick={() => abrirDetalle('actividad', act.id!)}>Ver detalle</button>}
                        {puedeEditar(act) && <button type="button" style={accion} disabled={!!pendiente}
                          aria-label={`Editar actividad ${ei + 1}.${ai + 1}`} onClick={() => editar('actividad', ent.id, `actividad ${ei + 1}.${ai + 1}`, act.id)}><Pencil size={ICONO.linea} aria-hidden="true"/>Editar</button>}
                        {puedeEliminar(act) && !impedimentoActividad(completa) && <button type="button" style={{ ...accion, borderColor: '#b91c1c', background: '#b91c1c', color: '#fff' }} disabled={!!pendiente}
                          aria-label={`Eliminar actividad ${ei + 1}.${ai + 1}`} onClick={() => pedirEliminacion(ent.id, act.id)}><Trash2 size={ICONO.linea} aria-hidden="true"/>Eliminar</button>}
                        {puedeAvance(act) && <button type="button" style={accion} disabled={!!pendiente} onClick={() => { if (puedeAvance(act)) setAbierta(act.id!); }} aria-label={`Actualizar avance de ${act.label}`}>Actualizar avance</button>}
                        {puedeCrear && <button type="button" disabled={!!pendiente} onClick={() => agregarEtapa(ent.id, act.id!)} style={accion}><Plus size={ICONO.linea} aria-hidden="true"/> Agregar etapa</button>}
                      </div>
                    </div>
                    {(soloLectura || abiertos.has(act.id)) && (
                      <div id={`contenido-${act.id}`} className="min-w-0 border-t border-slate-100 bg-slate-50/50 px-2 py-3 sm:px-3">
                        {tarea && <p style={{ margin: '0 0 10px', color: '#64748b', fontSize: 12 }}>Responsable: {tarea.responsable || 'Sin asignar'}</p>}
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                          <strong style={{ fontSize: 12, color: '#475569' }}>Etapas de avance</strong>
                          {(completa.etapas?.length ?? 0) > 0 && <span role="status" style={{ fontSize: 11, fontWeight: 600, color: correcto ? '#15803d' : '#dc2626' }}>
                            {correcto ? 'Suma correcta: 100%' : `Las etapas suman ${total}%; deben sumar 100%`}
                            {!panorama && completa.etapas?.length !== etapasActividad.length && ' · total de toda la actividad'}
                          </span>}
                        </div>
                        {!etapasActividad.length && <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>{
                          finalizadasOcultas
                            ? `Todas las etapas de esta actividad están finalizadas (${finalizadasOcultas}). Puedes consultarlas en el Reporte Histórico.`
                            : soloLectura ? 'Sin etapas.' : 'Sin etapas. Agrega etapas para definir su distribución porcentual.'
                        }</p>}
                        {!!etapasActividad.length && !!finalizadasOcultas && <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                          {finalizadasOcultas === 1 ? '1 etapa finalizada no se muestra aquí' : `${finalizadasOcultas} etapas finalizadas no se muestran aquí`}; quedan en el Reporte Histórico.
                        </p>}
                        <ol className="m-0 list-none divide-y divide-slate-200 p-0">
                        {etapasActividad.map((et, eti) => (
                          <li key={et.id} className="min-w-0 py-4">
                            <div className="flex min-w-0 flex-wrap items-start gap-3">
                              <span className="pt-0.5 text-xs text-slate-500">{eti + 1}.</span>
                              <div className="min-w-0 flex-[1_1_200px]">
                                <NombreEtapa etapa={et}/>
                                <div className="mt-2"><FechasEtapa etapa={et}/></div>
                                <div className="mt-2"><AntiguedadEstado etapa={et} ahora={ahoraTym} umbralDias={umbralDias}
                                  onJustificar={soloLectura ? undefined : (() => { const t = buscarTarjeta('etapa', et.id); if (t) setJustificar(t); })}/></div>
                                <EvidenciaCierre etapa={et}/>
                                {et.estado === 'review' && !incidenciaCompleta(et) && <p role="note" className="mt-2 text-xs text-slate-600">Revisión pendiente de completar</p>}
                                {et.estado === 'review' && incidenciaCompleta(et) && <div role="note" className={`mt-3 flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed ${et.tipoIncidencia === 'bloqueante' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                                  <AlertTriangle size={ICONO.accion} className="mt-0.5 shrink-0" aria-hidden="true"/>
                                  <p className="m-0 min-w-0"><strong>{et.tipoIncidencia === 'bloqueante' ? 'Bloqueante' : 'Alerta'}: </strong><TextoTym>{et.alerta!}</TextoTym></p>
                                </div>}
                              </div>
                              {(puedeEditar(et) || puedeEliminar(et)) && <div className="ml-auto flex max-w-full flex-wrap gap-2">
                                {buscarTarjeta('etapa', et.id) && <button type="button" style={accion}
                                  aria-label={`Ver detalle de la etapa ${ei + 1}.${ai + 1}.${eti + 1}`}
                                  onClick={() => abrirDetalle('etapa', et.id)}>Ver detalle</button>}
                                {puedeEditar(et) && <button type="button" style={accion} disabled={!!pendiente} aria-label={`Editar etapa ${ei + 1}.${ai + 1}.${eti + 1}`}
                                  onClick={() => editar('etapa', ent.id, `etapa ${ei + 1}.${ai + 1}.${eti + 1}`, act.id, et.id)}><Pencil size={ICONO.linea} aria-hidden="true"/>Editar</button>
                                }
                                {puedeEliminar(et) && <button type="button" style={{ ...accion, borderColor: '#b91c1c', background: '#b91c1c', color: '#fff' }} disabled={!!pendiente} aria-label={`Eliminar etapa ${ei + 1}.${ai + 1}.${eti + 1}`}
                                  onClick={() => pedirEliminacion(ent.id, act.id, et.id)}><Trash2 size={ICONO.linea} aria-hidden="true"/>Eliminar</button>}
                              </div>}
                              {!puedeEditar(et) && !puedeEliminar(et) && buscarTarjeta('etapa', et.id) && <button type="button" style={accion}
                                aria-label={`Ver detalle de la etapa ${ei + 1}.${ai + 1}.${eti + 1}`}
                                onClick={() => abrirDetalle('etapa', et.id)}>Ver detalle</button>}
                            </div>
                            <div className="mt-3 flex min-w-0 flex-wrap items-center gap-3">
                            {responsable(et, `de la etapa ${ei + 1}.${ai + 1}.${eti + 1}`, id =>
                              cambiarActividad(ent.id, act.id!, a => ({ ...a, etapas: (a.etapas ?? []).map(e => e.id === et.id ? { ...e, responsableId: id } : e) })))}
                            {selectorEstadoEtapa(et, et.estado ?? 'backlog', `de la etapa ${ei + 1}.${ai + 1}.${eti + 1}`, estado =>
                              cambiarEstadoEtapa(ent.id, act.id!, et, estado))}
                            {!puedeEditar(et) ? <span style={{ fontSize: 12, color: '#64748b' }}>Peso: {et.peso}%</span> : <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#64748b' }}>
                              Peso
                              <input aria-label={`Peso de la etapa ${ei + 1}.${ai + 1}.${eti + 1}`} type="number" min={0} max={100} step={1} value={et.peso} disabled={!!pendiente}
                                style={{ ...campo, flex: '0 0 auto', width: 65, textAlign: 'center', fontWeight: 600 }}
                                onChange={ev => {
                                  if (pendiente || !puedeEditar(et)) return;
                                  const peso = Math.min(100, Math.max(0, Math.round(Number(ev.target.value) || 0)));
                                  cambiarActividad(ent.id, act.id!, a => ({ ...a, etapas: (a.etapas ?? []).map(e => e.id === et.id ? { ...e, peso } : e) }));
                                }}/>
                              %
                            </label>}
                            </div>
                          </li>
                        ))}
                        </ol>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </section>
      ))}
      </>}
      </div>
      {creacion && puedeCrear && <DialogoTym titulo={`Crear ${creacion.tipo}`} onCerrar={() => setCreacion(null)}>
        <form onSubmit={crearElemento} className="grid min-w-0 gap-4">
          {creacion.tipo !== 'etapa' && <label>Nombre
            <input aria-label="Nombre del nuevo elemento" required value={creacion.nombre} disabled={!!pendiente}
              onChange={ev => setCreacion({ ...creacion, nombre: ev.target.value })} style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
          </label>}
          {creacion.tipo === 'etapa' && <CamposEtapaTym value={camposEtapa} onChange={c => setCamposEtapa({ ...camposEtapa, ...c })}
            disabled={!!pendiente} nombreLabel="Nombre de la nueva etapa"/>}
          {creacion.tipo === 'entregable' && <label>Descripción <span className="text-xs text-rose-600">(obligatoria)</span>
            <textarea aria-label="Descripción del entregable" rows={3} required value={creacion.descripcion ?? ''} disabled={!!pendiente}
              placeholder="Describe el alcance o propósito del entregable"
              onChange={ev => setCreacion({ ...creacion, descripcion: ev.target.value })}
              style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6, resize: 'vertical', fontFamily: 'inherit' }}/>
            <span className="text-xs text-slate-500">Se mostrará como subtítulo bajo el nombre.</span>
          </label>}
          {creacion.tipo === 'entregable' && <label>Responsable banco <span className="text-xs text-slate-500">(opcional)</span>
            <input aria-label="Responsable banco del entregable" value={creacion.responsableBanco ?? ''} disabled={!!pendiente}
              placeholder="Nombre de la contraparte en el banco"
              onChange={ev => setCreacion({ ...creacion, responsableBanco: ev.target.value })}
              style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
            <span className="text-xs text-slate-500">A quién se le entrega del lado del banco.</span>
          </label>}
          {creacion.tipo !== 'etapa' && <label>Estado
            <select aria-label="Estado del nuevo elemento" required value={creacion.estado} disabled={!!pendiente}
              onChange={ev => setCreacion({ ...creacion, estado: ev.target.value })} style={{ ...campo, width: '100%', marginTop: 6 }}>
              {ESTADOS.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
          </label>}
          {puedeCrearCualquiera ? <label>Responsable
            <select aria-label="Responsable del nuevo elemento" required value={creacion.responsableId} disabled={!!pendiente}
              onChange={ev => setCreacion({ ...creacion, responsableId: ev.target.value })} style={{ ...campo, width: '100%', marginTop: 6 }}>
              {equipo.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label> : <p className="m-0 text-sm text-slate-600"><strong>Responsable:</strong> {usuario.name}</p>}
          {creacion.tipo === 'etapa' && <><label>Peso (%)
            <input aria-label="Peso de la nueva etapa" type="number" min={0} max={100} step={1} required value={creacion.peso} disabled={!!pendiente}
              onChange={ev => setCreacion({ ...creacion, peso: Number(ev.target.value) })} style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
          </label></>}
          {errorCreacion && <p role="alert" style={{ color: '#b91c1c' }}>{errorCreacion}</p>}
          {errorGuardado && <p role="alert" className="m-0 text-sm text-red-700">{errorGuardado} Los cambios visibles están pendientes de guardado.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setCreacion(null)} style={accion}>Cancelar</button>
            {pendiente && errorGuardado && <button type="button" onClick={reintentar} style={accion}>Reintentar guardado</button>}
            <button type="submit" disabled={!creacion.nombre.trim() || !esEstado(creacion.tipo === 'etapa' ? camposEtapa.estado : creacion.estado) || !!pendiente
              || (creacion.tipo === 'entregable' && !creacion.descripcion?.trim())} style={accion}>Crear elemento</button>
          </div>
        </form>
      </DialogoTym>}
      {edicion && <DialogoTym titulo={`${edicion.tipo === 'notas' ? 'Notas del' : 'Editar'} ${edicion.etiqueta}`}
        onCerrar={() => setEdicion(null)}>
        <form onSubmit={guardarEdicion} className="grid min-w-0 gap-4">
          {edicion.tipo === 'notas' ? (
            puedeDocumentar(entregables.find(e => e.id === edicion.entId) ?? {}) ? <label>Notas del entregable
              <textarea aria-label="Notas del entregable" rows={6} disabled={!!pendiente} value={edicion.notas}
                onChange={ev => setEdicion({ ...edicion, notas: ev.target.value })}
                style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6, resize: 'vertical', fontFamily: 'inherit' }}/>
              <span className="text-xs text-slate-500">Solo en este navegador. No modifica los comentarios del Kanban.</span>
            </label> : <div role="note" className="text-sm leading-relaxed text-slate-600"><TextoTym>{edicion.notas || 'Sin notas.'}</TextoTym></div>
          ) : <>
            {edicion.tipo !== 'etapa' && <label>Nombre
              <input aria-label={`Nombre ${edicion.tipo === 'actividad' ? 'de la' : 'del'} ${edicion.etiqueta}`}
                required value={edicion.nombre} disabled={!!pendiente}
                onChange={ev => setEdicion({ ...edicion, nombre: ev.target.value })}
                style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
            </label>}
            {edicion.tipo === 'etapa' && <CamposEtapaTym value={camposEtapa} onChange={c => setCamposEtapa({ ...camposEtapa, ...c })}
              disabled={!!pendiente} nombreLabel={`Nombre de la ${edicion.etiqueta}`}/>}
            {edicion.tipo === 'entregable' && <label>Descripción (opcional)
              <textarea aria-label="Descripción del entregable" rows={3} value={edicion.descripcion} disabled={!!pendiente}
                onChange={ev => setEdicion({ ...edicion, descripcion: ev.target.value })}
                style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6, resize: 'vertical', fontFamily: 'inherit' }}/>
            </label>}
            {edicion.tipo === 'entregable' && <label>Responsable banco (opcional)
              <input aria-label="Responsable banco del entregable" value={edicion.responsableBanco} disabled={!!pendiente}
                placeholder="Nombre de la contraparte en el banco"
                onChange={ev => setEdicion({ ...edicion, responsableBanco: ev.target.value })}
                style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
            </label>}
            {edicion.tipo === 'etapa' && <>
              <label>Peso (%)
                <input aria-label="Peso de la etapa" type="number" min={0} max={100} step={1} required value={edicion.peso} disabled={!!pendiente}
                  onChange={ev => setEdicion({ ...edicion, peso: Number(ev.target.value) })}
                  style={{ ...campo, width: '100%', boxSizing: 'border-box', marginTop: 6 }}/>
              </label>
            </>}
          </>}
          {errorEdicion && <p role="alert" className="m-0 text-sm text-red-700">{errorEdicion}</p>}
          {errorGuardado && <p role="alert" className="m-0 text-sm text-red-700">{errorGuardado} Los cambios visibles están pendientes de guardado.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" style={accion} onClick={() => setEdicion(null)}>{edicion.tipo === 'notas' ? 'Cerrar' : 'Cancelar'}</button>
            {pendiente && errorGuardado && <button type="button" onClick={reintentar} style={accion}>Reintentar guardado</button>}
            {(edicion.tipo !== 'notas' || puedeDocumentar(entregables.find(e => e.id === edicion.entId) ?? {})) &&
              <button type="submit" disabled={!!pendiente} style={accion}>
                Guardar cambios
              </button>}
          </div>
        </form>
      </DialogoTym>}
      {eliminacion && <EliminarTym tipo={eliminacion.tipo} nombre={eliminacion.nombre}
        error={errorOperacion || errorGuardado} pendiente={!!pendiente}
        onCerrar={() => setEliminacion(null)} onConfirmar={eliminarElemento} onReintentar={reintentar}/>}
      {detalleTarjeta && contextoDetalle && <DetalleTarjetaTym key={detalleTarjeta.id}
        tarjeta={detalleTarjeta} {...contextoDetalle} usuario={usuario} soloLectura={soloLectura}
        bloqueado={bloqueado || !!pendiente} personal={personal}
        onGuardado={() => setDetalleTarjeta(buscarTarjeta(detalleTarjeta.tym!.tipo, detalleTarjeta.tym!.nodoId) ?? null)}
        onCerrar={() => setDetalleTarjeta(null)}/>}
      {justificar && (() => {
        const etapa = entregables.flatMap(e => e.activities).flatMap(a => a.etapas ?? []).find(et => et.id === justificar.tym?.nodoId);
        return etapa ? <JustificarSinCambioTym key={justificar.id} tarjeta={justificar} etapa={etapa} usuario={usuario} ahora={ahoraTym}
          onGuardado={() => {}}
          onCerrar={() => setJustificar(null)}/> : null;
      })()}
      {cierre && <CierreEtapaTym etapa={cierre.etapa} onCerrar={() => setCierre(null)} pendiente={!!pendiente}
        errorExterno={errorGuardado} onReintentar={reintentar} onConfirmar={justificacionCierreHtml => {
          if (!puedeFinalizar(cierre.etapa) || pendiente) { setErrorGuardado('La etapa ya no está disponible para finalizar.'); return false; }
          return cambiarActividad(cierre.entId, cierre.actId, a => ({ ...a, etapas: a.etapas?.map(et =>
            et.id === cierre.etapa.id ? { ...et, estado: 'done', justificacionCierreHtml } : et) }));
        }}/>}
      {revision && <DialogoTym titulo="Pasar etapa a Revisión" onCerrar={() => setRevision(null)}>
        <form className="grid gap-4" onSubmit={ev => {
          ev.preventDefault();
          const etapa = { ...revision.etapa, estado: 'review' as const, alerta: revision.alerta.trim(),
            tipoIncidencia: revision.tipoIncidencia === 'alerta' ? 'alerta' as const : revision.tipoIncidencia === 'bloqueante' ? 'bloqueante' as const : undefined };
          if (!incidenciaCompleta(etapa)) { setErrorRevision('Selecciona el tipo y escribe una justificación.'); return; }
          if (!puedeEstado(etapa) || !puedeIncidencia(etapa)) { setErrorRevision('Ya no puedes gestionar la revisión de esta etapa.'); return; }
          if (cambiarActividad(revision.entId, revision.actId, a => ({ ...a, etapas: a.etapas?.map(et => et.id === etapa.id
            ? { ...et, estado: 'review', alerta: etapa.alerta, tipoIncidencia: etapa.tipoIncidencia } : et) }))) setRevision(null);
        }}>
          <CamposIncidencia alerta={revision.alerta} tipoIncidencia={revision.tipoIncidencia} disabled={!!pendiente}
            onChange={c => setRevision({ ...revision, ...c })}/>
          {(errorRevision || errorGuardado) && <p role="alert" className="text-sm text-red-700">{errorRevision || errorGuardado}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" style={accion} onClick={() => setRevision(null)}>Cancelar</button>
            {pendiente && <button type="button" style={accion} onClick={reintentar}>Reintentar guardado</button>}
            <button type="submit" style={accion} disabled={!!pendiente}>Confirmar Revisión</button>
          </div>
        </form>
      </DialogoTym>}
      {tareaAbierta && actAbierta && <React.Fragment key={tareaAbierta.id}><PanelAvance plan={planActual} tarea={tareaAbierta}
        error={errorOperacion || errorGuardado}
        equipoPermitido={equipo}
        responsableId={actAbierta.responsableId} puedeReasignar={puedeAsignarTym(usuario, plan.projectId)}
        onGuardar={guardarAvance} onCerrar={() => setAbierta(null)}/></React.Fragment>}
    </section>
  );
}
