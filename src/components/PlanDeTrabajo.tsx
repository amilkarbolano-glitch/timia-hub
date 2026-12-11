import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  AlertTriangle, CheckCircle, Clock, ChevronRight, ChevronDown,
  FileDown, X, Users, Check, LayoutList, Search, ExternalLink,
  Plus, Trash2, Printer, Pencil, Mail, MessageSquare, Link2, Copy,
} from 'lucide-react';
import { PROJECTS, useAuth, canAccess, canInProject } from '../contexts/AuthContext';
import { puedeRenombrarProyecto } from '../lib/permissions';
import { FlowStepper } from './SetupProject';
import ImpactPicker, { ImpactChips, impactLabel, type PlanOutline } from './ImpactPicker';
import { HiloBadge, HiloPanel, HiloForm, hilosDeActividad, ResponsableInput, ResponsableChip, usuariosDeProyecto } from './HilosCorreo';
import GenerarCorreo from './GenerarCorreo';
import { persist, persistSet } from '../lib/persist';
import { pathFor } from '../lib/routes';
import { urlDeLink, ticketDeLink, lineaParaPegar, listaParaPegar } from '../lib/links';
import { RenombrarProyecto, BotonRenombrar } from './RenombrarProyecto';
import { ResponsablesProyecto, responsablesDe } from './ResponsablesProyecto';
import { snapToBusinessDay, addBusinessDays, computeBusinessWeekIdx, dateToBusinessWeekIdx, businessDaysBetween, diaHabilDeSemana } from '../lib/businessDays';
import { diasBloqueados, etiquetaBloqueo, ventanasDeBloqueo } from '../lib/bloqueos';
import { ultimaSemanaMarcada } from '../lib/planSemanas';
import { sincronizarAsignados, reconciliarTablero, tarjetaDesdeActividad, type MetaActividad } from '../lib/planTablero';
import {
  adminStore,
  type PlanEtapa, type EtapaStates, type PlanHistorialEntry, RESP_ETIQUETA,
  type ActivityAssignees, type AdminUser, type AdminProject, type PlanConfig, type PlanIssue, type PlanImpact, type BitacoraEntry,
  issueImpacts, aplicarEdicionIssue, escalarAlerta, migrarPasos, type PasoPlan, type TipoPaso,
  changeExtensionDays, makePlanKey, splitPlanKey, planKeyOf, CRONO_MAIN_NAME, type MailHilo, type MailResponsable,
  type KanbanComment, type KanbanTask,
} from '../lib/adminStore';
import {
  type CambioPct, nuevoCambio, pctsEnFecha, finDelDia, alcanzaElHistorial,
  desdeCuando, ultimoMovimiento, cambiosDelDia,
} from '../lib/historialPlan';
import {
  type PesoModo, PESO_MODO_DEFAULT, seriePlanConsolidada, seriePlanFase, marcasDe,
  seriePlanConExtension,
  enSemana, enDia, realPlan, realFase, esperadoFase, type AvanceFase,
} from '../lib/avance';
import { difTexto } from '../lib/utils';
import { ESTADO_UI } from '../lib/ui';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlanSubtask { name: string; pct: number; optional?: boolean; }

interface PlanActivity {
  name: string; pct: number; pctExp: number;
  startWeek: number; endWeek: number;
  /** Semanas marcadas (casillas del Excel). Si falta, es el rango startWeek→endWeek. */
  weeks?: number[];
  bbva?: boolean; subtasks?: PlanSubtask[]; etapas?: PlanEtapa[];
}
interface PlanEntregable { id: string; name: string; pctReal: number; pctExp: number; activities: PlanActivity[]; }
interface WorkPlan {
  projectId: string;
  /** Identidad del plan: projectId (principal) o projectId::cronoId. Todas las keys de storage usan esto. */
  planKey: string;
  cronoId?: string;
  cronoName?: string;
  respBBVA: string; respTimia: string; pasos: string[]; alertas: string[]; bloqueantes: string[];
  entregables: PlanEntregable[]; startDate?: string; weekLabels?: string[];
  totalWeeks?: number;
  /**
   * Se conserva por los planes ya guardados, pero ya no decide nada: el avance
   * —real y esperado— se mide siempre por casillas, como el Excel del PM. Dos
   * formas de medir hacían que la diferencia entre ambos no significara nada.
   */
  pesoModo?: PesoModo;
}
/** Etiqueta corta de un cronograma: "FICO" o "FICO · Input" */
function planLabel(p: Pick<WorkPlan, 'projectId' | 'cronoName' | 'cronoId'>): string {
  return p.cronoId ? `${p.projectId} · ${p.cronoName ?? p.cronoId}` : p.projectId;
}

// ─── Semanas ──────────────────────────────────────────────────────────────────

const WEEKS = [
  {l:'S1',d:'26/01'},{l:'S2',d:'02/02'},{l:'S3',d:'09/02'},
  {l:'S4',d:'16/02'},{l:'S5',d:'23/02'},{l:'S6',d:'02/03'},
  {l:'S7',d:'09/03'},{l:'S8',d:'16/03'},{l:'S9',d:'24/03'},
  {l:'S10',d:'31/03'},{l:'S11',d:'09/04'},{l:'S12',d:'16/04'},{l:'S13',d:'23/04'},
];
// Respaldo para cuando no hay plan en contexto. El número de semanas de un
// cronograma SIEMPRE sale del plan: 13 quemadas hacían que un proyecto de 5
// semanas dibujara 13 columnas en el Gantt.
const TOTAL_WEEKS = 13;
const CELL_W = 38;

/** Semanas de un plan: lo configurado en estimación, y si no, hasta dónde llega la última tarea. */
function weeksOf(p: { totalWeeks?: number; weekLabels?: string[]; entregables: PlanEntregable[] }): number {
  return Math.max(1, p.totalWeeks ?? p.weekLabels?.length
    ?? Math.max(1, ...p.entregables.flatMap(e => e.activities.map(a => a.endWeek))));
}

/** Columnas de semana con su etiqueta corta. La fecha la resuelve quien la pinte. */
function weekCols(n: number): { l: string; d: string }[] {
  return Array.from({ length: Math.max(1, n) }, (_, i) => ({ l: `S${i + 1}`, d: WEEKS[i]?.d ?? '' }));
}

/** Columnas con fecha real: weekLabels del plan, si no startDate, si no respaldo. */
function weekColsFor(
  p: { totalWeeks?: number; weekLabels?: string[]; startDate?: string; entregables: PlanEntregable[] },
  holidays: Set<string>, total?: number,
): { l: string; d: string }[] {
  return Array.from({ length: total ?? weeksOf(p) }, (_, i) => {
    let d = '';
    if (p.weekLabels && p.weekLabels[i]) {
      d = p.weekLabels[i].replace(/^S\d+\s*[··]\s*/, '');
    } else if (p.startDate) {
      const dt = weekToActualDate(p.startDate, i + 1, holidays);
      d = dt ? `${dt.getDate()}/${dt.getMonth() + 1}` : `S${i + 1}`;
    } else {
      d = WEEKS[i]?.d ?? `S${i + 1}`;
    }
    return { l: `S${i + 1}`, d };
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** ISO guardado → YYYY-MM-DD en hora local, que es el día que ve el usuario. */
function isoAYmd(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function difColor(d: number) { return d >= 0 ? '#15803d' : d < -5 ? '#dc2626' : '#d97706'; }
function difBg(d: number)    { return d >= 0 ? '#dcfce7' : d < -5 ? '#fef2f2' : '#fef9c3'; }
function fmt1(n: number)     { return difTexto(n); }
// computeCurrentWeekIdx ahora delega en computeBusinessWeekIdx (días hábiles)
// para que los festivos de timia_holidays sean tenidos en cuenta.
// Se llama con el Set de festivos del plan activo.
function computeCurrentWeekIdx(startDate: string | undefined, holidays: Set<string>, corte?: Date): number {
  if (!startDate) return -1;
  return computeBusinessWeekIdx(startDate, holidays, corte);
}
function getWeekDate(weekLabels: string[] | undefined, weekIdx: number, weeks: typeof WEEKS): string {
  if (weekLabels && weekLabels[weekIdx - 1]) {
    return weekLabels[weekIdx - 1].replace(/S\d+ · /, '').replace(' 🗓', '');
  }
  return weeks[weekIdx - 1]?.d ?? `S${weekIdx}`;
}

// Calcula la Date real del inicio de una semana dado el startDate del plan.
// Usa días hábiles: cada semana = 5 días hábiles, saltando fines de semana y festivos.
function weekToActualDate(
  planStartDate: string | undefined,
  weekIdx: number,
  holidays: Set<string>,
): Date | null {
  if (!planStartDate) return null;
  const s1 = snapToBusinessDay(new Date(planStartDate + 'T12:00:00'), holidays);
  return addBusinessDays(s1, (weekIdx - 1) * 5, holidays);
}

// Formatea un Date como "lun 2 jun 2026"
function fmtCalDate(d: Date): string {
  const DIAS  = ['dom','lun','mar','mié','jue','vie','sáb'];
  const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}
function hexToRgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map(x => x+x).join('') : c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ─── GanttCell ────────────────────────────────────────────────────────────────

/**
 * La raya verde de HOY, dentro de la columna de la semana en curso.
 *
 * Iba pegada al borde izquierdo de la casilla, así que un martes que cierra la
 * semana se veía como si esa semana ni hubiera empezado — y el esperado, que sí
 * cuenta el día hábil, decía otra cosa. Ahora la raya va donde está el día: el
 * primer día hábil al borde izquierdo, el quinto al derecho.
 *
 * Va en porcentaje y no en píxeles porque la tabla se estira; el margen negativo
 * mete la raya dentro de la casilla cuando cae justo en el borde derecho.
 */
function posHoy(diaHabil: number): number {
  return (Math.max(1, Math.min(5, diaHabil)) / 5) * 100;
}
function RayaHoy({ diaHabil = 5, opacidad = 1 }: { diaHabil?: number; opacidad?: number }) {
  const p = posHoy(diaHabil);
  return <div style={{ position:'absolute', top:0, bottom:0, left:`${p}%`, marginLeft:-(p / 50),
                       width:2, background:'#16a34a', opacity:opacidad, zIndex:2, pointerEvents:'none' }}/>;
}

function GanttCell({ wi, act, effectivePct, isSubtask, todayWeekIdx, diaHabil = 5, issueMark, extWeeks = 0, blockWeeks = 0 }: { wi: number; act: PlanActivity; effectivePct: number; isSubtask?: boolean; todayWeekIdx?: number; diaHabil?: number; issueMark?: 'alerta' | 'bloqueante'; extWeeks?: number; blockWeeks?: number }) {
  // Marca de alerta/bloqueante en la semana: franja inferior roja/ámbar
  const markBar = issueMark ? (
    <div style={{ position:'absolute', left:0, right:0, bottom:0, height:3, background: issueMark==='bloqueante' ? '#dc2626' : '#f59e0b', opacity:.9 }}/>
  ) : null;
  const planStart = act.startWeek - 1, planEnd = act.endWeek, totalSpan = planEnd - planStart;
  const execEnd = planStart + (effectivePct / 100) * totalSpan;
  const cellStart = wi, cellEnd = wi + 1;
  const planOverlap = Math.max(0, Math.min(planEnd, cellEnd) - Math.max(planStart, cellStart));
  const isToday = todayWeekIdx !== undefined && todayWeekIdx >= 0 && wi === todayWeekIdx;
  const todayStyle: React.CSSProperties = isToday ? { background: '#f0fdf4' } : {};
  // Segmento de extensión por cambios (rayado morado) entre planEnd y planEnd+extWeeks.
  // Se dibuja dentro del mismo marco (margen 3px 1px) que la barra planificada para que quede alineado.
  const extEnd = planEnd + extWeeks;
  const extOverlap = extWeeks > 0 ? Math.max(0, Math.min(extEnd, cellEnd) - Math.max(planEnd, cellStart)) : 0;
  const extBar = extOverlap > 0 ? (
    <div title="Extensión por cambios funcionales" style={{ position:'absolute', top:0, height:'100%', left:`${(Math.max(planEnd, cellStart) - cellStart) * 100}%`, width:`calc(${extOverlap * 100}% + ${extEnd <= cellEnd ? 0 : 2}px)`, minWidth:5,
      background:'repeating-linear-gradient(135deg, #c4b5fd 0 3px, #ede9fe 3px 6px)', borderRadius: extEnd <= cellEnd ? '0 3px 3px 0' : 0, boxShadow: extEnd <= cellEnd ? 'inset -2px 0 0 #7c3aed' : 'none' }}/>
  ) : null;
  // Segmento de bloqueo (rayado rojo) a continuación de la extensión por cambios
  const blkStart = extEnd, blkEnd = extEnd + blockWeeks;
  const blkOverlap = blockWeeks > 0 ? Math.max(0, Math.min(blkEnd, cellEnd) - Math.max(blkStart, cellStart)) : 0;
  const blkBar = blkOverlap > 0 ? (
    <div title="Días perdidos por bloqueante" style={{ position:'absolute', top:0, height:'100%', left:`${(Math.max(blkStart, cellStart) - cellStart) * 100}%`, width:`calc(${blkOverlap * 100}% + ${blkEnd <= cellEnd ? 0 : 2}px)`, minWidth:5,
      background:'repeating-linear-gradient(135deg, #fca5a5 0 3px, #fee2e2 3px 6px)', borderRadius: blkEnd <= cellEnd ? '0 3px 3px 0' : 0, boxShadow: blkEnd <= cellEnd ? 'inset -2px 0 0 #dc2626' : 'none' }}/>
  ) : null;
  if (planOverlap === 0) return (
    <td style={{ position:'relative', width: CELL_W, minWidth: CELL_W, padding:0, borderLeft:'0.5px solid #f1f5f9', ...todayStyle }}>
      {markBar}
      {isToday && <RayaHoy diaHabil={diaHabil}/>}
      {(extBar || blkBar) && <div style={{ position:'relative', margin:'3px 1px', height:13 }}>{extBar}{blkBar}</div>}
    </td>
  );
  const execOverlap = Math.max(0, Math.min(execEnd, cellEnd) - Math.max(planStart, cellStart));
  const execPct = (execOverlap / planOverlap) * 100;
  // Una tarea cerrada tiene que distinguirse de una que va por la mitad de un
  // vistazo. Con el mismo verde azulado de siempre, lo único que las separaba
  // era la longitud del relleno, y en una barra de una sola semana eso no se
  // ve. Cerrada = verde con su palomita al final.
  const finalizada = effectivePct >= 100;
  const isFirst = planStart >= cellStart && planStart < cellEnd;
  const isLast  = planEnd > cellStart && planEnd <= cellEnd;
  const br = `${isFirst?3:0}px ${isLast?3:0}px ${isLast?3:0}px ${isFirst?3:0}px`;
  return (
    <td style={{ position:'relative', width: CELL_W, minWidth: CELL_W, padding:0, borderLeft:'0.5px solid #f1f5f9', ...todayStyle }}>
      {markBar}
      {isToday && <RayaHoy diaHabil={diaHabil}/>}
      <div style={{ position:'relative', margin:'3px 1px', height:13 }}>
        <div title={finalizada ? 'Finalizada' : undefined}
          style={{ position:'absolute', top:0, height:'100%', left:`${(Math.max(planStart, cellStart) - cellStart) * 100}%`, width:`${planOverlap * 100}%`, borderRadius: br, overflow: 'hidden',
                   background: finalizada ? 'rgba(22,163,74,0.18)' : isSubtask ? 'rgba(13,148,136,0.12)' : 'rgba(13,148,136,0.22)' }}>
          <div style={{ width: `${execPct}%`, height: '100%', transition: 'width .3s',
                        background: finalizada ? (isSubtask ? 'rgba(22,163,74,0.6)' : '#16a34a')
                                               : isSubtask ? 'rgba(13,148,136,0.55)' : '#0d9488' }} />
          {finalizada && isLast && (
            <span aria-hidden style={{ position:'absolute', right:2, top:0, bottom:0, display:'flex', alignItems:'center',
                                       fontSize:9, lineHeight:1, color:'#fff', fontWeight:700 }}>✓</span>
          )}
        </div>
        {extBar}{blkBar}
      </div>
    </td>
  );
}

// ─── GanttRow ─────────────────────────────────────────────────────────────────

function GanttRow({ act, effectivePct, idx, expanded, onToggle, isSubtask = false, onPctChange, pctManual = false, onActivityClick, todayWeekIdx, diaHabil = 5, doneDateLabel, doneDateISO, onDoneDateChange, issues = [], issueWeeks, changes, ext, weeks, hilos = [], holidays, onHiloClick }: {
  act: PlanActivity; effectivePct: number; idx: number; expanded: boolean;
  onToggle: () => void; isSubtask?: boolean;
  onPctChange?: (n: number) => void; pctManual?: boolean; onActivityClick?: () => void;
  todayWeekIdx?: number; diaHabil?: number; doneDateLabel?: string;
  /** La fecha de finalizada tal como está guardada, para abrir el calendario en ella. */
  doneDateISO?: string;
  /** Cambia la fecha de finalizada (YYYY-MM-DD; vacío la quita). Sin esto, la fecha es solo texto. */
  onDoneDateChange?: (ymd: string | undefined) => void;
  /** Columnas de semana a pintar; sin esto cae al respaldo de 13. */
  weeks?: number;
  /** Hilos de correo abiertos que frenan esta actividad. */
  hilos?: MailHilo[];
  holidays?: Set<string>;
  onHiloClick?: (h: MailHilo) => void;
  /** Alertas/bloqueantes abiertos que impactan esta actividad */
  issues?: PlanIssue[];
  /** Por índice de semana (0-based), la marca a dibujar en la celda */
  issueWeeks?: Record<number, 'alerta' | 'bloqueante'>;
  /** Cambios funcionales (Tareas/Bitácora) que impactan esta actividad */
  changes?: BitacoraEntry[];
  /** Extensión calculada por cambios (días hábiles, fracción de semana, nueva fecha fin) */
  ext?: { days: number; extWeeks: number; hours: number; newEndLabel?: string; blockDays?: number; blockWeeks?: number; blockers?: PlanIssue[]; changeDays?: number };
}) {
  const hasBloq  = issues.some(i => i.type === 'bloqueante');
  // La fecha de finalizada se pone sola al llegar al 100%, pero casi nunca se
  // marca el mismo día en que se acabó la tarea. Un clic abre el calendario.
  const [editandoFecha, setEditandoFecha] = useState(false);
  const hasAlert = issues.some(i => i.type === 'alerta');
  // Una tarea terminada se lee de un vistazo con el mismo lenguaje que ya usan
  // la alerta y el bloqueante: un tinte muy suave en toda la fila y una franja
  // de color a la izquierda. La barra verde sola no basta — en un tramo de una
  // semana es un cuadrito, y la fila entera sí se distingue de un barrido.
  const terminada = effectivePct >= 100 && !isSubtask;
  // Terminada manda sobre el aviso: lo que importa de una tarea cerrada es que
  // está cerrada. El icono ⛔/⚠ se queda, para no perder que hubo un tropiezo.
  const issueColor = terminada ? '#16a34a' : hasBloq ? '#dc2626' : hasAlert ? '#f59e0b' : undefined;
  const hasSubtasks = (act.subtasks?.length ?? 0) > 0;
  const hasEtapas   = (act.etapas?.length ?? 0) > 0;
  const [editing, setEditing] = useState(false);
  const [inputVal, setInputVal] = useState(String(effectivePct));

  function startEdit() {
    if (!onPctChange || isSubtask) return;
    // Si el % lo calculan las subtareas, el campo arranca vacío: lo que escribas
    // lo fija a mano, y dejarlo vacío devuelve la actividad al cálculo automático.
    setInputVal(pctManual || !hasEtapas ? String(effectivePct) : '');
    setEditing(true);
  }
  function confirmEdit() {
    // vacío → -1 avisa al padre de que hay que quitar el valor manual
    const txt = inputVal.trim();
    onPctChange?.(txt === '' ? -1 : Math.max(0, Math.min(100, parseInt(txt) || 0)));
    setEditing(false);
  }

  return (
    <tr style={{ background: terminada ? '#f4fdf6' : hasBloq ? '#fff5f5' : hasAlert ? '#fffbeb' : isSubtask ? '#f8fffb' : idx % 2 === 0 ? '#fff' : '#fafafe' }}
        onClick={!editing && onActivityClick && !isSubtask ? onActivityClick : undefined}>
      <td style={{ padding: isSubtask ? '4px 8px 4px 24px' : '5px 10px', fontSize: isSubtask ? 10 : 11, color: terminada ? '#166534' : '#374151', borderRight: '0.5px solid #e2e8f0', borderLeft: issueColor ? `3px solid ${issueColor}` : undefined, minWidth: 230, maxWidth: 230, cursor: onActivityClick && !isSubtask ? 'pointer' : 'default' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {issueColor && (
            <span title={issues.map(i => `${i.type === 'bloqueante' ? '⛔' : '⚠'} ${i.title} (desde ${i.startDate})`).join('\n')}
              style={{ fontSize: 10, flexShrink: 0, cursor: 'help' }}>{hasBloq ? '⛔' : '⚠'}</span>
          )}
          {hasSubtasks && !isSubtask && (
            <button onClick={e => { e.stopPropagation(); onToggle(); }} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, flexShrink: 0, color: '#0d9488', display: 'flex', alignItems: 'center' }}>
              {expanded ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
            </button>
          )}
          {isSubtask && <span style={{ color: '#94a3b8', fontSize: 10, flexShrink: 0 }}>└</span>}
          {act.bbva && !isSubtask && <span style={{ fontSize: 8, padding: '1px 4px', borderRadius: 3, background: '#dbeafe', color: '#1d4ed8', fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap' }}>BBVA</span>}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{act.name}</span>
          {doneDateLabel && (editandoFecha && onDoneDateChange ? (
            <input type="date" autoFocus defaultValue={isoAYmd(doneDateISO)}
              onClick={e => e.stopPropagation()}
              onChange={e => { onDoneDateChange(e.target.value || undefined); setEditandoFecha(false); }}
              onBlur={() => setEditandoFecha(false)}
              onKeyDown={e => { if (e.key === 'Escape') setEditandoFecha(false); }}
              style={{ fontSize: 9, padding: '1px 3px', border: '1.5px solid #16a34a', borderRadius: 5,
                       outline: 'none', flexShrink: 0, colorScheme: 'light' }}/>
          ) : (
            <span data-report-hide onClick={onDoneDateChange ? (e => { e.stopPropagation(); setEditandoFecha(true); }) : undefined}
              title={onDoneDateChange ? 'Clic para corregir la fecha de finalizada' : undefined}
              style={{ fontSize: 9, color: '#15803d', fontWeight: 500, flexShrink: 0, whiteSpace: 'nowrap',
                       cursor: onDoneDateChange ? 'pointer' : 'default', borderRadius: 4,
                       padding: onDoneDateChange ? '0 3px' : 0,
                       outline: onDoneDateChange ? '1.5px dashed #16a34a50' : 'none' }}>
              ({doneDateLabel})
            </span>
          ))}
          {(act as any).optional && <span style={{ fontSize: 8, color: '#94a3b8', flexShrink: 0 }}>(opc.)</span>}
          {(changes?.length ?? 0) > 0 && (
            <span title={[...changes!.map(c => `Δ ${c.fecha} · ${c.descripcion}${c.horasEstimadas ? ` (+${c.horasEstimadas} h${c.modo === 'absorbe' ? ', absorbido' : ''})` : ''}${c.responsable ? ` · ${c.responsable}` : ''}`),
                ...(ext && (ext.changeDays ?? 0) > 0 ? [`→ +${ext.changeDays} día${ext.changeDays !== 1 ? 's' : ''} hábil${ext.changeDays !== 1 ? 'es' : ''} por cambios`] : [])].join('\n')}
              style={{ fontSize: 8, padding: '1px 5px', borderRadius: 3, background: '#ede9fe', color: '#6d28d9', fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap', cursor: 'help', border: ext && (ext.changeDays ?? 0) > 0 ? '0.5px solid #c4b5fd' : 'none' }}>
              Δ{changes!.length > 1 ? changes!.length : ''}{ext && ext.hours > 0 ? ` +${ext.hours}h` : ''}{ext && (ext.changeDays ?? 0) > 0 ? ` · +${ext.changeDays}d` : ''}
            </span>
          )}
          {ext && (ext.blockDays ?? 0) > 0 && (
            <span title={[...(ext.blockers ?? []).map(b => `⛔ ${b.title} · ${b.startDate} → ${b.endDate ?? 'abierto'}`), `→ +${ext.blockDays} día${ext.blockDays !== 1 ? 's' : ''} hábil${ext.blockDays !== 1 ? 'es' : ''} perdidos por bloqueo`, ...(ext.newEndLabel ? [`Fin replanificado: ${ext.newEndLabel} (+${ext.days} d en total)`] : [])].join('\n')}
              style={{ fontSize: 8, padding: '1px 5px', borderRadius: 3, background: '#fee2e2', color: '#b91c1c', fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap', cursor: 'help', border: '0.5px solid #fca5a5' }}>
              ⛔ +{ext.blockDays}d{(ext.blockers ?? []).every(b => b.endDate) ? ' · resuelto' : ''}
            </span>
          )}
          {hilos.length > 0 && holidays && onHiloClick && (
            <HiloBadge hilos={hilos} holidays={holidays} onClick={() => onHiloClick(hilos[0])}/>
          )}
          {hasEtapas && !isSubtask && <LayoutList size={10} color="#0d9488" style={{ flexShrink: 0 }}/>}
        </div>
      </td>
      <td style={{ textAlign: 'center', padding: '4px 5px', borderRight: '0.5px solid #e2e8f0', width: 56 }} onClick={e => { e.stopPropagation(); startEdit(); }}>
        {editing ? (
          <input value={inputVal} onChange={e => setInputVal(e.target.value)} onBlur={confirmEdit}
            onKeyDown={e => { if (e.key==='Enter') confirmEdit(); if (e.key==='Escape') setEditing(false); }}
            autoFocus style={{ width: 44, padding: '2px 4px', fontSize: 11, fontWeight: 600, textAlign: 'center', border: '1.5px solid #0d9488', borderRadius: 5, outline: 'none' }}/>
        ) : (
          <span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: 6, fontSize: 10, fontWeight: 600,
            background: effectivePct >= 100 ? '#dcfce7' : effectivePct > 0 ? '#fef9c3' : '#f1f5f9',
            color: effectivePct >= 100 ? '#15803d' : effectivePct > 0 ? '#a16207' : '#94a3b8',
            cursor: onPctChange && !isSubtask ? 'pointer' : 'default',
            outline: onPctChange && !isSubtask ? `1.5px dashed ${pctManual ? '#b4530950' : '#0d948850'}` : 'none' }}
            title={pctManual ? 'Avance puesto a mano. Déjalo vacío para volver al que calculan las subtareas.'
                             : (hasEtapas ? 'Lo calculan las subtareas. Clic para fijarlo a mano.' : 'Clic para editar')}>
            {effectivePct}%{pctManual && <b data-report-hide style={{ marginLeft: 3, fontSize: 8, color: '#b45309' }}>·m</b>}
          </span>
        )}
      </td>
      {Array.from({ length: weeks ?? TOTAL_WEEKS }).map((_, wi) => (
        <GanttCell key={wi} wi={wi} act={act} effectivePct={effectivePct} isSubtask={isSubtask} todayWeekIdx={todayWeekIdx} diaHabil={diaHabil} issueMark={issueWeeks?.[wi]} extWeeks={ext?.extWeeks ?? 0} blockWeeks={ext?.blockWeeks ?? 0}/>
      ))}
    </tr>
  );
}

// ─── ActivityDrawer ────────────────────────────────────────────────────────────

interface ActivityDrawerProps {
  projectId: string; entregableId: string; actIdx: number;
  act: PlanActivity; effectivePct: number;
  etapaStates: EtapaStates; historial: PlanHistorialEntry[];
  assigneeIds: string[]; allUsers: AdminUser[]; canMark: boolean;
  jiraId?: string;
  weekLabels?: string[];
  planLabel?: string;
  issues?: PlanIssue[];
  changes?: BitacoraEntry[];
  planStartDate?: string;
  holidays: Set<string>;
  onEtapaToggle: (etapaId: string) => void;
  onAssigneeAdd: (userId: string) => void;
  onAssigneeRemove: (userId: string) => void;
  onJiraSave: (id: string) => void;
  onClose: () => void;
  /** Los comentarios de la tarjeta del tablero, que son los mismos de esta tarea. */
  comentarios: KanbanComment[];
  puedeComentar: boolean;
  onComentar: (texto: string) => void;
}

function ActivityDrawer({ projectId, entregableId, actIdx, act, effectivePct, etapaStates, historial, assigneeIds, allUsers, canMark, jiraId, weekLabels, planLabel, issues = [], changes = [], planStartDate, holidays, comentarios, puedeComentar, onComentar, onEtapaToggle, onAssigneeAdd, onAssigneeRemove, onJiraSave, onClose }: ActivityDrawerProps) {
  const [comentario, setComentario] = useState('');
  const [search, setSearch]         = useState('');
  const [searchFocused, setFocused] = useState(false);
  const [editJira, setEditJira]     = useState(false);
  const [jiraInput, setJiraInput]   = useState(jiraId ?? '');
  const searchRef                   = useRef<HTMLInputElement>(null);
  const dropdownRef                 = useRef<HTMLDivElement>(null);

  // Cerrar drawer con Escape
  useEffect(() => {
    function handleKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const myAssignees = allUsers.filter(u => assigneeIds.includes(u.id));
  const searchTrimmed = search.trim().toLowerCase();
  const filteredUsers = searchTrimmed.length >= 2
    ? allUsers.filter(u => !assigneeIds.includes(u.id) && u.name.toLowerCase().includes(searchTrimmed)).slice(0, 6)
    : [];

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node) && !searchRef.current?.contains(e.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const actHistorial = historial
    .filter(h => h.projectId === projectId && h.entregableId === entregableId && h.actIdx === actIdx)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 15);

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 998 }}/>
      <div style={{ position: 'fixed', right: 0, top: 0, height: '100vh', width: 430, background: '#fff', boxShadow: '-4px 0 32px rgba(0,0,0,0.15)', zIndex: 999, display: 'flex', flexDirection: 'column', overflow: 'hidden', animation: 'slideIn .2s ease-out' }}>
        <style>{`@keyframes slideIn{from{transform:translateX(100%)}to{transform:translateX(0)}}`}</style>

        {/* Header */}
        <div style={{ padding: '16px 18px 12px', borderBottom: '1px solid #f1f5f9', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: '0 0 3px', fontSize: 9, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>
                {planLabel ?? projectId} · {entregableId.toUpperCase()}
                {act.bbva && <span style={{ marginLeft: 6, fontSize: 8, padding: '1px 5px', borderRadius: 3, background: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }}>BBVA</span>}
              </p>
              <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#111', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{act.name}</h3>
            </div>
            <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: '#94a3b8', flexShrink: 0, display: 'flex', alignItems: 'center' }}><X size={16}/></button>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: '#64748b' }}>Avance actual</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: effectivePct >= 100 ? '#15803d' : effectivePct > 0 ? '#a16207' : '#94a3b8' }}>{effectivePct}%</span>
            </div>
            <div style={{ height: 7, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: `${effectivePct}%`, height: '100%', borderRadius: 4, background: effectivePct >= 100 ? '#15803d' : '#0d9488', transition: 'width .35s ease' }}/>
            </div>
            {(() => {
              // Fechas reales calculadas con días hábiles (fines de semana + festivos omitidos)
              const startActual = weekToActualDate(planStartDate, act.startWeek, holidays);
              const endActual   = weekToActualDate(planStartDate, act.endWeek, holidays);
              const today       = new Date();
              const isOverdue   = endActual ? endActual < today : false;
              const deadlineColor = isOverdue && effectivePct < 100 ? '#dc2626' : '#374151';
              return (
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginTop: 8, padding: '8px 12px', background: '#f8fafc', borderRadius: 8, fontSize: 11 }}>
                  {/* Inicio */}
                  <div style={{ flex: 1 }}>
                    <span style={{ color: '#94a3b8', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.4px' }}>Inicio</span>
                    <div style={{ fontWeight: 700, color: '#374151', marginTop: 2 }}>S{act.startWeek}</div>
                    {startActual && (
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>{fmtCalDate(startActual)}</div>
                    )}
                  </div>
                  <div style={{ color: '#cbd5e1', paddingTop: 16, fontSize: 13 }}>→</div>
                  {/* Fin planificado */}
                  <div style={{ flex: 1 }}>
                    <span style={{ color: '#94a3b8', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.4px' }}>Fin planificado</span>
                    <div style={{ fontWeight: 700, color: deadlineColor, marginTop: 2 }}>S{act.endWeek}</div>
                    {endActual && (
                      <div style={{ fontSize: 11, color: deadlineColor, marginTop: 1 }}>{fmtCalDate(endActual)}</div>
                    )}
                  </div>
                  {isOverdue && effectivePct < 100 && (
                    <div style={{ alignSelf: 'center', padding: '3px 8px', background: '#fef2f2', border: '0.5px solid #fecaca', borderRadius: 6, fontSize: 10, color: '#dc2626', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      ⚠ Vencida
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Alertas / bloqueantes que impactan esta actividad */}
        {issues.length > 0 && (
          <div style={{ padding:'7px 18px', borderBottom:'1px solid #f1f5f9', flexShrink:0, background: issues.some(i=>i.type==='bloqueante') ? '#fff5f5' : '#fffbeb' }}>
            {issues.map(i => {
              const st = ISSUE_STYLE[i.type];
              const et = issueImpacts(i).find(m => m.entregableId === entregableId && m.actIdx === actIdx && m.etapaId)?.etapaId;
              const etLabel = et ? act.etapas?.find(e => e.id === et)?.label : undefined;
              return (
                <div key={i.id} style={{ display:'flex', alignItems:'flex-start', gap:6, fontSize:10, color:'#374151', lineHeight:1.4, margin:'2px 0' }}>
                  <span>{st.icon}</span>
                  <span style={{ flex:1 }}>
                    <strong style={{ color: st.tc }}>{i.title}</strong>
                    {etLabel && <span style={{ color:'#64748b' }}> · {etLabel}</span>}
                    <span style={{ color:'#94a3b8' }}> · desde {fmtShort(i.startDate)} ({daysBetween(i.startDate, new Date().toISOString().slice(0,10))} d)</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Cambios funcionales que impactan esta actividad */}
        {changes.length > 0 && (
          <div style={{ padding:'7px 18px', borderBottom:'1px solid #f1f5f9', flexShrink:0, background:'#faf5ff' }}>
            <p style={{ margin:'0 0 3px', fontSize:9, fontWeight:700, color:'#6d28d9', textTransform:'uppercase', letterSpacing:'.05em' }}>Δ Cambios funcionales · {changes.reduce((s,c)=>s+(c.horasEstimadas??0),0)} h estimadas</p>
            {changes.map(c => (
              <div key={c.id} style={{ fontSize:10, color:'#374151', lineHeight:1.4, margin:'2px 0' }}>
                <strong>{c.fecha}</strong> · {c.descripcion}
                <span style={{ color:'#94a3b8' }}> · {c.tipo}{c.horasEstimadas ? ` · +${c.horasEstimadas} h${c.modo === 'absorbe' ? ' (absorbido)' : ''}` : ''}{c.responsable ? ` · ${c.responsable}` : ''}{c.solicitadoPor ? ` · pidió: ${c.solicitadoPor}` : ''}</span>
              </div>
            ))}
          </div>
        )}

        {/* Jira ticket */}
        <div style={{ padding:'7px 18px', borderBottom:'1px solid #f1f5f9', flexShrink:0, display:'flex', alignItems:'center', gap:8, minHeight:32 }}>
          <ExternalLink size={11} color="#94a3b8" style={{flexShrink:0}}/>
          <span style={{fontSize:10,color:'#94a3b8',flexShrink:0,fontWeight:600}}>Ticket Jira:</span>
          {editJira ? (
            <input
              autoFocus
              value={jiraInput}
              onChange={e=>setJiraInput(e.target.value)}
              onKeyDown={e=>{ if(e.key==='Enter'){onJiraSave(jiraInput.trim());setEditJira(false);} if(e.key==='Escape')setEditJira(false); }}
              placeholder="THUB-123"
              style={{flex:1,fontSize:11,padding:'2px 7px',border:'1.5px solid #2563eb',borderRadius:5,outline:'none'}}
            />
          ) : jiraId ? (
            <a href={`https://jira.globaldevtools.bbva.com/browse/${jiraId}`} target="_blank" rel="noreferrer"
               style={{fontSize:11,color:'#2563eb',fontWeight:600,textDecoration:'none',flex:1}}>
              {jiraId}
            </a>
          ) : (
            <button onClick={()=>{setEditJira(true);setJiraInput('');}} style={{fontSize:10,color:'#94a3b8',background:'none',border:'none',cursor:'pointer',padding:0}}>
              + Vincular ticket
            </button>
          )}
          {jiraId && !editJira && <button onClick={()=>{setEditJira(true);setJiraInput(jiraId??'');}} style={{fontSize:9,color:'#94a3b8',background:'none',border:'none',cursor:'pointer',padding:'1px 5px',borderRadius:4,marginLeft:'auto'}}>editar</button>}
        </div>

        {/* BBVA banner */}
        {act.bbva && (
          <div style={{ padding:'10px 18px', background:'#dbeafe', borderBottom:'1px solid #bfdbfe', display:'flex', alignItems:'flex-start', gap:10, flexShrink:0 }}>
            <span style={{ fontSize:16, flexShrink:0, lineHeight:1.3 }}>🏦</span>
            <div>
              <p style={{ margin:'0 0 2px', fontSize:11, fontWeight:700, color:'#1d4ed8' }}>Tarea con dependencia BBVA</p>
              <p style={{ margin:0, fontSize:10, color:'#1e40af' }}>Timia inicia y gestiona los pasos previos — la finalización depende de aprobación o acción por parte de BBVA.</p>
            </div>
          </div>
        )}

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>

          {/* ── Etapas ─── */}
          {act.etapas && act.etapas.length > 0 && (
            <div style={{ marginBottom: 22 }}>
              <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 700, color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle size={13} color="#0d9488"/> Etapas de avance
                {!canMark && <span style={{ fontSize: 9, color: '#94a3b8', fontWeight: 400 }}>(solo lectura)</span>}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {act.etapas.map(etapa => {
                  const k = `${projectId}__${entregableId}__${actIdx}__${etapa.id}`;
                  const isDone = etapaStates[k]?.done ?? false;
                  return (
                    <div key={etapa.id} onClick={() => canMark && onEtapaToggle(etapa.id)} style={{ padding: '10px 12px', borderRadius: 9, background: isDone ? '#f0fdf4' : '#f8fafc', border: `1.5px solid ${isDone ? '#86efac' : '#e2e8f0'}`, cursor: canMark ? 'pointer' : 'default', transition: 'all .15s' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <div style={{ width: 20, height: 20, borderRadius: 5, flexShrink: 0, marginTop: 1, background: isDone ? '#15803d' : '#fff', border: `2px solid ${isDone ? '#15803d' : '#d1d5db'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .15s' }}>
                          {isDone && <Check size={12} color="#fff" strokeWidth={3}/>}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                            <span style={{ fontSize: 12, fontWeight: 500, color: isDone ? '#15803d' : '#374151', textDecoration: isDone ? 'line-through' : 'none' }}>{etapa.label}</span>
                            {etapa.optional && <span style={{ fontSize: 8, padding: '1px 5px', borderRadius: 10, background: '#f1f5f9', color: '#94a3b8' }}>opcional</span>}
                            {/* El responsable de la etapa solo se enseña si difiere del de
                                la actividad: repetir «Timia» en diez etapas de una actividad
                                de Timia no informa de nada. */}
                            {etapa.resp && etapa.resp !== (act.bbva ? 'bbva' : 'timia') && (
                              <span title={`Esta etapa la ejecuta ${RESP_ETIQUETA[etapa.resp]}`}
                                style={{ fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 10,
                                         background: etapa.resp === 'bbva' ? '#dbeafe' : '#fef9c3',
                                         color: etapa.resp === 'bbva' ? '#1d4ed8' : '#a16207' }}>
                                {RESP_ETIQUETA[etapa.resp]}
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 10, color: '#94a3b8' }}>{etapa.peso}% del avance</span>
                            {isDone && etapaStates[k]?.doneBy && (
                              <span style={{ fontSize: 9, color: '#059669', fontWeight: 500 }}>✓ {etapaStates[k].doneBy.split(' ')[0]} · {new Date(etapaStates[k].doneAt).toLocaleDateString('es-CO', {day:'2-digit',month:'short'})}</span>
                            )}
                          </div>
                          {etapa.subs && etapa.subs.length > 0 && (
                            <div style={{ marginTop: 5, borderLeft: '2px solid #e2e8f0', paddingLeft: 8 }}>
                              {etapa.subs.map((sub, si) => <p key={si} style={{ margin: '1px 0', fontSize: 9, color: '#94a3b8' }}>└ {sub}</p>)}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Responsables ─── */}
          <div style={{ marginBottom: 22 }}>
            <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 700, color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={13} color="#7c3aed"/> Responsables
            </p>
            {myAssignees.length === 0
              ? <p style={{ margin: '0 0 8px', fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>Sin responsables asignados</p>
              : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                  {myAssignees.map(u => (
                    <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px 5px 5px', borderRadius: 20, background: u.avatarColor + '18', border: `1px solid ${u.avatarColor}35` }}>
                      <div style={{ width: 24, height: 24, borderRadius: '50%', background: u.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <span style={{ fontSize: 9, color: '#fff', fontWeight: 700 }}>{u.initials}</span>
                      </div>
                      <span style={{ fontSize: 11, color: '#374151' }}>{u.name}</span>
                      {canMark && <button onClick={() => onAssigneeRemove(u.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: '#94a3b8', display: 'flex', alignItems: 'center' }}><X size={11}/></button>}
                    </div>
                  ))}
                </div>
            }

            {/* ── Search responsables ─── */}
            {canMark && (
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: 9, flexShrink: 0, pointerEvents: 'none' }}/>
                  <input
                    ref={searchRef}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onFocus={() => setFocused(true)}
                    placeholder="Buscar colaborador por nombre..."
                    style={{ width: '100%', padding: '8px 10px 8px 28px', fontSize: 11, border: '1.5px solid #e2e8f0', borderRadius: 8, outline: 'none', boxSizing: 'border-box', transition: 'border-color .15s' }}
                    onMouseOver={e => (e.currentTarget.style.borderColor = '#0d9488')}
                    onMouseOut={e => (e.currentTarget.style.borderColor = searchFocused ? '#0d9488' : '#e2e8f0')}
                  />
                </div>
                {/* Dropdown */}
                {(searchFocused || search.length > 0) && filteredUsers.length > 0 && (
                  <div ref={dropdownRef} style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 10, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 6px 18px rgba(0,0,0,0.1)', overflow: 'hidden', marginTop: 3 }}>
                    {filteredUsers.map((u, i) => (
                      <button key={u.id} onMouseDown={e => { e.preventDefault(); onAssigneeAdd(u.id); setSearch(''); setFocused(false); }}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 11, color: '#374151', borderBottom: i < filteredUsers.length - 1 ? '1px solid #f8fafc' : 'none' }}
                        onMouseOver={e => (e.currentTarget.style.background = '#f8fafc')}
                        onMouseOut={e => (e.currentTarget.style.background = 'transparent')}>
                        <div style={{ width: 28, height: 28, borderRadius: '50%', background: u.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <span style={{ fontSize: 10, color: '#fff', fontWeight: 700 }}>{u.initials}</span>
                        </div>
                        <div>
                          <div style={{ fontWeight: 500, fontSize: 12 }}>{u.name}</div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>{u.areaLabel ?? u.role}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {searchTrimmed.length >= 2 && filteredUsers.length === 0 && (
                  <p style={{ margin: '5px 0 0', fontSize: 10, color: '#94a3b8' }}>Sin resultados para "{search}"</p>
                )}
                {searchTrimmed.length === 1 && (
                  <p style={{ margin: '5px 0 0', fontSize: 10, color: '#94a3b8' }}>Escribe al menos 2 letras...</p>
                )}
              </div>
            )}
          </div>

          {/* ── Comentarios ───
              Son los de la tarjeta del tablero, no una copia: el desarrollador
              los escribe allá y el líder los lee aquí sin cambiar de vista, que
              era el motivo de traerlos. */}
          <div style={{ marginBottom: 22 }}>
            <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 700, color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquare size={13} color="#2563eb"/> Comentarios
              {comentarios.length > 0 && <span style={{ fontSize: 9, color: '#94a3b8', fontWeight: 400 }}>({comentarios.length})</span>}
            </p>

            {comentarios.length === 0 && (
              <p style={{ margin: '0 0 10px', fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>
                Sin comentarios todavía.
              </p>
            )}
            {comentarios.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 10 }}>
                {comentarios.map(c => (
                  <div key={c.id} style={{ display: 'flex', gap: 8 }}>
                    <div style={{ width: 24, height: 24, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                                  background: (c.userColor || '#64748b') + '20', color: c.userColor || '#64748b',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  fontSize: 9, fontWeight: 700 }}>{c.userInitials}</div>
                    <div style={{ flex: 1, background: '#f8fafc', border: '0.5px solid #e2e8f0',
                                  borderRadius: 9, padding: '7px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 2 }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: '#374151' }}>{c.userName}</span>
                        <span style={{ fontSize: 9, color: '#94a3b8' }}>{c.date}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: 11, color: '#475569', lineHeight: 1.55,
                                  whiteSpace: 'pre-wrap' }}>{c.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {puedeComentar && (
              <div style={{ display: 'flex', gap: 7, alignItems: 'flex-end' }}>
                <textarea value={comentario} onChange={e => setComentario(e.target.value)}
                  placeholder="Escribe un comentario…"
                  onKeyDown={e => {
                    // Enter envía; con Shift hace salto de línea, como en cualquier chat.
                    if (e.key === 'Enter' && !e.shiftKey && comentario.trim()) {
                      e.preventDefault(); onComentar(comentario.trim()); setComentario('');
                    }
                  }}
                  style={{ flex: 1, minHeight: 52, resize: 'vertical', padding: '8px 10px', fontSize: 11,
                           fontFamily: 'inherit', border: '0.5px solid #e2e8f0', borderRadius: 9,
                           outline: 'none', color: '#374151' }}/>
                <button type="button" disabled={!comentario.trim()}
                  onClick={() => { onComentar(comentario.trim()); setComentario(''); }}
                  style={{ padding: '8px 12px', fontSize: 11, fontWeight: 600, borderRadius: 9, border: 'none',
                           background: comentario.trim() ? '#2563eb' : '#e2e8f0',
                           color: comentario.trim() ? '#fff' : '#94a3b8',
                           cursor: comentario.trim() ? 'pointer' : 'default' }}>Comentar</button>
              </div>
            )}
          </div>

          {/* ── Historial ─── */}
          <div>
            <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 700, color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={13} color="#64748b"/> Historial
              {actHistorial.length > 0 && <span style={{ fontSize: 9, color: '#94a3b8', fontWeight: 400 }}>({actHistorial.length})</span>}
            </p>
            {actHistorial.length === 0
              ? <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 12px', background:'#f8fafc', borderRadius:8, border:'1px dashed #e2e8f0' }}>
                  <Clock size={14} color="#94a3b8" style={{ flexShrink:0 }}/>
                  <p style={{ margin: 0, fontSize: 11, color: '#94a3b8' }}>Los cambios que marques aquí quedarán registrados automáticamente con fecha, hora y usuario.</p>
                </div>
              : <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {actHistorial.map(h => (
                    <div key={h.id} style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
                      <div style={{ width: 24, height: 24, borderRadius: '50%', background: h.userColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                        <span style={{ fontSize: 8, color: '#fff', fontWeight: 700 }}>{h.userInitials}</span>
                      </div>
                      <div>
                        <p style={{ margin: 0, fontSize: 11, color: '#374151', lineHeight: 1.4 }}>
                          <strong>{h.userName}</strong>{' '}
                          {h.action === 'checked' ? <span style={{ color: '#15803d' }}>completó</span> : <span style={{ color: '#dc2626' }}>desmarcó</span>}{' '}
                          <em style={{ color: '#64748b' }}>"{h.etapaLabel}"</em>
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: 9, color: '#94a3b8' }}>
                          {new Date(h.timestamp).toLocaleString('es-CO', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      </div>
    </>
  );
}

// ─── EntregableSection ────────────────────────────────────────────────────────

function EntregableSection({ block, projectId, sectionIdx, getActivityPct, setActivityPct, esPctManual, onActivityClick, onGoEstimaciones, todayWeekIdx, diaHabil = 5, getDoneDate, getDoneDateISO, onDoneDateChange, getHilos, onHiloClick, planStartDate, holidays, weekLabels, issues, changes, planKey, planWeeks }: {
  block: PlanEntregable; projectId: string; sectionIdx: number;
  getActivityPct: (i: number) => number;
  setActivityPct: (i: number, pct: number) => void;
  esPctManual?: (i: number) => boolean;
  planWeeks?: number;
  onActivityClick: (i: number, act: PlanActivity) => void;
  onGoEstimaciones?: () => void;
  todayWeekIdx?: number;
  /** Día hábil dentro de la semana en curso (1..5). */
  diaHabil?: number;
  getDoneDate?: (i: number) => string | undefined;
  getDoneDateISO?: (i: number) => string | undefined;
  onDoneDateChange?: (i: number, ymd: string | undefined) => void;
  getHilos?: (i: number) => MailHilo[];
  onHiloClick?: (h: MailHilo) => void;
  planStartDate?: string;
  holidays?: Set<string>;
  weekLabels?: string[];
  issues?: PlanIssue[];
  changes?: BitacoraEntry[];
  planKey?: string;
}) {
  const effectiveActivities = block.activities.map((a, i) => ({ ...a, pct: getActivityPct(i) }));
  // Issues abiertos por actividad + semanas afectadas (desde inicio hasta fin o hoy).
  // Un issue puede vivir en otro cronograma del proyecto e impactar tareas de este.
  const todayISO = new Date().toISOString().slice(0, 10);
  const hits = (imps: PlanImpact[], i: number) => imps.some(m => m.planKey === planKey && m.entregableId === block.id && m.actIdx === i);
  function changesFor(i: number): BitacoraEntry[] { return (changes ?? []).filter(c => hits(c.impacts ?? [], i)); }
  function extFor(i: number) {
    const a = block.activities[i];
    const ex = extensionFor(changes, planKey, block.id, i, a.endWeek, issues, holidays);
    const d = holidays ? effectiveEndDate(planStartDate, a.endWeek, ex.days, holidays) : null;
    return { ...ex, newEndLabel: d ? fmtCalDate(d) : undefined };
  }
  function issuesFor(i: number): { list: PlanIssue[]; weeks: Record<number, 'alerta' | 'bloqueante'> } {
    // Bloqueantes: abiertos y resueltos (el bloqueo ya ocurrió y queda en el cronograma). Alertas: solo abiertas.
    const list = (issues ?? []).filter(x => (x.type === 'bloqueante' || !x.endDate) && hits(issueImpacts(x), i));
    const weeks: Record<number, 'alerta' | 'bloqueante'> = {};
    if (planStartDate && holidays) {
      list.forEach(x => {
        const a = dateToBusinessWeekIdx(planStartDate, x.startDate, holidays);
        const b = dateToBusinessWeekIdx(planStartDate, x.endDate ?? todayISO, holidays);
        for (let w = Math.max(0, a); w <= Math.max(a, b) && w < semanasGrid; w++) {
          if (x.type === 'bloqueante' || !weeks[w]) weeks[w] = x.type;
        }
      });
    }
    return { list, weeks };
  }
  // El real de la fase tiene que pesarse con la misma regla que el esperado que
  // va a su lado. Con 'actividad-semana' cada actividad vale por sus casillas
  // —una de 3 semanas pesa el triple que una de 1— y es la regla de tres del
  // Excel del PM: 3 casillas al 80% aportan 2.4 de 18. Esta insignia promediaba
  // los % a secas mientras el esperado ya contaba por casillas, así que la
  // diferencia restaba dos cosas distintas: Documentación y Gobierno marcaba
  // 45.5% (media de 11 actividades) contra el 36.7% del Excel.
  const faseAvance: AvanceFase = {
    id: block.id, label: block.name,
    activities: block.activities.map((a, i) => ({
      weeks: a.weeks, startWeek: a.startWeek, endWeek: a.endWeek, pct: getActivityPct(i),
    })),
  };
  const effectivePctReal = block.activities.length === 0
    ? block.pctReal
    // Real y esperado se miden igual: por casillas. Si no, la diferencia entre
    // ambos no significa nada —era lo que pasaba en los planes con ponderación
    // «por actividad», donde el esperado iba por casillas y el real no—.
    : parseFloat(realFase(faseAvance, 'actividad-semana').toFixed(1));
  // pctExp dinámico: promedio de lo que debería estar completado hoy según el Gantt
  // Esperado sobre la línea base y esperado replanificado (fin corrido por cambios funcionales)
  // El esperado de la fase tiene que usar el mismo método que el resto del plan.
  // Con 'actividad-semana' (el del Excel del PM) se cuenta por casillas: factor de
  // la fase = 100 / casillas, acumulado hasta hoy. Antes esta insignia siempre
  // contaba por actividades — "¿cuántas deberían estar al 100%?" — y en una fase
  // cuyas tareas terminan todas más adelante daba 0% aunque ya hubiera semanas
  // corridas. Es lo que pasaba en Componentes ADA: 0% aquí contra 25% en el Excel.
  const semanasFase = planWeeks ?? Math.max(1, ...block.activities.map(a => a.endWeek));
  // Una fase más larga que el cronograma no es una fase larga: son casillas que
  // se quedaron fuera de cuadro en Estimaciones al bajar las semanas. La matriz
  // no las dibuja y aquí sí, así que el plan sale con más semanas de las que se
  // cuadraron. Se avisa donde se ve el problema, que es aquí.
  const ultimaDeLaFase = ultimaSemanaMarcada([{ activities: block.activities }]);
  const faseDesbordada = planWeeks !== undefined && ultimaDeLaFase > planWeeks;
  // Interpolado al día hábil en curso, igual que el general: un jueves no puede
  // exigir el trabajo que toca entregar el viernes.
  const esperadoPorCasillas = (fase: AvanceFase) =>
    todayWeekIdx === undefined ? block.pctExp
      : esperadoFase(fase, Math.max(semanasFase, todayWeekIdx + 1), todayWeekIdx + 1, diaHabil);

  // El esperado siempre por casillas, sea cual sea la ponderación elegida.
  // «Cuánto debería llevar a esta altura del calendario» es una pregunta de
  // tiempo transcurrido, no de cómo se reparte el peso entre actividades.
  const basePctExp = block.activities.length === 0 || todayWeekIdx === undefined
    ? block.pctExp
    : esperadoPorCasillas(faseAvance);
  const extsFase = block.activities.map((a, i) => extensionFor(changes, planKey, block.id, i, a.endWeek, issues, holidays));
  const sectionHasExt = extsFase.some(e => e.days > 0);
  // La celda morada de «Impacto» por fase queda oculta por ahora, a pedido.
  // El cálculo se mantiene a propósito: no cuesta nada, y volver a enseñarla
  // es cambiar esta línea a `true` y nada más. Ojo: la del pie del cronograma
  // («IMPACTO EN LA ENTREGA») es otra celda distinta y no depende de esto.
  const MOSTRAR_IMPACTO_FASE = false;

  // Cuánto se corre el fin de la fase: el de la tarea que más tarde acaba ahora
  // menos el que acababa antes. Sumar los días de todas las tareas diría que
  // dos bloqueadas la misma semana cuestan el doble de calendario, y no.
  const finBase = Math.max(0, ...block.activities.map(a => a.endWeek));
  const finEfectivo = Math.max(0, ...extsFase.map(e => e.effEndWeek));
  const diasFase = Math.round((finEfectivo - finBase) * 5);
  const diasPerdidos = extsFase.reduce((s, e) => s + e.days, 0);
  const tareasCorridas = extsFase.filter(e => e.days > 0).length;
  // Lo que se enseña debajo del impacto no es la suma de días perdidos por
  // tarea —eso contaba dos veces el mismo bloqueo— sino los días hábiles en que
  // esta fase estuvo con algún bloqueante abierto, cada día una sola vez.
  const bloqueantesFase = issues.filter(i => i.type === 'bloqueante'
    && issueImpacts(i).some(m => m.planKey === planKey && m.entregableId === block.id));
  const diasBloqueoFase = holidays
    ? diasBloqueados(bloqueantesFase, holidays, new Date().toISOString().slice(0, 10)) : 0;
  // Columnas del Gantt: las semanas del plan y, si una extensión corrió el fin
  // más allá, hasta donde llegue. Nunca una constante.
  const semanasGrid = Math.max(1, semanasFase, finEfectivo);
  // La diferencia que se reporta es contra la línea base: es el compromiso.
  // El replanificado explica por qué, no sustituye a lo que se prometió.
  const dif = parseFloat((effectivePctReal - basePctExp).toFixed(1));
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setExpanded(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n; });

  return (
    <div data-gantt-section={sectionIdx} style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <span style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
          <h4 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#9f1239' }}>{block.name}</h4>
          {faseDesbordada && (
            <span
              onClick={onGoEstimaciones}
              title={`Esta fase tiene casillas hasta la semana ${ultimaDeLaFase} y el cronograma se cuadró a ${planWeeks}. En la matriz de Estimaciones no se ven, porque solo dibuja ${planWeeks} columnas. Vuelve a generar el plan desde Estimaciones y se recortan.`}
              style={{ display:'flex', alignItems:'center', gap:4, fontSize:9.5, fontWeight:700, color:'#b45309',
                       background:'#fffbeb', border:'1px solid #fde68a', borderRadius:6, padding:'2px 8px',
                       cursor: onGoEstimaciones ? 'pointer' : 'default' }}>
              <AlertTriangle size={10}/> Llega a S{ultimaDeLaFase} y el cronograma tiene {planWeeks}
            </span>
          )}
        </span>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
          <span style={{ fontSize: 9, color: '#94a3b8', marginRight: 2, display: 'flex', alignItems: 'center', gap: 3 }}>
            <LayoutList size={10}/> Click actividad para etapas
          </span>
          {[{ label:'Avance real', val:`${effectivePctReal}%`, bg:'#374151' },
            { label: sectionHasExt ? 'Esperado · base' : 'Esperado', val:`${basePctExp}%`, bg:'#4b5563' },
            { label:'Diferencia', val:fmt1(dif), bg:difBg(dif), c:difColor(dif) },
            ...(sectionHasExt && MOSTRAR_IMPACTO_FASE ? [{
              // El impacto se dice en la misma unidad siempre: 0 d es comparable
              // con +5 d, y «cabe» no lo era. Debajo va lo que costó de verdad:
              // los días hábiles que la fase pasó bloqueada, sin sumar dos veces
              // el mismo día porque hubiera dos tareas paradas a la vez.
              label:'Impacto', val: diasFase > 0 ? `+${diasFase} d` : '0 d', bg:'#5b21b6',
              sub: etiquetaBloqueo(diasBloqueoFase),
              t: `${diasFase > 0 ? `El fin de la fase se corre ${diasFase} día(s) hábil(es). ` : 'El fin de la fase no se mueve: las tareas corridas no son las que marcan el cierre. '}`
                 + `${diasBloqueoFase > 0 ? `${diasBloqueoFase} día(s) hábil(es) con algún bloqueante abierto, contados una sola vez. ` : ''}`
                 + `${diasPerdidos} d en ${tareasCorridas} tarea(s) por cambios y bloqueantes.`,
            }] : [])].map(b => (
            <div key={b.label} title={(b as { t?: string }).t} style={{ textAlign:'center', padding:'4px 12px', background: b.bg, borderRadius:7 }}>
              <div style={{ fontSize:8, color: (b as any).c ?? '#9ca3af', marginBottom:1 }}>{b.label}</div>
              <div style={{ fontSize:15, fontWeight:700, color: (b as any).c ?? '#fff' }}>{b.val}</div>
              {(b as { sub?: string }).sub && (
                <div style={{ fontSize:8, color:'#c4b5fd', marginTop:1 }}>{(b as { sub?: string }).sub}</div>
              )}
            </div>
          ))}
        </div>
      </div>
      {block.activities.length > 0 ? (
        <div data-gantt-table style={{ overflowX: 'auto', borderRadius: 8, border: '0.5px solid #e2e8f0' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 288 + semanasGrid * CELL_W }}>
            <thead>
              <tr style={{ background: '#881337' }}>
                <th style={{ padding:'6px 10px', textAlign:'left', fontSize:10, color:'#fff', fontWeight:600, minWidth:230 }}>Actividades / Avance</th>
                <th style={{ padding:'6px', textAlign:'center', fontSize:10, color:'#fff', fontWeight:600, width:50 }}>%</th>
                {weekCols(semanasGrid).map((w, i) => {
                  const isToday = todayWeekIdx !== undefined && todayWeekIdx >= 0 && i === todayWeekIdx;
                  // Fecha dinámica: si tenemos startDate la calculamos; si no, fallback a WEEKS[i].d
                  let dateLabel = w.d;
                  if (weekLabels && weekLabels[i]) {
                    // weekLabel formato "S1 · 2 jun" → extraer "2 jun"
                    dateLabel = weekLabels[i].replace(/^S\d+\s*[··]\s*/, '');
                  } else if (planStartDate && holidays) {
                    const d = weekToActualDate(planStartDate, i + 1, holidays);
                    if (d) dateLabel = `${d.getDate()}/${d.getMonth() + 1}`;
                  }
                  return (
                    <th key={i} style={{ position:'relative', width:CELL_W, padding:'4px 2px', textAlign:'center', borderLeft:'0.5px solid rgba(255,255,255,0.15)', background: isToday ? 'rgba(22,163,74,0.25)' : undefined }}>
                      {isToday && <RayaHoy diaHabil={diaHabil}/>}
                      {isToday && <div style={{ fontSize:6, fontWeight:800, color:'#86efac', letterSpacing:'.05em', lineHeight:1.2 }}>HOY</div>}
                      <div style={{ fontSize:9, fontWeight:700, color: isToday ? '#fff' : '#fce7f3' }}>{w.l}</div>
                      <div style={{ fontSize:7, color: isToday ? '#bbf7d0' : '#fbcfe8' }}>{dateLabel}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {effectiveActivities.map((act, i) => (
                <React.Fragment key={i}>
                  <GanttRow act={act} effectivePct={act.pct} idx={i} expanded={expanded.has(i)} onToggle={() => toggle(i)}
                    onPctChange={v => setActivityPct(i, v)} pctManual={esPctManual?.(i) ?? false}
                    onActivityClick={() => onActivityClick(i, block.activities[i])}
                    todayWeekIdx={todayWeekIdx} diaHabil={diaHabil} doneDateLabel={getDoneDate?.(i)}
                    doneDateISO={getDoneDateISO?.(i)}
                    hilos={getHilos?.(i) ?? []} holidays={holidays} onHiloClick={onHiloClick}
                    onDoneDateChange={onDoneDateChange ? (v => onDoneDateChange(i, v)) : undefined}
                    issues={issuesFor(i).list} issueWeeks={issuesFor(i).weeks} changes={changesFor(i)} ext={extFor(i)} weeks={semanasGrid}/>
                  {expanded.has(i) && act.subtasks?.map((sub, si) => (
                    <GanttRow key={`sub-${si}`} act={{ name:sub.name, pct:sub.pct, pctExp:sub.pct, startWeek:act.startWeek, endWeek:act.endWeek, ...(sub.optional?{optional:true}as any:{}) }} effectivePct={sub.pct} idx={si} expanded={false} onToggle={() => {}} isSubtask weeks={semanasGrid}/>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ padding:'16px 20px', background:'#fafbff', borderRadius:8, border:'1px dashed #e2e8f0', display:'flex', alignItems:'center', gap:12 }}>
          <div style={{ width:32, height:32, borderRadius:8, background:'#f1f5f9', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <Clock size={15} color="#94a3b8"/>
          </div>
          <div style={{ flex:1 }}>
            <p style={{ margin:'0 0 2px', fontSize:12, fontWeight:500, color:'#64748b' }}>Plan de actividades pendiente de configuración</p>
            <p style={{ margin:0, fontSize:11, color:'#94a3b8' }}>El líder técnico cargará el desglose de etapas en <strong>Estimaciones</strong></p>
          </div>
          {onGoEstimaciones && (
            <button onClick={onGoEstimaciones} style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 13px', background:'#0d9488', color:'#fff', border:'none', borderRadius:7, cursor:'pointer', fontSize:11, fontWeight:500, flexShrink:0, whiteSpace:'nowrap' }}>
              Ir a Estimaciones →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Secciones plegables: correos y links del proyecto ───────────────────────
// Van justo debajo de alertas/bloqueantes y pasos porque en la reunión se leen
// seguidas: «esto está frenado — por este correo — y el documento es este».
// Plegadas por omisión; lo que importa es tenerlas a un clic, no ocupando
// media pantalla.

interface LinkProyecto { id: string; projectId: string; title: string; url: string; category: string; descripcion: string }

function leerLinks(): LinkProyecto[] {
  try { return JSON.parse(localStorage.getItem('timia_links') ?? '[]'); } catch { return []; }
}

function Plegable({ titulo, icono, cuenta, color, children, accion }: {
  titulo: string; icono: React.ReactNode; cuenta: number; color: string;
  children: React.ReactNode; accion?: React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:10, overflow:'hidden' }}>
      <div style={{ display:'flex', alignItems:'center', gap:7, padding:'9px 12px',
                    cursor:'pointer', userSelect:'none' }}
           onClick={() => setAbierto(a => !a)}>
        {abierto ? <ChevronDown size={13} color="#94a3b8"/> : <ChevronRight size={13} color="#94a3b8"/>}
        <span style={{ color, display:'flex' }}>{icono}</span>
        <span style={{ fontSize:11, fontWeight:600, color:'#374151', flex:1 }}>{titulo}</span>
        <span style={{ fontSize:10, fontWeight:700, color: cuenta ? color : '#cbd5e1',
                       background: cuenta ? `${color}15` : '#f8fafc', borderRadius:10, padding:'1px 7px' }}>
          {cuenta}
        </span>
        {accion && <span onClick={e => e.stopPropagation()} style={{ display:'flex' }}>{accion}</span>}
      </div>
      {abierto && <div style={{ padding:'0 12px 11px', borderTop:'0.5px solid #f1f5f9' }}>{children}</div>}
    </div>
  );
}

function CorreosPlegable({ hilos, holidays, onAbrir, onNuevo }: {
  hilos: MailHilo[]; holidays: Set<string>;
  onAbrir?: (h: MailHilo) => void; onNuevo?: () => void;
}) {
  const abiertos = hilos.filter(h => h.estado === 'abierto');
  const orden = [...hilos].sort((a, b) =>
    (a.estado === b.estado ? 0 : a.estado === 'abierto' ? -1 : 1) || (b.desde ?? '').localeCompare(a.desde ?? ''));
  return (
    <Plegable titulo="Correos" icono={<Mail size={12}/>} cuenta={abiertos.length} color="#2563eb"
      accion={onNuevo && (
        <button onClick={onNuevo} title="Registrar un hilo de correo"
          style={{ border:'0.5px solid #bfdbfe', background:'#eff6ff', color:'#2563eb', borderRadius:6,
                   padding:'2px 7px', fontSize:10, fontWeight:600, cursor:'pointer', display:'flex',
                   alignItems:'center', gap:3 }}><Plus size={10}/> Hilo</button>
      )}>
      {orden.length === 0
        ? <p style={{ margin:'9px 0 0', fontSize:11, color:'#94a3b8' }}>Sin hilos registrados en este plan.</p>
        : <div style={{ marginTop:8, display:'flex', flexDirection:'column', gap:5 }}>
            {orden.map(h => (
              <div key={h.id} onClick={() => onAbrir?.(h)}
                style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 9px', borderRadius:8,
                         background: h.estado === 'abierto' ? '#f8fafc' : '#fff',
                         border:'0.5px solid #f1f5f9', cursor: onAbrir ? 'pointer' : 'default' }}>
                <HiloBadge hilos={[h]} holidays={holidays} onClick={() => onAbrir?.(h)}/>
                <span style={{ fontSize:11, color:'#374151', flex:1, overflow:'hidden',
                               textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{h.asunto}</span>
                {h.estado === 'resuelto' && (
                  <span style={{ fontSize:9, color:'#15803d', background:'#f0fdf4', borderRadius:10,
                                 padding:'1px 6px', fontWeight:600 }}>resuelto</span>
                )}
              </div>
            ))}
          </div>}
    </Plegable>
  );
}

/**
 * Un botón que copia y avisa. Lo usan las filas de links y la cabecera de la
 * sección: el equipo está en plataformas distintas y casi siempre el link se
 * pega en otra parte, no se abre aquí.
 */
function BotonCopiar({ texto, titulo, etiqueta }: { texto: string; titulo: string; etiqueta?: string }) {
  const [copiado, setCopiado] = useState(false);
  if (!texto) return null;
  return (
    <button type="button" title={titulo}
      onClick={e => {
        e.stopPropagation(); e.preventDefault();
        navigator.clipboard?.writeText(texto).catch(() => {});
        setCopiado(true); setTimeout(() => setCopiado(false), 1600);
      }}
      style={{ display:'inline-flex', alignItems:'center', gap:3, flexShrink:0, cursor:'pointer',
               border:`0.5px solid ${copiado ? '#a7f3d0' : '#e9d5ff'}`,
               background: copiado ? '#ecfdf5' : '#faf5ff',
               color: copiado ? '#059669' : '#7c3aed',
               borderRadius:6, padding: etiqueta ? '2px 7px' : '3px 5px',
               fontSize:10, fontWeight:600 }}>
      {copiado ? <Check size={10}/> : <Copy size={10}/>}
      {etiqueta && (copiado ? 'Copiado' : etiqueta)}
    </button>
  );
}

function LinksPlegable({ links, onVerTodos }: { links: LinkProyecto[]; onVerTodos?: () => void }) {
  const porCategoria = new Map<string, LinkProyecto[]>();
  links.forEach(l => porCategoria.set(l.category || 'Otros', [...(porCategoria.get(l.category || 'Otros') ?? []), l]));
  return (
    <Plegable titulo="Links importantes" icono={<Link2 size={12}/>} cuenta={links.length} color="#7c3aed"
      accion={(
        <span style={{ display:'flex', alignItems:'center', gap:5 }}>
          {links.length > 0 && (
            <BotonCopiar texto={listaParaPegar(links)} etiqueta="Copiar lista"
              titulo="Copiar todos los links de este plan, agrupados por categoría"/>
          )}
          {onVerTodos && (
            <button onClick={onVerTodos} title="Abrir la vista completa de links"
              style={{ border:'0.5px solid #e9d5ff', background:'#faf5ff', color:'#7c3aed', borderRadius:6,
                       padding:'2px 7px', fontSize:10, fontWeight:600, cursor:'pointer' }}>Ver todos</button>
          )}
        </span>
      )}>
      {links.length === 0
        ? <p style={{ margin:'9px 0 0', fontSize:11, color:'#94a3b8' }}>
            Sin links de este proyecto. Se agregan en Links.</p>
        : <div style={{ marginTop:8, display:'flex', flexDirection:'column', gap:9 }}>
            {Array.from(porCategoria.entries()).map(([cat, ls]) => (
              <div key={cat}>
                <p style={{ margin:'0 0 4px', fontSize:9, fontWeight:700, color:'#94a3b8',
                            textTransform:'uppercase', letterSpacing:'.05em' }}>{cat}</p>
                <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                  {ls.map(l => {
                    const url = urlDeLink(l);
                    const ticket = ticketDeLink(l);
                    return (
                      <div key={l.id} title={l.descripcion || url}
                        style={{ display:'flex', alignItems:'center', gap:6, padding:'5px 8px', borderRadius:7,
                                 background:'#f8fafc', border:'0.5px solid #f1f5f9' }}>
                        <Link2 size={11} color="#7c3aed" style={{ flexShrink:0 }}/>
                        <span style={{ fontSize:11, color:'#374151', overflow:'hidden',
                                       textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1 }}>{l.title}</span>
                        {ticket && (
                          <span title="Ticket de Helix: el link copiado abre el seguimiento en Smart IT"
                            style={{ fontSize:9, fontWeight:700, color:'#6d28d9', background:'#ede9fe',
                                     borderRadius:10, padding:'1px 6px', flexShrink:0,
                                     fontFamily:'ui-monospace, Menlo, monospace' }}>{ticket}</span>
                        )}
                        <BotonCopiar texto={url} titulo={`Copiar el link: ${url}`}/>
                        <BotonCopiar texto={lineaParaPegar(l)} titulo={`Copiar nombre y link: ${lineaParaPegar(l)}`}
                          etiqueta="Nombre"/>
                        {url && (
                          <a href={url} target="_blank" rel="noopener noreferrer" title="Abrirlo en una pestaña nueva"
                            onClick={e => e.stopPropagation()}
                            style={{ display:'inline-flex', color:'#94a3b8', flexShrink:0, padding:2 }}>
                            <ExternalLink size={11}/>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>}
    </Plegable>
  );
}

// ─── IssuesPanel — alertas y bloqueantes con inicio/fin e impacto ─────────────

// Los colores salen de la paleta común (lib/ui): este ámbar era el tercero del
// producto y hacía que la misma alerta se viera distinta aquí y en T&M.
const ISSUE_STYLE = {
  alerta:     { icon:'⚠', label:'Alerta',     tc:ESTADO_UI.alerta.texto,  bg:ESTADO_UI.alerta.fondo,  bc:ESTADO_UI.alerta.borde,  solid:ESTADO_UI.alerta.solido },
  bloqueante: { icon:'⛔', label:'Bloqueante', tc:ESTADO_UI.bloqueo.texto, bg:ESTADO_UI.bloqueo.fondo, bc:ESTADO_UI.bloqueo.borde, solid:ESTADO_UI.bloqueo.solido },
} as const;

function daysBetween(aISO: string, bISO: string): number {
  const a = new Date(aISO + 'T12:00:00').getTime(), b = new Date(bISO + 'T12:00:00').getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}
function fmtShort(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  return `${d.getDate()} ${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][d.getMonth()]}`;
}

function IssuesPanel({ plan, issues, legacy, userName, onChange, outlines, hilos = [], onHiloClick, readOnly = false }: {
  plan: WorkPlan;
  issues: PlanIssue[];
  legacy: { type: 'alerta' | 'bloqueante'; text: string }[];
  userName: string;
  onChange: (next: PlanIssue[]) => void;
  outlines: PlanOutline[];
  /** Hilos del plan, para poder enlazar un correo a la alerta. */
  hilos?: MailHilo[];
  onHiloClick?: (h: MailHilo) => void;
  readOnly?: boolean;
}) {
  const [picker, setPicker] = useState(false);
  const todayISO = new Date().toISOString().slice(0, 10);
  const [adding, setAdding]       = useState<null | 'alerta' | 'bloqueante'>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const [resolveDate, setResolveDate] = useState(todayISO);
  // Un «resuelto» sin explicación no sirve en el seguimiento: la pregunta de la
  // reunión no es si se cerró, es cómo.
  const [resolveNota, setResolveNota] = useState('');
  // Una alerta no nace completa: la tarea que impacta se descubre después, el
  // bloqueante se extiende a otra fase, el título se escribió a la carrera. Sin
  // edición solo quedaba borrar y volver a crear, y eso pierde quién la abrió.
  const [editando, setEditando] = useState<string | null>(null);
  const empty = { title:'', detail:'', startDate: todayISO, endDate: '', notaCierre:'', responsable:'', impacts: [] as PlanImpact[], hiloIds: [] as string[] };
  const [form, setForm] = useState(empty);

  const open   = issues.filter(i => !i.endDate).sort((a,b) => (a.type === b.type ? a.startDate.localeCompare(b.startDate) : a.type === 'bloqueante' ? -1 : 1));
  const closed = issues.filter(i => !!i.endDate).sort((a,b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''));

  const enEdicion = editando ? issues.find(i => i.id === editando) ?? null : null;
  /** El tipo que manda el formulario: el que se está creando o el que se edita. */
  const [tipoForm, setTipoForm] = useState<'alerta' | 'bloqueante'>('alerta');
  const formAbierto = !!adding || !!enEdicion;

  function cerrarForm() { setAdding(null); setEditando(null); setForm(empty); }
  function abrirNuevo(t: 'alerta' | 'bloqueante') {
    setEditando(null); setAdding(t); setTipoForm(t); setForm(empty);
  }
  function editar(i: PlanIssue) {
    setAdding(null); setResolving(null); setEditando(i.id); setTipoForm(i.type);
    setForm({ title: i.title, detail: i.detail ?? '', startDate: i.startDate,
              endDate: i.endDate ?? '', notaCierre: i.notaCierre ?? '',
              responsable: i.responsable ?? '', impacts: issueImpacts(i),
              hiloIds: i.hiloIds ?? [] });
  }

  function submit() {
    if (!formAbierto || !form.title.trim()) return;
    const campos = {
      type: tipoForm, title: form.title.trim(), detail: form.detail.trim() || undefined,
      startDate: form.startDate || todayISO, impacts: form.impacts,
      notaCierre: form.notaCierre.trim() || undefined,
      responsable: form.responsable.trim() || undefined,
      hiloIds: form.hiloIds.length ? form.hiloIds : undefined,
    };
    if (enEdicion) {
      onChange(issues.map(i => i.id === enEdicion.id
        ? aplicarEdicionIssue(i, { ...campos, endDate: form.endDate || undefined }, userName)
        : i));
    } else {
      onChange([...issues, {
        id: `is-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
        planKey: plan.planKey, ...campos,
        createdBy: userName, createdAt: new Date().toISOString(),
      }]);
    }
    cerrarForm();
  }
  function resolve(id: string) {
    onChange(issues.map(i => i.id === id
      ? { ...i, endDate: resolveDate || todayISO, closedBy: userName, closedAt: new Date().toISOString(),
          notaCierre: resolveNota.trim() || undefined }
      : i));
    cerrarResolucion();
  }
  /** Cierra la alerta y abre el bloqueante que la releva, enlazados. */
  function escalar(i: PlanIssue) {
    const [cerrada, nuevo] = escalarAlerta(i, resolveNota.trim(), userName, resolveDate || todayISO);
    onChange([...issues.map(x => x.id === i.id ? cerrada : x), nuevo]);
    cerrarResolucion();
  }
  function cerrarResolucion() { setResolving(null); setResolveNota(''); }
  function reopen(id: string) { onChange(issues.map(i => i.id === id ? { ...i, endDate: undefined, closedBy: undefined, closedAt: undefined } : i)); }
  function remove(id: string) { if (window.confirm('¿Eliminar este registro?')) onChange(issues.filter(i => i.id !== id)); }

  const nBloq = open.filter(i => i.type === 'bloqueante').length, nAlert = open.filter(i => i.type === 'alerta').length;
  const headBg = nBloq ? '#fef2f2' : nAlert ? '#fef9c3' : '#f8fafc';
  const headBc = nBloq ? '#fecaca' : nAlert ? '#fde68a' : '#e2e8f0';

  const row = (i: PlanIssue) => {
    const st = ISSUE_STYLE[i.type]; const isOpen = !i.endDate;
    const days = daysBetween(i.startDate, i.endDate ?? todayISO);
    const imps = issueImpacts(i);
    const esta = editando === i.id;
    return (
      <div key={i.id} style={{ display:'flex', alignItems:'flex-start', gap:7, padding:'6px 8px', margin:'3px 0', borderRadius:7, background: esta ? st.bg : isOpen ? '#fff' : '#f8fafc', border:`${esta ? 1 : 0.5}px solid ${esta ? st.solid : isOpen ? st.bc : '#e2e8f0'}`, opacity: isOpen ? 1 : .75 }}>
        <span style={{ fontSize:12, flexShrink:0, marginTop:1 }}>{st.icon}</span>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontSize:11, color:'#111', fontWeight:600, lineHeight:1.4 }}>{i.title}</div>
          {i.detail && <div style={{ fontSize:10, color:'#64748b', lineHeight:1.4, marginTop:1 }}>{i.detail}</div>}
          <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:4, flexWrap:'wrap' }}>
            <span style={{ fontSize:9, color: st.tc, fontWeight:600, background: st.bg, borderRadius:4, padding:'1px 5px' }}>
              {fmtShort(i.startDate)} → {i.endDate ? fmtShort(i.endDate) : 'abierta'} · {days} día{days!==1?'s':''}
            </span>
            {i.responsable
              ? <span title="Responsable de destrabarlo" style={{ fontSize:9, fontWeight:600, color:'#334155', background:'#f1f5f9', border:'0.5px solid #e2e8f0', borderRadius:4, padding:'1px 6px' }}>👤 {i.responsable}</span>
              : isOpen && <span style={{ fontSize:9, color:'#cbd5e1' }}>sin responsable</span>}
            {imps.length
              ? <ImpactChips impacts={imps} plans={outlines} max={4}/>
              : <span style={{ fontSize:9, color:'#94a3b8' }}>sin tarea asociada</span>}
            {(i.hiloIds ?? []).map(id => {
              const h = hilos.find(x => x.id === id);
              if (!h) return null;
              return (
                <button key={id} onClick={() => onHiloClick?.(h)} title={h.asunto}
                  style={{ display:'inline-flex', alignItems:'center', gap:3, maxWidth:200, fontSize:9,
                           padding:'1px 6px', borderRadius:4, cursor: onHiloClick ? 'pointer' : 'default',
                           border:'0.5px solid #bfdbfe', background:'#eff6ff', color:'#1d4ed8', fontWeight:600 }}>
                  <Mail size={8} style={{ flexShrink:0 }}/>
                  <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{h.asunto}</span>
                </button>
              );
            })}
            <span style={{ fontSize:9, color:'#94a3b8' }}>· {i.createdBy.split(' ')[0]}{i.closedBy ? ` · cerró ${i.closedBy.split(' ')[0]}` : ''}</span>
            {i.origenId && <span title="Nació al escalar una alerta" style={{ fontSize:9, color:'#dc2626', background:'#fef2f2', border:'0.5px solid #fecaca', borderRadius:4, padding:'1px 5px', fontWeight:600 }}>escalado de una alerta</span>}
            {issues.some(x => x.origenId === i.id) && <span title="Esta alerta escaló" style={{ fontSize:9, color:'#dc2626', background:'#fef2f2', border:'0.5px solid #fecaca', borderRadius:4, padding:'1px 5px', fontWeight:600 }}>escaló a bloqueante</span>}
          </div>
          {i.notaCierre && (
            <div style={{ fontSize:10, color:'#15803d', background:'#f0fdf4', border:'0.5px solid #bbf7d0', borderRadius:6, padding:'4px 7px', marginTop:5, lineHeight:1.45 }}>
              <b style={{ fontWeight:600 }}>Cierre:</b> {i.notaCierre}
            </div>
          )}
          {resolving === i.id && (
            <div style={{ marginTop:6, padding:'7px 9px', background:'#f8fafc', border:'0.5px solid #e2e8f0', borderRadius:7 }}>
              <div style={{ display:'flex', alignItems:'center', gap:5, marginBottom:5 }}>
                <span style={{ fontSize:10, color:'#374151' }}>Fecha de fin:</span>
                <input type="date" value={resolveDate} min={i.startDate} max={todayISO} onChange={e => setResolveDate(e.target.value)}
                  style={{ fontSize:10, padding:'2px 5px', border:'0.5px solid #e2e8f0', borderRadius:5 }}/>
              </div>
              <textarea value={resolveNota} onChange={e => setResolveNota(e.target.value)} rows={2} autoFocus
                placeholder="¿Cómo se resolvió? (ej.: Gobierno aprobó el diccionario el viernes)"
                style={{ width:'100%', padding:'5px 8px', fontSize:10, border:'0.5px solid #e2e8f0', borderRadius:6, resize:'vertical', boxSizing:'border-box', lineHeight:1.5, marginBottom:5 }}/>
              <div style={{ display:'flex', gap:4, flexWrap:'wrap', alignItems:'center' }}>
                <button onClick={() => resolve(i.id)} style={{ fontSize:10, padding:'3px 9px', background:'#15803d', color:'#fff', border:'none', borderRadius:5, cursor:'pointer', fontWeight:600 }}>Confirmar fin</button>
                {i.type === 'alerta' && (
                  <button onClick={() => escalar(i)} title="Cierra la alerta y abre un bloqueante con las mismas tareas afectadas"
                    style={{ fontSize:10, padding:'3px 9px', background:'#fef2f2', color:'#dc2626', border:'0.5px solid #fecaca', borderRadius:5, cursor:'pointer', fontWeight:600 }}>
                    ⛔ Escalar a bloqueante
                  </button>
                )}
                <button onClick={cerrarResolucion} style={{ fontSize:10, padding:'3px 7px', background:'#f1f5f9', border:'none', borderRadius:5, cursor:'pointer' }}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
        {!readOnly && <div style={{ display:'flex', gap:3, flexShrink:0 }}>
          <button onClick={() => esta ? cerrarForm() : editar(i)} title="Editar: título, fechas, tipo y tareas afectadas"
            style={{ fontSize:9, padding:'2px 7px', background: esta ? st.solid : '#fff', color: esta ? '#fff' : '#64748b', border:`0.5px solid ${esta ? st.solid : '#e2e8f0'}`, borderRadius:5, cursor:'pointer', fontWeight:600, display:'flex', alignItems:'center', gap:3 }}>
            <Pencil size={9}/>{esta ? 'Cerrar' : 'Editar'}
          </button>
          {isOpen
            ? <button onClick={() => { setResolving(i.id); setResolveDate(todayISO); setResolveNota(''); setEditando(null); }} title="Reportar fin" style={{ fontSize:9, padding:'2px 7px', background:'#f0fdf4', color:'#15803d', border:'0.5px solid #bbf7d0', borderRadius:5, cursor:'pointer', fontWeight:600 }}>Resolver</button>
            : <button onClick={() => reopen(i.id)} title="Reabrir" style={{ fontSize:9, padding:'2px 7px', background:'#fff', color:'#64748b', border:'0.5px solid #e2e8f0', borderRadius:5, cursor:'pointer' }}>Reabrir</button>}
          <button onClick={() => remove(i.id)} style={{ border:'none', background:'none', cursor:'pointer', color:'#cbd5e1', padding:2, display:'flex' }}><Trash2 size={10}/></button>
        </div>}
      </div>
    );
  };

  return (
    <div style={{ background: headBg, borderRadius:10, padding:'10px 14px', border:`0.5px solid ${headBc}` }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8, flexWrap:'wrap' }}>
        <p style={{ margin:0, fontSize:11, fontWeight:600, color: nBloq ? '#dc2626' : nAlert ? '#a16207' : '#94a3b8', display:'flex', alignItems:'center', gap:5, flex:1 }}>
          <AlertTriangle size={12}/> Alertas y bloqueantes
          {open.length > 0 && <span style={{ marginLeft:4, background:'rgba(0,0,0,0.08)', borderRadius:10, padding:'0 6px', fontSize:10 }}>{nBloq ? `${nBloq} ⛔ ` : ''}{nAlert ? `${nAlert} ⚠` : ''}</span>}
        </p>
        {!readOnly && <>
        <button onClick={() => abrirNuevo('alerta')} style={{ border:'0.5px solid #fde68a', background:'#fef9c3', cursor:'pointer', color:'#a16207', borderRadius:6, padding:'2px 7px', display:'flex', alignItems:'center', gap:3, fontSize:10, fontWeight:600 }}><Plus size={10}/> Alerta</button>
        <button onClick={() => abrirNuevo('bloqueante')} style={{ border:'0.5px solid #fecaca', background:'#fef2f2', cursor:'pointer', color:'#dc2626', borderRadius:6, padding:'2px 7px', display:'flex', alignItems:'center', gap:3, fontSize:10, fontWeight:600 }}><Plus size={10}/> Bloqueante</button>
        </>}
      </div>

      {formAbierto && (() => { const st = ISSUE_STYLE[tipoForm]; return (
        <div style={{ background:'#fff', border:`0.5px solid ${st.bc}`, borderRadius:8, padding:'10px 12px', marginBottom:8 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8, flexWrap:'wrap' }}>
            <p style={{ margin:0, fontSize:10, fontWeight:600, color:st.tc }}>
              {st.icon} {enEdicion ? `Editando: ${enEdicion.title}` : `Nuevo ${st.label.toLowerCase()}`}
            </p>
            {/* Una alerta que se complica pasa a bloqueante sin perder su historia. */}
            <div style={{ display:'flex', gap:3, marginLeft:'auto' }}>
              {(['alerta','bloqueante'] as const).map(t => (
                <button key={t} onClick={() => setTipoForm(t)}
                  style={{ fontSize:9, padding:'2px 8px', borderRadius:5, cursor:'pointer', fontWeight:600,
                           border:`0.5px solid ${tipoForm===t ? ISSUE_STYLE[t].solid : '#e2e8f0'}`,
                           background: tipoForm===t ? ISSUE_STYLE[t].bg : '#fff',
                           color: tipoForm===t ? ISSUE_STYLE[t].tc : '#94a3b8' }}>
                  {ISSUE_STYLE[t].icon} {ISSUE_STYLE[t].label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:`1fr 130px${enEdicion ? ' 130px' : ''}`, gap:6, marginBottom:6 }}>
            <input autoFocus value={form.title} onChange={e => setForm(f => ({ ...f, title:e.target.value }))} placeholder="¿Qué está pasando?"
              onKeyDown={e => { if (e.key==='Enter') submit(); if (e.key==='Escape') cerrarForm(); }}
              style={{ padding:'6px 9px', fontSize:11, border:'0.5px solid #e2e8f0', borderRadius:6 }}/>
            <label style={{ display:'flex', flexDirection:'column', gap:2 }}>
              <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em' }}>Inicio</span>
              <input type="date" value={form.startDate} max={todayISO} onChange={e => setForm(f => ({ ...f, startDate:e.target.value }))}
                style={{ padding:'4px 6px', fontSize:10, border:'0.5px solid #e2e8f0', borderRadius:6 }}/>
            </label>
            {enEdicion && (
              <label style={{ display:'flex', flexDirection:'column', gap:2 }} title="Vacío = sigue abierta">
                <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em' }}>Fin · vacío = abierta</span>
                <input type="date" value={form.endDate} min={form.startDate} max={todayISO} onChange={e => setForm(f => ({ ...f, endDate:e.target.value }))}
                  style={{ padding:'4px 6px', fontSize:10, border:'0.5px solid #e2e8f0', borderRadius:6 }}/>
              </label>
            )}
          </div>
          <label style={{ display:'block', marginBottom:6 }}>
            <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em', display:'block', marginBottom:3 }}>
              Responsable de destrabarlo</span>
            <input value={form.responsable} onChange={e => setForm(f => ({ ...f, responsable:e.target.value }))}
              placeholder="Nombre, área o equipo — p. ej. Gobierno del Dato BBVA"
              onKeyDown={e => { if (e.key==='Enter') submit(); if (e.key==='Escape') cerrarForm(); }}
              style={{ width:'100%', padding:'5px 9px', fontSize:11, border:'0.5px solid #e2e8f0', borderRadius:6, boxSizing:'border-box' }}/>
          </label>
          <div style={{ marginBottom:6 }}>
            <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em', display:'block', marginBottom:3 }}>Tareas impactadas</span>
            <div style={{ display:'flex', alignItems:'flex-start', gap:8, flexWrap:'wrap' }}>
              <button onClick={() => setPicker(true)} style={{ fontSize:10, padding:'5px 10px', background:'#fff', border:`0.5px solid ${st.bc}`, color: st.tc, borderRadius:6, cursor:'pointer', fontWeight:600, flexShrink:0 }}>
                {form.impacts.length ? `Editar selección (${form.impacts.length})` : '+ Seleccionar tareas…'}
              </button>
              <div style={{ flex:1, minWidth:0 }}>
                {form.impacts.length
                  ? <ImpactChips impacts={form.impacts} plans={outlines} onRemove={i => setForm(f => ({ ...f, impacts: f.impacts.filter(x => !(x.planKey===i.planKey && x.entregableId===i.entregableId && x.actIdx===i.actIdx && x.etapaId===i.etapaId)) }))} max={10}/>
                  : <span style={{ fontSize:9, color:'#94a3b8' }}>Sin tareas — afecta al plan en general. Puedes marcar una o varias, incluso de otro cronograma.</span>}
              </div>
            </div>
          </div>
          {/* Correo asociado — opcional: muchos bloqueantes nacen en una reunión
              y no tienen ninguno. Cuando sí lo tienen, es lo primero que se
              busca después. */}
          {hilos.length > 0 && (
            <div style={{ marginBottom:6 }}>
              <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em', display:'block', marginBottom:3 }}>
                Correo asociado · opcional</span>
              <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                {hilos.map(h => {
                  const puesto = form.hiloIds.includes(h.id);
                  return (
                    <button key={h.id} type="button" title={h.asunto}
                      onClick={() => setForm(f => ({ ...f, hiloIds: puesto
                        ? f.hiloIds.filter(x => x !== h.id) : [...f.hiloIds, h.id] }))}
                      style={{ display:'flex', alignItems:'center', gap:4, maxWidth:260,
                               fontSize:10, padding:'3px 8px', borderRadius:14, cursor:'pointer',
                               fontWeight: puesto ? 600 : 400,
                               border:`0.5px solid ${puesto ? '#2563eb' : '#e2e8f0'}`,
                               background: puesto ? '#eff6ff' : '#fff',
                               color: puesto ? '#1d4ed8' : '#64748b' }}>
                      <Mail size={9} style={{ flexShrink:0 }}/>
                      <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{h.asunto}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <textarea value={form.detail} onChange={e => setForm(f => ({ ...f, detail:e.target.value }))} rows={2} placeholder="Detalle / contexto (opcional)"
            style={{ width:'100%', padding:'5px 8px', fontSize:10, border:'0.5px solid #e2e8f0', borderRadius:6, resize:'vertical', boxSizing:'border-box', lineHeight:1.5, marginBottom:6 }}/>
          {enEdicion && form.endDate && (
            <textarea value={form.notaCierre} onChange={e => setForm(f => ({ ...f, notaCierre:e.target.value }))} rows={2} placeholder="¿Cómo se resolvió?"
              style={{ width:'100%', padding:'5px 8px', fontSize:10, border:'0.5px solid #bbf7d0', background:'#f0fdf4', borderRadius:6, resize:'vertical', boxSizing:'border-box', lineHeight:1.5, marginBottom:6 }}/>
          )}
          <div style={{ display:'flex', gap:4, alignItems:'center' }}>
            <button onClick={submit} disabled={!form.title.trim()} style={{ padding:'4px 12px', fontSize:10, background: form.title.trim() ? st.solid : '#e2e8f0', color:'#fff', border:'none', borderRadius:5, cursor: form.title.trim() ? 'pointer' : 'default', fontWeight:600 }}>
              {enEdicion ? 'Guardar cambios' : 'Registrar'}</button>
            <button onClick={cerrarForm} style={{ padding:'4px 8px', fontSize:10, background:'#f1f5f9', border:'none', borderRadius:5, cursor:'pointer', color:'#374151' }}>Cancelar</button>
            {enEdicion && <span style={{ fontSize:9, color:'#94a3b8' }}>
              Abierta por {enEdicion.createdBy.split(' ')[0]} el {fmtShort(enEdicion.createdAt.slice(0,10))}
            </span>}
          </div>
        </div>
      ); })()}

      {open.length === 0 && legacy.length === 0 && !adding && <p style={{ margin:0, fontSize:11, color:'#94a3b8' }}>Sin alertas ni bloqueantes activos</p>}
      {open.map(row)}
      {legacy.map((l, i) => (
        <div key={`lg-${i}`} style={{ display:'flex', alignItems:'flex-start', gap:6, padding:'4px 8px', margin:'3px 0', borderRadius:6, background:'rgba(255,255,255,0.6)', border:'0.5px dashed #e2e8f0' }}>
          <span style={{ fontSize:11 }}>{ISSUE_STYLE[l.type].icon}</span>
          <span style={{ fontSize:11, color:'#374151', flex:1 }}>{l.text}</span>
          <span style={{ fontSize:8, color:'#94a3b8', whiteSpace:'nowrap' }}>sin fechas · registro antiguo</span>
        </div>
      ))}
      {closed.length > 0 && (
        <div style={{ marginTop:6 }}>
          <button onClick={() => setShowClosed(v => !v)} style={{ border:'none', background:'none', cursor:'pointer', fontSize:10, color:'#64748b', padding:0, display:'flex', alignItems:'center', gap:3 }}>
            {showClosed ? <ChevronDown size={11}/> : <ChevronRight size={11}/>} {closed.length} resuelta{closed.length!==1?'s':''}
          </button>
          {showClosed && closed.map(row)}
        </div>
      )}
      {picker && formAbierto && (
        <ImpactPicker plans={outlines} value={form.impacts} accent={ISSUE_STYLE[tipoForm].solid}
          title={`Tareas impactadas por ${tipoForm === 'bloqueante' ? 'el bloqueante' : 'la alerta'}`}
          onConfirm={imps => { setForm(f => ({ ...f, impacts: imps })); setPicker(false); }}
          onClose={() => setPicker(false)}/>
      )}
    </div>
  );
}

// ─── PasosPanel ───────────────────────────────────────────────────────────────

/**
 * Siguientes pasos. Antes eran texto suelto y la única salida era la papelera:
 * un paso cumplido desaparecía sin dejar rastro de que se había cumplido, que
 * es justo lo que hay que contar en el seguimiento. Ahora se resuelven con
 * fecha y nota, como las alertas, y se pueden editar.
 */
function PasosPanel({ pasos, userName, projectId, onChange, readOnly = false }: {
  pasos: PasoPlan[];
  userName: string;
  projectId: string;
  onChange: (next: PasoPlan[]) => void;
  readOnly?: boolean;
}) {
  const usuarios = useMemo(() => usuariosDeProyecto(projectId), [projectId]);
  const SIN_RESP: MailResponsable = { lado: 'TIMIA', nombre: '' };
  const todayISO = new Date().toISOString().slice(0, 10);
  const [adding, setAdding] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  // Lo que se está escribiendo: un paso que alguien hará, o una nota de contexto.
  const [tipo, setTipo] = useState<TipoPaso>('paso');
  const [resolviendo, setResolviendo] = useState<string | null>(null);
  const [fecha, setFecha] = useState(todayISO);
  const [nota, setNota] = useState('');
  const [resp, setResp] = useState<MailResponsable>(SIN_RESP);
  const [verHechos, setVerHechos] = useState(false);

  const abiertos = pasos.filter(p => !p.hechoEn);
  const nPasos = abiertos.filter(p => (p.tipo ?? 'paso') === 'paso').length;
  const nNotas = abiertos.length - nPasos;
  const hechos   = pasos.filter(p => !!p.hechoEn).sort((a,b) => (b.hechoEn ?? '').localeCompare(a.hechoEn ?? ''));

  function cerrarTodo() { setAdding(false); setEditando(null); setResolviendo(null); setTexto(''); setNota(''); setResp(SIN_RESP); }
  function agregar() {
    const t = texto.trim(); if (!t) return;
    onChange([...pasos, { id:`pa-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
      planKey: pasos[0]?.planKey ?? '', texto:t, tipo,
      ...(resp.nombre.trim() ? { responsable: { ...resp, nombre: resp.nombre.trim() } } : {}),
      creadoPor:userName, creadoEn:new Date().toISOString() }]);
    cerrarTodo();
  }
  function guardarEdicion(id: string) {
    const t = texto.trim(); if (!t) return;
    onChange(pasos.map(p => p.id === id ? { ...p, texto: t, tipo, responsable: resp.nombre.trim() ? { ...resp, nombre: resp.nombre.trim() } : undefined } : p));
    cerrarTodo();
  }
  function resolver(id: string) {
    onChange(pasos.map(p => p.id === id
      ? { ...p, hechoEn: fecha || todayISO, hechoPor: userName, notaCierre: nota.trim() || undefined } : p));
    cerrarTodo();
  }
  function reabrir(id: string) {
    onChange(pasos.map(p => p.id === id ? { ...p, hechoEn: undefined, hechoPor: undefined, notaCierre: undefined } : p));
  }
  function borrar(id: string) { if (window.confirm('¿Eliminar este registro?')) onChange(pasos.filter(p => p.id !== id)); }
  const esNota = (p: PasoPlan) => (p.tipo ?? 'paso') === 'nota';

  const hay = pasos.length > 0;
  const fila = (p: PasoPlan) => {
    const abierto = !p.hechoEn;
    const esta = editando === p.id;
    const nota_ = esNota(p);
    // El distintivo es mínimo a propósito: el borde izquierdo y la viñeta. Una
    // etiqueta por fila en una lista de diez convertiría el recuadro en ruido.
    const acento = nota_ ? '#64748b' : '#15803d';
    return (
      <div key={p.id} style={{ margin:'3px 0', padding:'5px 7px', borderRadius:7, background: abierto ? 'rgba(255,255,255,0.75)' : '#f8fafc',
                               border:`0.5px solid ${esta ? acento : abierto ? (nota_ ? '#e2e8f0' : '#dcfce7') : '#e2e8f0'}`,
                               borderLeftWidth:2.5, borderLeftColor: nota_ ? '#cbd5e1' : '#86efac',
                               opacity: abierto ? 1 : .8 }}>
        {esta ? (
          <div>
            <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={2} autoFocus
              onKeyDown={e => { if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); guardarEdicion(p.id); } if (e.key==='Escape') cerrarTodo(); }}
              style={{ width:'100%', padding:'5px 8px', fontSize:11, border:'0.5px solid #bbf7d0', borderRadius:6, resize:'vertical', boxSizing:'border-box', lineHeight:1.5 }}/>
            <div style={{ marginTop:5 }}><ResponsableInput value={resp} onChange={setResp} users={usuarios}/></div>
            <div style={{ display:'flex', gap:4, marginTop:4, alignItems:'center' }}>
              <button onClick={() => guardarEdicion(p.id)} style={{ padding:'3px 10px', fontSize:10, background:'#15803d', color:'#fff', border:'none', borderRadius:5, cursor:'pointer', fontWeight:600 }}>Guardar</button>
              <button onClick={cerrarTodo} style={{ padding:'3px 8px', fontSize:10, background:'#f1f5f9', border:'none', borderRadius:5, cursor:'pointer', color:'#374151' }}>Cancelar</button>
              <button onClick={() => setTipo(tipo === 'nota' ? 'paso' : 'nota')}
                title="Una nota que acaba generando trabajo pasa a ser un paso, y al revés"
                style={{ marginLeft:'auto', fontSize:9, padding:'3px 8px', background:'#fff', color:'#64748b', border:'0.5px solid #e2e8f0', borderRadius:5, cursor:'pointer', fontWeight:600 }}>
                {tipo === 'nota' ? '✎ Nota' : '• Paso'} · cambiar
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display:'flex', alignItems:'flex-start', gap:6 }}>
            <span title={nota_ ? 'Nota' : 'Siguiente paso'}
              style={{ fontSize:11, flexShrink:0, marginTop:1, color: abierto ? acento : '#94a3b8' }}>
              {nota_ ? '✎' : abierto ? '•' : '✓'}</span>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:11, color: nota_ ? '#475569' : '#374151', lineHeight:1.5,
                            fontStyle: nota_ ? 'italic' : 'normal',
                            textDecoration: abierto || nota_ ? 'none' : 'line-through' }}>{p.texto}</div>
              <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:2 }}>
                {!abierto && <span style={{ fontSize:9, fontWeight:600, borderRadius:4, padding:'1px 5px',
                                            color: nota_ ? '#64748b' : '#15803d', background: nota_ ? '#f1f5f9' : '#f0fdf4' }}>
                  {nota_ ? 'archivada' : 'hecho'} {fmtShort(p.hechoEn!)}{p.hechoPor ? ` · ${p.hechoPor.split(' ')[0]}` : ''}</span>}
                {p.responsable?.nombre && <ResponsableChip r={p.responsable}/>}
                <span style={{ fontSize:9, color:'#94a3b8' }}>{p.creadoPor.split(' ')[0]}</span>
              </div>
              {p.notaCierre && <div style={{ fontSize:10, color:'#15803d', marginTop:3, lineHeight:1.45 }}>{p.notaCierre}</div>}
              {resolviendo === p.id && (
                <div style={{ marginTop:5, padding:'6px 8px', background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:6 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:5, marginBottom:4 }}>
                    <span style={{ fontSize:10, color:'#374151' }}>{nota_ ? 'Archivar el:' : 'Hecho el:'}</span>
                    <input type="date" value={fecha} max={todayISO} onChange={e => setFecha(e.target.value)}
                      style={{ fontSize:10, padding:'2px 5px', border:'0.5px solid #e2e8f0', borderRadius:5 }}/>
                  </div>
                  <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} autoFocus
                    placeholder={nota_ ? '¿Por qué deja de aplicar? (opcional)' : '¿Con qué resultado? (opcional)'}
                    style={{ width:'100%', padding:'5px 8px', fontSize:10, border:'0.5px solid #e2e8f0', borderRadius:6, resize:'vertical', boxSizing:'border-box', lineHeight:1.5, marginBottom:4 }}/>
                  <div style={{ display:'flex', gap:4 }}>
                    <button onClick={() => resolver(p.id)} style={{ fontSize:10, padding:'3px 9px', background:'#15803d', color:'#fff', border:'none', borderRadius:5, cursor:'pointer', fontWeight:600 }}>Confirmar</button>
                    <button onClick={cerrarTodo} style={{ fontSize:10, padding:'3px 7px', background:'#f1f5f9', border:'none', borderRadius:5, cursor:'pointer' }}>Cancelar</button>
                  </div>
                </div>
              )}
            </div>
            {!readOnly && (
              <div style={{ display:'flex', gap:3, flexShrink:0 }}>
                <button onClick={() => { cerrarTodo(); setEditando(p.id); setTexto(p.texto); setTipo(p.tipo ?? 'paso'); setResp(p.responsable ?? SIN_RESP); }} title="Editar"
                  style={{ fontSize:9, padding:'2px 6px', background:'#fff', color:'#64748b', border:'0.5px solid #e2e8f0', borderRadius:5, cursor:'pointer', fontWeight:600, display:'flex', alignItems:'center', gap:3 }}><Pencil size={9}/>Editar</button>
                {abierto
                  ? <button onClick={() => { cerrarTodo(); setResolviendo(p.id); setFecha(todayISO); }}
                      title={nota_ ? 'Archivar: deja de aplicar' : 'Marcar como hecho'}
                      style={{ fontSize:9, padding:'2px 7px', borderRadius:5, cursor:'pointer', fontWeight:600,
                               background: nota_ ? '#f8fafc' : '#f0fdf4', color: nota_ ? '#64748b' : '#15803d',
                               border:`0.5px solid ${nota_ ? '#e2e8f0' : '#bbf7d0'}` }}>
                      {nota_ ? 'Archivar' : 'Resolver'}</button>
                  : <button onClick={() => reabrir(p.id)} title="Volver a pendiente"
                      style={{ fontSize:9, padding:'2px 7px', background:'#fff', color:'#64748b', border:'0.5px solid #e2e8f0', borderRadius:5, cursor:'pointer' }}>Reabrir</button>}
                <button onClick={() => borrar(p.id)} title="Eliminar — para algo ya cumplido usa Resolver"
                  style={{ border:'none', background:'none', cursor:'pointer', color:'#cbd5e1', padding:2, display:'flex' }}><Trash2 size={10}/></button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ background: hay ? '#f0fdf4' : '#f8fafc', borderRadius:10, padding:'10px 14px', border:`0.5px solid ${hay ? '#bbf7d0' : '#e2e8f0'}` }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8, gap:8 }}>
        <p style={{ margin:0, fontSize:11, fontWeight:600, color: hay ? '#15803d' : '#94a3b8', display:'flex', alignItems:'center', gap:5 }}>
          <CheckCircle size={12}/> Siguientes pasos y notas
          {nPasos > 0 && <span title="pasos pendientes" style={{ marginLeft:4, background:'rgba(0,0,0,0.08)', borderRadius:10, padding:'0 6px', fontSize:10 }}>{nPasos}</span>}
          {nNotas > 0 && <span title="notas vigentes" style={{ background:'#e2e8f0', color:'#64748b', borderRadius:10, padding:'0 6px', fontSize:10 }}>✎ {nNotas}</span>}
        </p>
        {!readOnly && (
          <div style={{ display:'flex', gap:4 }}>
            <button onClick={() => { cerrarTodo(); setTipo('paso'); setAdding(true); }}
              style={{ border:'none', background: hay ? '#bbf7d0' : '#e2e8f0', cursor:'pointer', color: hay ? '#15803d' : '#64748b', borderRadius:6, padding:'2px 7px', display:'flex', alignItems:'center', gap:3, fontSize:10, fontWeight:600 }}>
              <Plus size={10}/> Paso
            </button>
            <button onClick={() => { cerrarTodo(); setTipo('nota'); setAdding(true); }}
              title="Contexto que conviene recordar, sin tarea detrás"
              style={{ border:'0.5px solid #e2e8f0', background:'#fff', cursor:'pointer', color:'#64748b', borderRadius:6, padding:'2px 7px', display:'flex', alignItems:'center', gap:3, fontSize:10, fontWeight:600 }}>
              <Plus size={10}/> Nota
            </button>
          </div>
        )}
      </div>
      {adding && (
        <div style={{ marginBottom:8 }}>
          {/* Se puede cambiar de idea a mitad de escribir sin perder el texto. */}
          <div style={{ display:'flex', gap:4, marginBottom:4 }}>
            {(['paso','nota'] as const).map(t => (
              <button key={t} onClick={() => setTipo(t)}
                style={{ fontSize:9, padding:'2px 8px', borderRadius:5, cursor:'pointer', fontWeight:600,
                         border:`0.5px solid ${tipo===t ? (t==='nota' ? '#94a3b8' : '#15803d') : '#e2e8f0'}`,
                         background: tipo===t ? (t==='nota' ? '#f1f5f9' : '#f0fdf4') : '#fff',
                         color: tipo===t ? (t==='nota' ? '#475569' : '#15803d') : '#94a3b8' }}>
                {t==='nota' ? '✎ Nota' : '• Paso'}
              </button>
            ))}
            <span style={{ fontSize:9, color:'#94a3b8', alignSelf:'center' }}>
              {tipo==='nota' ? 'contexto que conviene recordar' : 'algo que alguien tiene que hacer'}
            </span>
          </div>
          <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={2} autoFocus
            placeholder={tipo==='nota' ? 'Nueva nota…' : 'Nuevo paso…'}
            onKeyDown={e => { if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); agregar(); } if (e.key==='Escape') cerrarTodo(); }}
            style={{ width:'100%', padding:'5px 8px', fontSize:11, borderRadius:6, background:'#fff', resize:'vertical', boxSizing:'border-box', outline:'none', lineHeight:1.5,
                     border:`0.5px solid ${tipo==='nota' ? '#e2e8f0' : '#bbf7d0'}` }}/>
          <div style={{ marginTop:5 }}><ResponsableInput value={resp} onChange={setResp} users={usuarios}/></div>
          <div style={{ display:'flex', gap:4, marginTop:4 }}>
            <button onClick={agregar} style={{ padding:'3px 10px', fontSize:10, background:'#15803d', color:'#fff', border:'none', borderRadius:5, cursor:'pointer', fontWeight:600 }}>Guardar</button>
            <button onClick={cerrarTodo} style={{ padding:'3px 8px', fontSize:10, background:'#f1f5f9', border:'none', borderRadius:5, cursor:'pointer', color:'#374151' }}>Cancelar</button>
          </div>
        </div>
      )}
      {abiertos.length === 0 && !adding && <p style={{ margin:0, fontSize:11, color:'#94a3b8' }}>Sin pasos ni notas</p>}
      {abiertos.map(fila)}
      {hechos.length > 0 && (
        <div style={{ marginTop:6 }}>
          <button onClick={() => setVerHechos(v => !v)} style={{ border:'none', background:'none', cursor:'pointer', fontSize:10, color:'#64748b', padding:0, display:'flex', alignItems:'center', gap:3 }}>
            {verHechos ? <ChevronDown size={11}/> : <ChevronRight size={11}/>} {hechos.length} cerrado{hechos.length!==1?'s':''}
          </button>
          {verHechos && hechos.map(fila)}
        </div>
      )}
    </div>
  );
}

// ─── PlanDetail ───────────────────────────────────────────────────────────────

type PlanNotes = { pasos: string[]; alertas: string[]; bloqueantes: string[] };
function loadNotes(planKey: string): PlanNotes {
  // Tolerante a datos viejos/incompletos en localStorage (p.ej. sin 'alertas')
  try {
    const raw = JSON.parse(localStorage.getItem(`timia_notes_${planKey}`) ?? '{}') ?? {};
    const arr = (v: unknown) => Array.isArray(v) ? v.filter(x => typeof x === 'string') as string[] : [];
    return { pasos: arr(raw.pasos), alertas: arr(raw.alertas), bloqueantes: arr(raw.bloqueantes) };
  } catch { return { pasos: [], alertas: [], bloqueantes: [] }; }
}
function saveNotes(projectId: string, data: { pasos:string[]; alertas:string[]; bloqueantes:string[] }) {
  persistSet(`timia_notes_${projectId}`, data);
}

function PlanDetail({ plan, getActivityPct: getActivityPctHoy, setActivityPct, esPctManual, onActivityClick, onGoEstimaciones, getDoneDate, getDoneDateISO, onDoneDateChange, hilos: hilosPlan = [], onHiloClick, onHiloNuevo, onVerLinks, holidays, issues: issuesHoy, onIssuesChange, userName, changes, outlines, canIssues = true, pctHistorial = [], pctsActuales = {} }: {
  plan: WorkPlan;
  canIssues?: boolean;
  issues: PlanIssue[];
  changes: BitacoraEntry[];
  outlines: PlanOutline[];
  onIssuesChange: (next: PlanIssue[]) => void;
  userName: string;
  getActivityPct: (eid: string, ai: number, a: PlanActivity) => number;
  setActivityPct: (eid: string, ai: number, pct: number) => void;
  esPctManual?: (eid: string, ai: number) => boolean;
  onActivityClick: (eid: string, ai: number, a: PlanActivity) => void;
  onGoEstimaciones?: () => void;
  holidays: Set<string>;
  getDoneDate?: (eid: string, ai: number) => string | undefined;
  getDoneDateISO?: (eid: string, ai: number) => string | undefined;
  onDoneDateChange?: (eid: string, ai: number, ymd: string | undefined) => void;
  hilos?: MailHilo[];
  onHiloClick?: (h: MailHilo) => void;
  onHiloNuevo?: () => void;
  onVerLinks?: () => void;
  /** Movimientos de % registrados: con ellos se reconstruye una fecha pasada. */
  pctHistorial?: CambioPct[];
  pctsActuales?: Record<string, number>;
}) {
  const color = PROJECTS.find(p => p.id === plan.projectId)?.color ?? '#64748b';
  // El nombre se relee del store en cada render, así que al renombrar la
  // cabecera cambia sola sin recargar.
  const { user: usuarioActual } = useAuth();
  const [renombrando, setRenombrando] = useState(false);
  const [renombrado, setRenombrado] = useState<string | null>(null);
  const proyectoAdmin = adminStore.getProjects().find(p => p.id === plan.projectId);
  const nombreProyecto = renombrado ?? proyectoAdmin?.name?.trim() ?? plan.projectId;
  const puedeRenombrar = puedeRenombrarProyecto(usuarioActual, plan.projectId);
  // Los responsables se leen de correo_config, no del plan: un plan generado
  // desde Estimaciones nace con "Por definir" fijo y la cabecera lo repetía aunque
  // ya estuvieran escritos desde Generar correo. Se releen al guardar.
  const [editandoResp, setEditandoResp] = useState(false);
  const [respGuardados, setRespGuardados] = useState<{ respTimia: string; respBBVA: string } | null>(null);
  const responsables = respGuardados
    ?? responsablesDe(plan.projectId, { respTimia: plan.respTimia, respBBVA: plan.respBBVA });
  const linksProyecto = useMemo(
    () => leerLinks().filter(l => l.projectId === plan.projectId), [plan.projectId]);
  // ── Extra notes (persisted) ─────────────────────────────────────────────────
  const [extraNotes] = useState(() => loadNotes(plan.planKey));

  // ── Siguientes pasos ───────────────────────────────────────────────────────
  // Los pasos vivían como texto suelto en dos sitios: el plan generado desde
  // Estimaciones y las notas del navegador. Al abrir el cronograma por primera
  // vez se convierten en registros, una sola vez, sin perder ninguno.
  const [pasos, setPasos] = useState<PasoPlan[]>(() => adminStore.getPlanPasos());
  useEffect(() => {
    const nuevos = migrarPasos(plan.planKey, [...plan.pasos, ...extraNotes.pasos], userName,
                               pasos, adminStore.getPasosMigrados());
    if (!nuevos) return;
    const todos = [...pasos, ...nuevos];
    setPasos(todos); adminStore.savePlanPasos(todos);
    adminStore.savePasosMigrados([...adminStore.getPasosMigrados(), plan.planKey]);
  }, [plan.planKey]);
  function guardarPasos(next: PasoPlan[]) {
    // El estado vive en una sola colección para todos los cronogramas: se
    // reemplazan los de éste y se dejan intactos los demás.
    const otros = pasos.filter(p => p.planKey !== plan.planKey);
    const mios  = next.map(p => ({ ...p, planKey: plan.planKey }));
    const todos = [...otros, ...mios];
    setPasos(todos); adminStore.savePlanPasos(todos);
  }
  // todayWeekIdx disponible en todo PlanDetail para cálculos de esperado
  /**
   * Fecha de corte simulada. El seguimiento se arma dos o tres días antes de
   * la reunión, así que hace falta ver contra qué esperado te van a comparar
   * ese día. Es temporal a propósito: no se guarda en ningún lado, se pierde
   * al salir, y mientras está puesta la pantalla lo avisa — si no, alguien
   * reporta cifras de otro día sin enterarse.
   */
  const [fechaCorte, setFechaCorte] = useState<string>('');
  const [correoAbierto, setCorreoAbierto] = useState(false);
  const corte = fechaCorte ? new Date(fechaCorte + 'T12:00:00') : undefined;
  const simulando = !!corte && !isNaN(corte.getTime());

  // ── Mirar hacia atrás ──────────────────────────────────────────────────────
  // El mismo selector va en las dos direcciones. Hacia adelante proyecta el
  // esperado; hacia atrás devuelve los % que había ese día, deshaciendo desde
  // hoy los movimientos posteriores. Son dos cosas distintas y la pantalla lo
  // dice: proyectar es una hipótesis, mirar atrás es un dato.
  const hoyISO = new Date().toISOString().slice(0, 10);
  const mirandoAtras = simulando && fechaCorte < hoyISO;
  const historialAlcanza = !mirandoAtras || alcanzaElHistorial(pctHistorial, finDelDia(fechaCorte), plan.planKey);
  const pctsAtras = mirandoAtras && historialAlcanza
    ? pctsEnFecha(pctsActuales, pctHistorial, finDelDia(fechaCorte))
    : null;
  /**
   * El % de una actividad al corte. Sin valor propio ese día, se cae al % de la
   * línea base del plan: usar el de hoy sería colar un dato de ahora en una
   * foto del pasado.
   */
  const getActivityPct = (eid: string, ai: number, a: PlanActivity): number =>
    pctsAtras ? (pctsAtras[`${plan.planKey}-${eid}-${ai}`] ?? a.pct) : getActivityPctHoy(eid, ai, a);

  /**
   * Las alertas como se veían ese día. Éstas no necesitan historial: ya guardan
   * su fecha de inicio y de fin, así que basta leerlas. Una que se cerró
   * después del corte vuelve a aparecer abierta, y una que nació después no
   * aparece: el día del corte nadie sabía de ella.
   */
  const issues = mirandoAtras
    ? issuesHoy
        .filter(i => i.startDate <= fechaCorte)
        .map(i => (i.endDate && i.endDate > fechaCorte)
          ? { ...i, endDate: undefined, closedBy: undefined, closedAt: undefined, notaCierre: undefined }
          : i)
    : issuesHoy;
  // Mirando atrás no se edita nada: lo que pasó, pasó.
  const puedeEditar = canIssues && !mirandoAtras;

  const desdeHistorial = desdeCuando(pctHistorial, plan.planKey);
  const ultimo = ultimoMovimiento(pctHistorial, plan.planKey);
  const movimientosDelCorte = mirandoAtras ? cambiosDelDia(pctHistorial, fechaCorte, plan.planKey) : [];

  const todayWeekIdx = computeCurrentWeekIdx(plan.startDate, holidays, corte);
  // Semana 1-indexada y día hábil dentro de ella: todayWeekIdx viene en base 0,
  // y el esperado se lee sobre la columna de la semana, que empieza en 1.
  const semanaHoy = todayWeekIdx + 1;
  const diaHoy = diaHabilDeSemana(plan.startDate, holidays, corte);

  // ── Ponderación ──────────────────────────────────────────────────────────
  // 'actividad'       → cada actividad pesa igual (comportamiento histórico).
  // 'actividad-semana'→ cada semana marcada pesa igual, con factor estático por fase,
  //                     replicando el cálculo de las hojas "Plan de trabajo" del PM.
  // Una sola fuente para los números del encabezado: la pantalla, las tarjetas
  // de fase y el PPTX los sacaban por su cuenta y no coincidían entre sí.
  const kpis = kpisDelPlan(plan, getActivityPct, holidays, issues, changes, corte);
  const { fases: fasesAvance, fasesExt: fasesAvanceExt, planWeeks } = kpis;
  const overallReal = kpis.real;
  const overallExpBase = kpis.esperadoBase;
  const planHasExt = kpis.hayExtension;

  // La diferencia que se reporta es contra la línea base: es lo que se
  // prometió. El replanificado explica por qué se va tarde —cambios de alcance
  // y bloqueantes corrieron fechas—, pero no sustituye al compromiso, y
  // enseñarlo como «la» diferencia hace que el proyecto se vea mejor de lo que
  // está frente a lo acordado.
  const overallDif = kpis.dif;

  // Las fechas de cada columna de semana, calculadas como las de la rejilla:
  // días hábiles y saltándose los festivos. A siete días por semana la cuarta
  // caía el 3 de noviembre y en pantalla es el 4, así que la presentación salía
  // con el corte una semana antes de donde está.
  const dd = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const semanasFechas = Array.from({ length: Math.max(planWeeks, semanaHoy) }, (_, i) => {
    const ini = weekToActualDate(plan.startDate, i + 1, holidays);
    if (!ini) return { ini: '', fin: '' };
    return { ini: dd(ini), fin: dd(addBusinessDays(ini, 4, holidays)) };
  });

  // Una entrada por entregable con lo que hace falta en los dos sitios donde se
  // enseña: las tarjetas de arriba y las láminas de Gantt del correo. Antes el
  // cálculo vivía dentro del map de las tarjetas y el correo no lo tenía, que
  // es como acabaron saliendo números distintos para la misma fase.
  const porEntregable = plan.entregables.map(e => {
    const faseE = fasesAvance.find(f => f.id === e.id);
    const faseExtE = fasesAvanceExt.find(f => f.id === e.id);
    const real = !e.activities.length || !faseE ? e.pctReal
      : parseFloat(realFase(faseE, 'actividad-semana').toFixed(1));
    // Contra la línea base, igual que la insignia de la fase y que el KPI del
    // plan: es el compromiso, y es lo que se reporta. Aquí se calculaba contra
    // la fase replanificada, así que la tarjeta y la presentación daban un
    // esperado más bajo que la pantalla del entregable —83,3 contra 59— y con
    // él una diferencia que no era la que se estaba reportando.
    const esp = !e.activities.length || !faseE ? e.pctExp
      : esperadoFase(faseE, Math.max(planWeeks, semanaHoy), semanaHoy, diaHoy);
    return {
      id: e.id,
      real, esp,
      dif: parseFloat((real - esp).toFixed(1)),
      actividades: e.activities.map((a, i) => {
        // Las mismas que marca el Gantt de pantalla: el bloqueante se queda
        // aunque se haya resuelto —el bloqueo ya ocurrió— y la alerta solo
        // mientras siga abierta.
        const suyas = issues.filter(x => x.planKey === plan.planKey
          && issueImpacts(x).some(m => m.entregableId === e.id && m.actIdx === i));
        return {
          nombre: a.name,
          pct: getActivityPct(e.id, i, a),
          ini: a.startWeek,
          // La barra va sobre la línea base, no sobre lo replanificado: en el
          // reporte se enseña lo que se comprometió. Con el fin efectivo las
          // barras se estiraban con cada bloqueante y la lámina contaba una
          // planificación que nadie prometió.
          fin: a.endWeek,
          // Los ids, no un sí/no: la presentación numera las alertas y pone
          // encima del icono cuál es cuál, igual que el formato de Juan.
          idsBloq: suyas.filter(x => x.type === 'bloqueante').map(x => x.id),
          idsAlerta: suyas.filter(x => x.type === 'alerta' && !x.endDate).map(x => x.id),
        };
      }),
    };
  });



  // ── Resumen de cambios funcionales sobre este cronograma ─────────────────
  const planChanges = changes.filter(c => (c.impacts ?? []).some(m => m.planKey === plan.planKey));
  const planBlockers = issues.filter(i => i.type === 'bloqueante' && issueImpacts(i).some(m => m.planKey === plan.planKey));
  const changeSummary = (() => {
    if (!planChanges.length && !planBlockers.length) return null;
    const hours = planChanges.reduce((s, c) => s + (c.horasEstimadas ?? 0), 0);
    const absorbed = planChanges.filter(c => c.modo === 'absorbe').length;
    let daysTotal = 0, blockTotal = 0, baseEnd = 0, effEnd = 0, tasks = 0;
    plan.entregables.forEach(e => e.activities.forEach((a, i) => {
      const ex = extensionFor(changes, plan.planKey, e.id, i, a.endWeek, issues, holidays);
      baseEnd = Math.max(baseEnd, a.endWeek); effEnd = Math.max(effEnd, ex.effEndWeek);
      if (ex.days > 0) { daysTotal += ex.changeDays; blockTotal += ex.blockDays; tasks++; }
    }));
    const weeksShift = effEnd - baseEnd;
    const endDate = holidays ? effectiveEndDate(plan.startDate, baseEnd, 0, holidays) : null;
    const newEndDate = weeksShift > 0 && holidays ? effectiveEndDate(plan.startDate, effEnd, 0, holidays) : null;
    // Días hábiles que se corrió el fin del cronograma. Es lo que se dice en voz
    // alta —«esto nos movió la entrega N días»— y no se puede falsear sumando:
    // dos tareas bloqueadas la misma semana no cuestan el doble de calendario.
    const diasCorridos = endDate && newEndDate
      ? businessDaysBetween(endDate.toISOString().slice(0,10), newEndDate.toISOString().slice(0,10), holidays)
      : 0;
    // Los días que el cronograma estuvo bloqueado de verdad: la unión de las
    // ventanas de los bloqueantes, no la suma por tarea. Dos tareas paradas los
    // mismos diez días son diez días, no veinte.
    const hoyISO = new Date().toISOString().slice(0, 10);
    const diasBloqueo = holidays ? diasBloqueados(planBlockers, holidays, hoyISO) : 0;
    const ventanas = ventanasDeBloqueo(planBlockers, hoyISO);
    return { n: planChanges.length, hours, absorbed, daysTotal, blockTotal, nBlock: planBlockers.length, nBlockOpen: planBlockers.filter(b => !b.endDate).length, tasks, weeksShift, endDate, newEndDate, diasCorridos, diasBloqueo, ventanas };
  })();

  return (
    <div>
      {renombrando && proyectoAdmin && (
        <RenombrarProyecto proyecto={proyectoAdmin} onCerrar={() => setRenombrando(false)}
          onGuardado={setRenombrado}/>
      )}
      {editandoResp && (
        <ResponsablesProyecto projectId={plan.projectId}
          respaldo={{ respTimia: plan.respTimia, respBBVA: plan.respBBVA }}
          onCerrar={() => setEditandoResp(false)} onGuardado={setRespGuardados}/>
      )}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14, padding:'14px 18px', background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:10, flexWrap:'wrap', gap:12 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ width:42, height:42, borderRadius:10, background:color+'20', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <span style={{ fontSize:15, fontWeight:700, color }}>{plan.projectId.slice(0,2)}</span>
          </div>
          <div>
            <h3 style={{ margin:0, fontSize:15, fontWeight:600, color:'#111', display:'flex', alignItems:'center', gap:7, flexWrap:'wrap' }}>
              {/* El nombre manda y el identificador queda al lado: es el que
                  enlaza todo, así que tiene que seguir a la vista. */}
              <span>{nombreProyecto}</span>
              {nombreProyecto !== plan.projectId && (
                <span style={{ fontSize:10.5, fontWeight:600, color:'#94a3b8' }}>{plan.projectId}</span>
              )}
              {puedeRenombrar && <BotonRenombrar onClick={() => setRenombrando(true)} size={13}/>}
              {plan.cronoId && <span style={{ fontSize:11, fontWeight:600, color, background:`${color}15`, border:`0.5px solid ${color}40`, borderRadius:12, padding:'2px 9px' }}>Cronograma · {plan.cronoName ?? plan.cronoId}</span>}
            </h3>
            <p style={{ margin:0, fontSize:10, color:'#94a3b8', display:'flex', alignItems:'center', gap:4, flexWrap:'wrap' }}>
              <span>
                Resp. Timia: <strong style={{ color:'#64748b' }}>{responsables.respTimia}</strong>
                {plan.respBBVA !== 'N/A · Credicorp Capital' && <> · BBVA: <strong style={{ color:'#64748b' }}>{responsables.respBBVA}</strong></>}
              </span>
              <BotonRenombrar onClick={() => setEditandoResp(true)} titulo="Cambiar responsables" size={11}/>
            </p>
          </div>
        </div>
        <div style={{ display:'flex', gap:8, flexShrink:0, alignItems:'center' }}>
          {/* La fecha y los dos botones van en su propio grupo alineado abajo:
              sueltos en la fila se alineaban cada uno contra las pastillas de
              KPI, que son más altas, y el de correo quedaba descolgado. */}
          <div style={{ display:'flex', gap:8, alignItems:'flex-end' }}>
          {/* Simular el esperado a otra fecha. El seguimiento se arma dos o tres
              días antes, y hay que saber contra qué número te van a comparar. */}
          <label title="Hacia adelante proyecta el esperado; hacia atrás muestra cómo estaba el plan ese día"
            style={{ display:'flex', flexDirection:'column', gap:2 }}>
            <span style={{ fontSize:8, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.04em' }}>
              Ver el plan al día</span>
            <input type="date" value={fechaCorte}
              onChange={e => setFechaCorte(e.target.value)}
              style={{ padding:'4px 7px', fontSize:11, borderRadius:7, outline:'none',
                       border: simulando ? '1px solid #a78bfa' : '0.5px solid #e2e8f0',
                       background: simulando ? '#faf5ff' : '#fff',
                       color: simulando ? '#6d28d9' : '#64748b', fontWeight: simulando ? 600 : 400 }}/>
          </label>
          {simulando && (
            <button onClick={() => setFechaCorte('')} title="Volver al día de hoy"
              style={{ padding:'5px 10px', fontSize:10.5, fontWeight:600,
                       border:'0.5px solid #ddd6fe', background:'#f5f3ff', color:'#6d28d9',
                       borderRadius:7, cursor:'pointer' }}>Volver a hoy</button>
          )}
          <button onClick={() => setCorreoAbierto(true)} data-print-hide
            title="Arma la imagen de resumen y el texto de alertas y bloqueantes para el correo semanal, con este mismo corte"
            style={{ display:'flex', alignItems:'center', gap:5, padding:'5px 10px', fontSize:10.5,
                     fontWeight:600, border:'0.5px solid #e2e8f0', background:'#fff', color:'#475569',
                     borderRadius:7, cursor:'pointer' }}>
            <Mail size={11}/> Generar correo
          </button>
          </div>
          {[
            { label: mirandoAtras ? `REAL AL ${fmtShort(fechaCorte).toUpperCase()}` : 'AVANCE REAL',
              val:`${overallReal}%`, bg: mirandoAtras ? '#0f766e' : '#374151', c:'#fff', sc: mirandoAtras ? '#99f6e4' : '#9ca3af' },
            { label: mirandoAtras ? 'ESPERADO ESE DÍA' : simulando ? 'ESPERADO · SIMULADO' : planHasExt ? 'ESPERADO · LÍNEA BASE' : 'AVANCE ESPERADO',
              val:`${overallExpBase}%`, bg: mirandoAtras ? '#115e59' : simulando ? '#6d28d9' : '#4b5563', c:'#fff',
              sc: mirandoAtras ? '#99f6e4' : simulando ? '#ddd6fe' : '#9ca3af' },
            { label: mirandoAtras ? 'DIFERENCIA ESE DÍA' : simulando ? 'DIF. CONTRA ESE DÍA' : 'DIFERENCIA',
              val:fmt1(overallDif), bg:difBg(overallDif), c:difColor(overallDif), sc:difColor(overallDif) },
            // El impacto va en días, no en un segundo porcentaje: «esto nos
            // movió la entrega N días» se entiende sin explicar nada, y era
            // justo lo que el esperado replanificado no conseguía decir.
            ...(planHasExt && changeSummary ? [{
              // «Impacto en la entrega» y no «en el cronograma»: lo que el comité
              // pregunta es si la fecha prometida se mueve, no si la rejilla cambió.
              label:'IMPACTO EN LA ENTREGA',
              val: changeSummary.diasCorridos > 0 ? `+${changeSummary.diasCorridos} d` : '0 d',
              sub: etiquetaBloqueo(changeSummary.diasBloqueo),
              bg:'#5b21b6', c:'#fff', sc:'#c4b5fd',
              t: [
                changeSummary.diasCorridos > 0
                  ? `El fin del cronograma se corre ${changeSummary.diasCorridos} día(s) hábil(es)${changeSummary.newEndDate ? `: ${fmtCalDate(changeSummary.newEndDate)}` : ''}.`
                  : 'La entrega no se mueve: las tareas corridas no son las que marcan el cierre del cronograma.',
                changeSummary.daysTotal > 0 ? `${changeSummary.daysTotal} d por cambios de alcance.` : '',
                changeSummary.diasBloqueo > 0
                  ? `${changeSummary.diasBloqueo} día(s) hábil(es) con algún bloqueante abierto`
                    + `${changeSummary.ventanas.length > 1 ? ` en ${changeSummary.ventanas.length} periodos` : ''}`
                    + ', contados una sola vez aunque coincidieran varios.'
                  : '',
                changeSummary.tasks > 0 ? `${changeSummary.tasks} tarea(s) con fecha corrida.` : '',
              ].filter(Boolean).join(' '),
            }] : []),
          ].map(b => (
            <div key={b.label} title={(b as { t?: string }).t} style={{ textAlign:'center', padding:'6px 16px', background:b.bg, borderRadius:8 }}>
              <div style={{ fontSize:8, color:b.sc, marginBottom:2, textTransform:'uppercase', letterSpacing:'.04em' }}>{b.label}</div>
              <div style={{ fontSize:20, fontWeight:700, color:b.c }}>{b.val}</div>
              {(b as { sub?: string }).sub && (
                <div style={{ fontSize:9, color:b.sc, marginTop:1 }}>{(b as { sub?: string }).sub}</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Sello de corte: la presentación siempre lleva uno y la herramienta no lo daba. */}
      {!simulando && (
        <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 12px', marginBottom:10,
                      background:'#f8fafc', border:'0.5px solid #e2e8f0', borderRadius:9, flexWrap:'wrap' }}>
          <Clock size={11} color="#94a3b8"/>
          <span style={{ fontSize:10.5, color:'#64748b' }}>
            {ultimo
              ? <>Información a corte de <b style={{ color:'#374151' }}>{new Date(ultimo.en).toLocaleString('es-CO', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })}</b>
                  {' · '}último cambio de {ultimo.por.split(' ')[0]}</>
              : <>Sin movimientos registrados todavía. A partir de ahora cada cambio de % queda con fecha y autor.</>}
          </span>
          {desdeHistorial && (
            <span style={{ fontSize:9.5, color:'#94a3b8', marginLeft:'auto' }}>
              historial desde el {fmtShort(desdeHistorial.toISOString().slice(0,10))}
            </span>
          )}
        </div>
      )}

      {simulando && (() => {
        const atras = mirandoAtras;
        const bg = atras ? (historialAlcanza ? '#f0fdfa' : '#fffbeb') : '#f5f3ff';
        const bc = atras ? (historialAlcanza ? '#99f6e4' : '#fde68a') : '#ddd6fe';
        const tc = atras ? (historialAlcanza ? '#0f766e' : '#a16207') : '#6d28d9';
        const fechaLarga = corte!.toLocaleDateString('es-CO', { weekday:'long', day:'numeric', month:'long' });
        return (
        <div style={{ display:'flex', alignItems:'center', gap:9, padding:'9px 14px', marginBottom:12,
                      background:bg, border:`0.5px solid ${bc}`, borderRadius:10, flexWrap:'wrap' }}>
          <span style={{ fontSize:10, fontWeight:700, color:tc, textTransform:'uppercase',
                         letterSpacing:'.05em', flexShrink:0 }}>
            {atras ? (historialAlcanza ? 'Corte histórico' : 'Sin datos') : 'Proyección'}</span>
          <span style={{ fontSize:11.5, color:tc, lineHeight:1.5, flex:1, minWidth:240 }}>
            {!atras ? <>
              Estás viendo el <b>esperado al {fechaLarga}</b> (semana {semanaHoy}, día {diaHoy} de 5).
              El avance real sigue siendo el de hoy: el que no cambia es el de la gente, no el del plan.
            </> : historialAlcanza ? <>
              El plan <b>como estaba el {fechaLarga}</b> (semana {semanaHoy}, día {diaHoy} de 5):
              los % de ese día y las alertas que estaban abiertas entonces.
              {movimientosDelCorte.length > 0 && <> Ese día se movieron {movimientosDelCorte.length} actividad{movimientosDelCorte.length !== 1 ? 'es' : ''}.</>}
            </> : <>
              No puedo mostrarte ese día: el historial empieza el{' '}
              <b>{desdeHistorial ? fmtShort(desdeHistorial.toISOString().slice(0,10)) : 'día que se registre el primer cambio'}</b>.
              Antes de esa fecha no hay movimientos guardados, y enseñarte los % de hoy con fecha de entonces sería mentirte.
            </>}
          </span>
          <button onClick={() => setFechaCorte('')}
            style={{ marginLeft:'auto', flexShrink:0, padding:'5px 11px', fontSize:10.5, fontWeight:600,
                     border:'none', background:tc, color:'#fff', borderRadius:7, cursor:'pointer' }}>
            Volver a hoy</button>
        </div>
      ); })()}

      <div style={{ display:'grid', gridTemplateColumns:`repeat(${plan.entregables.length},1fr)`, gap:8, marginBottom:14 }}>
        {plan.entregables.map((e, eIdx) => {
          // Los números salen de `porEntregable`, que es el mismo que alimenta
          // las láminas de Gantt del correo: antes se calculaban aquí dentro y
          // la presentación acababa con otras cifras que la pantalla.
          const { real: ePct, esp: eExp, dif } = porEntregable[eIdx];
          return (
            <div key={e.id} style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:10, padding:'10px 14px' }}>
              <p style={{ margin:'0 0 8px', fontSize:11, fontWeight:600, color:'#9f1239', lineHeight:1.3 }}>{e.name}</p>
              <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:4 }}>
                <span style={{ fontSize:20, fontWeight:700, color:'#111' }}>{ePct}%</span>
                <span style={{ fontSize:10, color:'#94a3b8' }}>real · {eExp}% esp.</span>
                <span style={{ fontSize:11, fontWeight:700, color:difColor(dif), marginLeft:'auto' }}>{fmt1(dif)}</span>
              </div>
              <div style={{ height:5, background:'#f1f5f9', borderRadius:4, overflow:'hidden' }}>
                <div style={{ width:`${Math.min(ePct,100)}%`, height:'100%', background:color }}/>
              </div>
            </div>
          );
        })}
      </div>

      {/* Resumen de cambios funcionales (Tareas) que impactan este cronograma */}
      {changeSummary && (
        <div style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 14px', marginBottom:8, background: changeSummary.nBlock > 0 ? '#fff7f7' : '#faf5ff', border:`0.5px solid ${changeSummary.nBlock > 0 ? '#fecaca' : '#ddd6fe'}`, borderRadius:10, flexWrap:'wrap' }}>
          {changeSummary.n > 0 && <>
            <span style={{ fontSize:11, fontWeight:700, color:'#6d28d9' }}>Δ {changeSummary.n} cambio{changeSummary.n !== 1 ? 's' : ''} funcional{changeSummary.n !== 1 ? 'es' : ''}</span>
            <span style={{ fontSize:10, color:'#374151' }}>+{changeSummary.hours} h{changeSummary.absorbed ? ` (${changeSummary.absorbed} absorbido${changeSummary.absorbed !== 1 ? 's' : ''})` : ''}{changeSummary.daysTotal > 0 ? ` · +${changeSummary.daysTotal} d hábil${changeSummary.daysTotal !== 1 ? 'es' : ''}` : ''}</span>
          </>}
          {changeSummary.nBlock > 0 && <>
            <span style={{ fontSize:11, fontWeight:700, color:'#b91c1c' }}>⛔ {changeSummary.nBlock} bloqueante{changeSummary.nBlock !== 1 ? 's' : ''}{changeSummary.nBlockOpen ? ` (${changeSummary.nBlockOpen} abierto${changeSummary.nBlockOpen !== 1 ? 's' : ''})` : ' · resueltos'}</span>
            {/* Los días que se dicen aquí son los mismos de la insignia: los
                hábiles con algún bloqueante abierto, cada uno contado una vez.
                Antes esta línea enseñaba la suma por tarea y contradecía a la
                insignia —48 aquí contra 16 arriba— en la misma pantalla. */}
            <span style={{ fontSize:10, color:'#374151' }} title="Días hábiles con algún bloqueante abierto, contados una sola vez aunque coincidieran varios.">
              {changeSummary.diasBloqueo} d hábil{changeSummary.diasBloqueo !== 1 ? 'es' : ''} bloqueado{changeSummary.diasBloqueo !== 1 ? 's' : ''}
            </span>
          </>}
          {changeSummary.tasks > 0 && <span style={{ fontSize:10, color:'#64748b' }}>· {changeSummary.tasks} tarea{changeSummary.tasks !== 1 ? 's' : ''} con fecha corrida</span>}
          <span style={{ marginLeft:'auto', fontSize:10, color: changeSummary.weeksShift > 0 ? '#dc2626' : '#15803d', fontWeight:600 }}>
            {changeSummary.weeksShift > 0
              ? `Fin del cronograma: ${changeSummary.newEndDate ? fmtCalDate(changeSummary.newEndDate) : ''} (+${changeSummary.weeksShift} sem vs. línea base${changeSummary.endDate ? ` ${fmtCalDate(changeSummary.endDate)}` : ''})`
              : 'Entrega sin mover — las fechas corridas no son las que marcan el cierre'}
          </span>
        </div>
      )}

      {/* Pasos (editables) + Alertas / Bloqueantes con fechas e impacto */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 2fr', gap:8, marginBottom:20 }}>
        <PasosPanel userName={userName} projectId={plan.projectId} onChange={guardarPasos} readOnly={!puedeEditar}
          pasos={pasos
            .filter(p => p.planKey === plan.planKey)
            // Un paso que se cerró después del corte estaba pendiente ese día;
            // uno creado después todavía no existía.
            .filter(p => !mirandoAtras || p.creadoEn.slice(0,10) <= fechaCorte)
            .map(p => (mirandoAtras && p.hechoEn && p.hechoEn > fechaCorte)
              ? { ...p, hechoEn: undefined, hechoPor: undefined, notaCierre: undefined } : p)}/>
        <IssuesPanel
          plan={plan}
          issues={issues.filter(i => i.planKey === plan.planKey)}
          legacy={[...plan.alertas.map(t => ({ type:'alerta' as const, text:t })), ...plan.bloqueantes.map(t => ({ type:'bloqueante' as const, text:t })),
                   ...extraNotes.alertas.map((t:string) => ({ type:'alerta' as const, text:t })), ...extraNotes.bloqueantes.map((t:string) => ({ type:'bloqueante' as const, text:t }))]}
          userName={userName}
          outlines={outlines}
          hilos={hilosPlan.filter(h => h.planKey === plan.planKey)}
          onHiloClick={onHiloClick}
          readOnly={!puedeEditar}
          onChange={next => onIssuesChange([...issues.filter(i => i.planKey !== plan.planKey), ...next])}
        />
      </div>

      {/* Correos y links, a un clic de las alertas */}
      <div data-print-hide style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:20 }}>
        <CorreosPlegable hilos={hilosPlan.filter(h => h.planKey === plan.planKey)} holidays={holidays}
          onAbrir={onHiloClick} onNuevo={puedeEditar ? onHiloNuevo : undefined}/>
        <LinksPlegable links={linksProyecto} onVerTodos={onVerLinks}/>
      </div>

      {(() => {
        return plan.entregables.map((e, ei) => (
          <EntregableSection key={e.id} block={e} projectId={plan.projectId} sectionIdx={ei}
            getActivityPct={i => getActivityPct(e.id,i,e.activities[i])}
            setActivityPct={(i,pct) => setActivityPct(e.id,i,pct)}
            esPctManual={i => esPctManual?.(e.id,i) ?? false}
            planWeeks={planWeeks} diaHabil={diaHoy}
            onActivityClick={(i,a) => onActivityClick(e.id,i,a)}
            onGoEstimaciones={onGoEstimaciones}
            todayWeekIdx={todayWeekIdx}
            getDoneDate={getDoneDate ? (i => getDoneDate(e.id, i)) : undefined}
            getDoneDateISO={getDoneDateISO ? (i => getDoneDateISO(e.id, i)) : undefined}
            getHilos={i => hilosDeActividad(hilosPlan, plan.planKey, e.id, i)}
            onHiloClick={onHiloClick}
            onDoneDateChange={onDoneDateChange ? ((i, v) => onDoneDateChange(e.id, i, v)) : undefined}
            planStartDate={plan.startDate}
            holidays={holidays}
            weekLabels={plan.weekLabels}
            issues={issues}
            changes={changes}
            planKey={plan.planKey}
          />
        ));
      })()}

      <LeyendaPlan/>

      {correoAbierto && (
        <GenerarCorreo onClose={() => setCorreoAbierto(false)}
          datos={{
            projectId: plan.projectId,
            respBBVA: responsables.respBBVA,
            respTimia: responsables.respTimia,
            fechaCorte: fechaCorte || new Date().toISOString().slice(0, 10),
            real: overallReal,
            esperado: overallExpBase,
            fases: fasesAvance,
            pesoModo: 'actividad-semana' as const,
            // Solo las de este plan: `issues` trae las de todos, y el reporte
            // de un proyecto salía con las alertas y bloqueantes de otro.
            issues: issues.filter(i => i.planKey === plan.planKey),
            semanas: Math.max(planWeeks, semanaHoy),
            semanaHoy,
            diaHoy,
            semanasFechas,
            inicio: plan.startDate,
            porEntregable: porEntregable.map(x => ({ esp: x.esp, actividades: x.actividades })),
          }}/>
      )}
    </div>
  );
}

// ─── Leyenda del Gantt ───────────────────────────────────────────────────────
// Va una sola vez al pie del plan: repetida en cada entregable ensuciaba mucho.
function LeyendaPlan() {
  const items = [
    { sw:<div style={{ width:20, height:9, background:'#0d9488', borderRadius:2 }}/>, l:'Ejecutado' },
    { sw:<div style={{ width:20, height:9, background:'#16a34a', borderRadius:2, display:'flex', alignItems:'center', justifyContent:'flex-end', paddingRight:2, boxSizing:'border-box', color:'#fff', fontSize:7, fontWeight:700 }}>✓</div>, l:'Finalizada' },
    { sw:<div style={{ width:20, height:9, background:'rgba(13,148,136,0.22)', borderRadius:2 }}/>, l:'Planificado' },
    { sw:<div style={{ width:20, height:9, background:'repeating-linear-gradient(135deg, #c4b5fd 0 3px, #ede9fe 3px 6px)', borderRadius:2 }}/>, l:'Extensión por cambios (Δ)' },
    { sw:<div style={{ width:20, height:9, background:'repeating-linear-gradient(135deg, #fca5a5 0 3px, #fee2e2 3px 6px)', borderRadius:2 }}/>, l:'Días perdidos por bloqueante' },
    { sw:<span style={{ fontSize:8, padding:'1px 4px', borderRadius:3, background:'#dbeafe', color:'#1d4ed8', fontWeight:700 }}>BBVA</span>, l:'Depende de BBVA' },
    { sw:<LayoutList size={10} color="#0d9488"/>, l:'Tiene etapas (click)' },
  ];
  return (
    <div style={{ display:'flex', gap:14, alignItems:'center', flexWrap:'wrap', padding:'9px 12px', marginTop:4,
                  background:'#f8fafc', border:'0.5px solid #e2e8f0', borderRadius:8 }}>
      <span style={{ fontSize:9, color:'#94a3b8', fontWeight:600, textTransform:'uppercase', letterSpacing:0.4 }}>Leyenda</span>
      {items.map(({ sw, l }) => (
        <div key={l} style={{ display:'flex', alignItems:'center', gap:5 }}>{sw}<span style={{ fontSize:9, color:'#64748b' }}>{l}</span></div>
      ))}
    </div>
  );
}

/**
 * Las fases de un plan en el idioma de `avance.ts`: la de línea base y la
 * replanificada, que añade a cada actividad las semanas que le corrió un
 * bloqueo o un cambio funcional.
 */
function fasesDePlan(
  plan: WorkPlan,
  pct: (eid: string, i: number, a: PlanActivity) => number,
  holidays: Set<string>, issues: PlanIssue[], changes: BitacoraEntry[],
): { fases: AvanceFase[]; fasesExt: AvanceFase[] } {
  const fases = plan.entregables.map(e => ({
    id: e.id, label: e.name,
    activities: e.activities.map((a, i) => ({
      weeks: a.weeks, startWeek: a.startWeek, endWeek: a.endWeek, pct: pct(e.id, i, a),
    })),
  }));
  const fasesExt = plan.entregables.map(e => ({
    id: e.id, label: e.name,
    activities: e.activities.map((a, i) => {
      const eff = extensionFor(changes, plan.planKey, e.id, i, a.endWeek, issues, holidays).effEndWeek;
      const base = marcasDe({ weeks: a.weeks, startWeek: a.startWeek, endWeek: a.endWeek });
      const extra: number[] = [];
      for (let w = a.endWeek + 1; w <= eff; w++) extra.push(w);
      return { weeks: [...base, ...extra], startWeek: a.startWeek, endWeek: eff, pct: pct(e.id, i, a) };
    }),
  }));
  return { fases, fasesExt };
}

/**
 * El esperado consolidado de un plan, por casillas e interpolado al día hábil.
 *
 * Es el mismo cálculo que la estimación y que la insignia de cada entregable.
 * Antes los resúmenes —tablero, standup, línea de tiempo— promediaban
 * `computeActExpPct`, que es todo o nada por actividad, y daban un esperado
 * más bajo que la pantalla del plan sobre los mismos datos.
 */
function esperadoPlan(
  plan: WorkPlan,
  pct: (eid: string, i: number, a: PlanActivity) => number,
  holidays: Set<string>, issues: PlanIssue[], changes: BitacoraEntry[],
  corte?: Date,
): number {
  if (!plan.entregables.some(e => e.activities.length)) return 0;
  const semana = computeCurrentWeekIdx(plan.startDate, holidays, corte) + 1;
  const dia = diaHabilDeSemana(plan.startDate, holidays, corte);
  const planWeeks = plan.totalWeeks ?? Math.max(1, ...plan.entregables.flatMap(e => e.activities.map(a => a.endWeek)));
  const { fases, fasesExt } = fasesDePlan(plan, pct, holidays, issues, changes);
  return parseFloat(enDia(seriePlanConExtension(fases, fasesExt, Math.max(planWeeks, semana)), semana, dia).toFixed(1));
}


// ─── Extensión por cambios funcionales ───────────────────────────────────────
// 8 h = 1 día hábil. La línea base (endWeek) no se toca; el fin efectivo es
// endWeek + días/5 (fracción de semana). Sin cascada a otras tareas.
interface ActExtension {
  hours: number; days: number; extWeeks: number; effEndWeek: number; changes: BitacoraEntry[];
  /** Días hábiles bloqueados (bloqueantes abiertos o resueltos que impactaron la tarea) */
  blockDays: number; blockWeeks: number; blockers: PlanIssue[];
  /** Días de cambios funcionales (sin bloqueos) */
  changeDays: number;
}
/** Días hábiles que un bloqueante mantuvo detenida la tarea: desde inicio hasta fin (o hoy si sigue abierto), mínimo 1. */
function blockerDays(i: PlanIssue, holidays: Set<string>): number {
  const todayISO = new Date().toISOString().slice(0, 10);
  const end = i.endDate ?? todayISO;
  // fin inclusivo: el día en que se reporta el fin también estuvo bloqueado
  const endNext = new Date(end + 'T12:00:00'); endNext.setDate(endNext.getDate() + 1);
  return Math.max(1, businessDaysBetween(i.startDate, endNext.toISOString().slice(0, 10), holidays));
}
function extensionFor(changes: BitacoraEntry[] | undefined, planKey: string | undefined, entregableId: string, actIdx: number, endWeek: number,
  issues?: PlanIssue[], holidays?: Set<string>): ActExtension {
  const list = (changes ?? []).filter(c => (c.impacts ?? []).some(m => m.planKey === planKey && m.entregableId === entregableId && m.actIdx === actIdx));
  const changeDays = changeExtensionDays(list);
  const hours = list.filter(c => c.modo !== 'absorbe').reduce((s, c) => s + (c.horasEstimadas ?? 0), 0);
  const blockers = (issues ?? []).filter(i => i.type === 'bloqueante' && issueImpacts(i).some(m => m.planKey === planKey && m.entregableId === entregableId && m.actIdx === actIdx));
  const blockDays = holidays ? blockers.reduce((s, i) => s + blockerDays(i, holidays), 0) : 0;
  const days = changeDays + blockDays;
  const extWeeks = changeDays / 5, blockWeeks = blockDays / 5;
  const effEndWeek = days > 0 ? Math.ceil(endWeek + days / 5 - 1e-9) : endWeek;
  return { hours, days, extWeeks, effEndWeek, changes: list, blockDays, blockWeeks, blockers, changeDays };
}
/** Fecha real de fin de una tarea considerando extensión (último día hábil). */
function effectiveEndDate(planStartDate: string | undefined, endWeek: number, days: number, holidays: Set<string>): Date | null {
  const nextWeekStart = weekToActualDate(planStartDate, endWeek + 1, holidays);
  if (!nextWeekStart) return null;
  const base = addBusinessDays(nextWeekStart, -1, holidays);
  return days > 0 ? addBusinessDays(base, days, holidays) : base;
}

// ─── planConfigToWorkPlan — convierte un PlanConfig (Estimaciones) → WorkPlan ─

function planConfigToWorkPlan(cfg: PlanConfig): WorkPlan {
  return {
    projectId: cfg.projectId,
    planKey:   planKeyOf(cfg),
    cronoId:   cfg.cronoId || undefined,
    cronoName: cfg.cronoId ? (cfg.cronoName ?? cfg.cronoId) : undefined,
    startDate: cfg.startDate,
    weekLabels: cfg.weekLabels,
    totalWeeks: cfg.totalWeeks,
    pesoModo: cfg.pesoModo ?? PESO_MODO_DEFAULT,
    respBBVA:  'Por definir',
    respTimia: 'Por definir',
    pasos:      ['Plan generado desde Estimaciones — ajusta los % de avance'],
    alertas:    [],
    bloqueantes:[],
    entregables: cfg.entregables.map(ent => ({
      id:       ent.id,
      name:     ent.label,
      pctReal:  0,
      pctExp:   0,
      activities: ent.activities.map(act => ({
        name:      act.label,
        pct:       0,
        pctExp:    0,
        startWeek: act.startWeek,
        endWeek:   act.endWeek,
        weeks:     act.weeks,
        bbva:      act.bbva,
        etapas:    act.etapas,
      })),
    })),
  };
}


// ─── WORK_PLANS ───────────────────────────────────────────────────────────────
// Nota: actividades marcadas "BBVA" son tareas que TIMIA INICIA
// pero que dependen de BBVA para completarse (aprobaciones, accesos, etc.)

// Sin planes hardcodeados: todos los planes vienen de Estimaciones (timia_plan_configs)
const WORK_PLANS_RAW: Omit<WorkPlan,'planKey'>[] = [];
const WORK_PLANS: WorkPlan[] = WORK_PLANS_RAW.map(p => ({ ...p, planKey: p.projectId }));

// ─── GeneralGantt — Gantt calendario común de todos los cronogramas ──────────
// Filas agrupadas por cronograma → fase → tarea, posicionadas por fecha real
// (días hábiles desde el startDate de cada cronograma). Muestra avance, extensión
// por cambios (morado), días perdidos por bloqueo (rojo), issues abiertos y hoy.

function GeneralGantt({ plans, holidays, getActivityPct, issues, changes, onOpen, onOpenActivity }: {
  plans: WorkPlan[]; holidays: Set<string>;
  getActivityPct: (planKey: string, eid: string, ai: number, a: PlanActivity) => number;
  issues: PlanIssue[]; changes: BitacoraEntry[];
  onOpen: (planKey: string) => void;
  onOpenActivity: (planKey: string, eid: string, ai: number, a: PlanActivity) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [onlyOpen, setOnlyOpen] = useState<'all' | 'active' | 'late'>('all');
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const DAY = 86400000;
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const MES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

  type Row = { plan: WorkPlan; ent: PlanEntregable; ai: number; a: PlanActivity; start: Date; end: Date; baseEnd: Date; pct: number; ext: ActExtension; open: PlanIssue[]; late: boolean; done: boolean };
  const rows: Row[] = [];
  plans.forEach(p => p.entregables.forEach(e => e.activities.forEach((a, i) => {
    const start = weekToActualDate(p.startDate, a.startWeek, holidays);
    const ext = extensionFor(changes, p.planKey, e.id, i, a.endWeek, issues, holidays);
    const baseEnd = effectiveEndDate(p.startDate, a.endWeek, 0, holidays);
    const end = effectiveEndDate(p.startDate, a.endWeek, ext.days, holidays);
    if (!start || !end || !baseEnd) return;
    const pct = getActivityPct(p.planKey, e.id, i, a);
    const open = issues.filter(x => !x.endDate && issueImpacts(x).some(m => m.planKey === p.planKey && m.entregableId === e.id && m.actIdx === i));
    rows.push({ plan: p, ent: e, ai: i, a, start, end, baseEnd, pct, ext, open, late: end < today && pct < 100, done: pct >= 100 });
  })));
  if (!rows.length) return null;

  // Eje: de lunes de la semana del inicio mínimo al domingo del fin máximo (o hoy)
  const minStart = new Date(Math.min(...rows.map(r => r.start.getTime())));
  const maxEnd = new Date(Math.max(...rows.map(r => r.end.getTime()), today.getTime()));
  const axisStart = new Date(minStart); axisStart.setDate(axisStart.getDate() - ((axisStart.getDay() + 6) % 7)); axisStart.setHours(12,0,0,0);
  const axisEnd = new Date(maxEnd); axisEnd.setDate(axisEnd.getDate() + (7 - ((axisEnd.getDay() + 6) % 7)) - 1);
  const spanDays = Math.max(7, Math.round((axisEnd.getTime() - axisStart.getTime()) / DAY) + 1);
  const weeks = Math.ceil(spanDays / 7);
  const pos = (d: Date) => ((d.getTime() - axisStart.getTime()) / DAY) / spanDays * 100;
  const width = (a: Date, b: Date) => Math.max(0.3, ((b.getTime() - a.getTime()) / DAY + 1) / spanDays * 100);
  const todayLeft = pos(today);
  const WEEK_W = 56;                                        // px por semana
  const timelineW = weeks * WEEK_W;

  const filtered = rows.filter(r => onlyOpen === 'all' ? true : onlyOpen === 'late' ? r.late : (!r.done && r.start <= today));
  const groups = plans.map(p => ({ plan: p, ents: p.entregables.map(e => ({ ent: e, rows: filtered.filter(r => r.plan.planKey === p.planKey && r.ent.id === e.id) })).filter(g => g.rows.length) })).filter(g => g.ents.length);
  const toggle = (k: string) => setCollapsed(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const lateCount = rows.filter(r => r.late).length, activeCount = rows.filter(r => !r.done && r.start <= today).length;

  // Marcas de mes sobre el eje
  const months: { label: string; left: number; width: number }[] = [];
  { const c = new Date(axisStart.getFullYear(), axisStart.getMonth(), 1, 12);
    while (c <= axisEnd) { const n = new Date(c.getFullYear(), c.getMonth() + 1, 1, 12); const a = c < axisStart ? axisStart : c; const b = n > axisEnd ? axisEnd : new Date(n.getTime() - DAY);
      months.push({ label: `${MES[c.getMonth()]} ${c.getFullYear()}`, left: pos(a), width: width(a, b) }); c.setMonth(c.getMonth() + 1); } }

  return (
    <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, marginBottom:12, overflow:'hidden' }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', borderBottom:'0.5px solid #f1f5f9', flexWrap:'wrap' }}>
        <p style={{ margin:0, fontSize:11, fontWeight:700, color:'#111', flex:1 }}>Plan general · {plans.length} cronogramas · {rows.length} tareas en calendario</p>
        {([['all', `Todas (${rows.length})`], ['active', `En curso (${activeCount})`], ['late', `Atrasadas (${lateCount})`]] as const).map(([v, l]) => (
          <button key={v} onClick={() => setOnlyOpen(v)} style={{ fontSize:10, padding:'4px 10px', borderRadius:12, cursor:'pointer', border:`0.5px solid ${onlyOpen === v ? '#374151' : '#e2e8f0'}`, background: onlyOpen === v ? '#374151' : '#fff', color: onlyOpen === v ? '#fff' : '#374151', fontWeight:600 }}>{l}</button>
        ))}
        <span style={{ fontSize:9, color:'#94a3b8', marginLeft:6 }}>
          <span style={{ display:'inline-block', width:14, height:7, background:'#0d9488', borderRadius:2, verticalAlign:'middle' }}/> ejecutado ·
          <span style={{ display:'inline-block', width:14, height:7, background:'rgba(13,148,136,.22)', borderRadius:2, verticalAlign:'middle', marginLeft:4 }}/> planificado ·
          <span style={{ display:'inline-block', width:14, height:7, background:'repeating-linear-gradient(135deg,#c4b5fd 0 3px,#ede9fe 3px 6px)', borderRadius:2, verticalAlign:'middle', marginLeft:4 }}/> Δ cambios ·
          <span style={{ display:'inline-block', width:14, height:7, background:'repeating-linear-gradient(135deg,#fca5a5 0 3px,#fee2e2 3px 6px)', borderRadius:2, verticalAlign:'middle', marginLeft:4 }}/> bloqueo
        </span>
      </div>
      <div style={{ overflowX:'auto' }}>
        <div style={{ display:'grid', gridTemplateColumns:`300px ${timelineW}px`, minWidth: 300 + timelineW }}>
          {/* Cabecera del eje */}
          <div style={{ position:'sticky', left:0, background:'#fff', zIndex:2, borderBottom:'0.5px solid #e2e8f0', borderRight:'0.5px solid #e2e8f0', padding:'6px 12px', fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em', fontWeight:700, display:'flex', alignItems:'flex-end' }}>Cronograma › fase › tarea</div>
          <div style={{ position:'relative', height:34, borderBottom:'0.5px solid #e2e8f0' }}>
            {months.map(m => <div key={m.label + m.left} style={{ position:'absolute', top:2, left:`${m.left}%`, width:`${m.width}%`, fontSize:9, fontWeight:700, color:'#64748b', borderLeft:'0.5px solid #e2e8f0', paddingLeft:4, whiteSpace:'nowrap', overflow:'hidden' }}>{m.label}</div>)}
            {Array.from({ length: weeks }).map((_, i) => { const d = new Date(axisStart.getTime() + i * 7 * DAY); return (
              <div key={i} style={{ position:'absolute', top:18, left:`${(i * 7) / spanDays * 100}%`, width:`${7 / spanDays * 100}%`, fontSize:8, color:'#94a3b8', borderLeft:'0.5px solid #f1f5f9', paddingLeft:3, whiteSpace:'nowrap' }}>{d.getDate()}/{d.getMonth() + 1}</div>); })}
            <div style={{ position:'absolute', top:0, bottom:0, left:`${todayLeft}%`, width:2, background:'#16a34a' }}/>
            <span style={{ position:'absolute', top:0, left:`${todayLeft}%`, transform:'translateX(-50%)', fontSize:7, fontWeight:800, color:'#16a34a', background:'#fff', padding:'0 2px' }}>HOY</span>
          </div>

          {groups.map(g => {
            const color = PROJECTS.find(pr => pr.id === g.plan.projectId)?.color ?? '#64748b';
            const key = g.plan.planKey; const col = collapsed.has(key);
            const gRows = g.ents.flatMap(e => e.rows);
            const gStart = new Date(Math.min(...gRows.map(r => r.start.getTime()))), gEnd = new Date(Math.max(...gRows.map(r => r.end.getTime())));
            const gPct = gRows.length ? gRows.reduce((s, r) => s + r.pct, 0) / gRows.length : 0;
            const gOpen = gRows.reduce((s, r) => s + r.open.length, 0), gLate = gRows.filter(r => r.late).length;
            return (
              <React.Fragment key={key}>
                {/* Fila del cronograma */}
                <div onClick={() => toggle(key)} style={{ position:'sticky', left:0, zIndex:2, background:`${color}10`, borderTop:'0.5px solid #e2e8f0', borderRight:'0.5px solid #e2e8f0', padding:'7px 10px', display:'flex', alignItems:'center', gap:6, cursor:'pointer' }}>
                  {col ? <ChevronRight size={12} color={color}/> : <ChevronDown size={12} color={color}/>}
                  <span style={{ fontSize:11, fontWeight:700, color, flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{g.plan.cronoId ? (g.plan.cronoName ?? g.plan.cronoId) : CRONO_MAIN_NAME}</span>
                  {gLate > 0 && <span title={`${gLate} atrasada(s)`} style={{ fontSize:8, fontWeight:700, color:'#b91c1c', background:'#fee2e2', borderRadius:4, padding:'1px 5px' }}>{gLate} atr.</span>}
                  {gOpen > 0 && <span style={{ fontSize:9 }}>{gRows.some(r => r.open.some(x => x.type === 'bloqueante')) ? '⛔' : '⚠'}</span>}
                  <button onClick={e => { e.stopPropagation(); onOpen(key); }} title="Abrir cronograma" style={{ fontSize:9, padding:'2px 7px', background:'#fff', border:`0.5px solid ${color}60`, color, borderRadius:10, cursor:'pointer', fontWeight:600 }}>abrir</button>
                </div>
                <div style={{ position:'relative', borderTop:'0.5px solid #e2e8f0', background:`${color}08`, height:30 }}>
                  {Array.from({ length: weeks }).map((_, i) => <div key={i} style={{ position:'absolute', top:0, bottom:0, left:`${(i * 7) / spanDays * 100}%`, borderLeft:'0.5px solid #f1f5f9' }}/>)}
                  <div style={{ position:'absolute', top:8, height:14, left:`${pos(gStart)}%`, width:`${width(gStart, gEnd)}%`, background:`${color}30`, border:`0.5px solid ${color}70`, borderRadius:4, overflow:'hidden' }}>
                    <div style={{ width:`${Math.min(100, gPct)}%`, height:'100%', background:color, opacity:.7 }}/>
                    <span style={{ position:'absolute', left:6, top:1, fontSize:9, fontWeight:700, color: gPct > 12 ? '#fff' : color }}>{gPct.toFixed(0)}%</span>
                  </div>
                  <div style={{ position:'absolute', top:0, bottom:0, left:`${todayLeft}%`, width:2, background:'#16a34a', opacity:.5 }}/>
                </div>
                {!col && g.ents.map(eg => (
                  <React.Fragment key={eg.ent.id}>
                    <div style={{ position:'sticky', left:0, zIndex:2, background:'#fafafa', borderRight:'0.5px solid #e2e8f0', padding:'4px 10px 4px 26px', fontSize:9, fontWeight:700, color:'#9f1239', textTransform:'uppercase', letterSpacing:'.04em', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{eg.ent.name}</div>
                    <div style={{ background:'#fafafa', height:20, position:'relative' }}>
                      {Array.from({ length: weeks }).map((_, i) => <div key={i} style={{ position:'absolute', top:0, bottom:0, left:`${(i * 7) / spanDays * 100}%`, borderLeft:'0.5px solid #f1f5f9' }}/>)}
                      <div style={{ position:'absolute', top:0, bottom:0, left:`${todayLeft}%`, width:2, background:'#16a34a', opacity:.35 }}/>
                    </div>
                    {eg.rows.map(r => {
                      const hasBloq = r.open.some(x => x.type === 'bloqueante'), hasAlert = r.open.some(x => x.type === 'alerta');
                      const rowBg = hasBloq ? '#fff5f5' : hasAlert ? '#fffbeb' : r.late ? '#fff7ed' : '#fff';
                      const extStart = new Date(r.baseEnd.getTime() + DAY);
                      const purpleEnd = r.ext.changeDays > 0 ? addBusinessDays(r.baseEnd, r.ext.changeDays, holidays) : r.baseEnd;
                      return (
                        <React.Fragment key={r.ai}>
                          <div onClick={() => onOpenActivity(r.plan.planKey, r.ent.id, r.ai, r.a)} title={`${r.a.name}\n${iso(r.start)} → ${iso(r.end)}${r.ext.days ? ` (+${r.ext.days} d)` : ''} · ${r.pct}%`}
                            style={{ position:'sticky', left:0, zIndex:2, background:rowBg, borderRight:'0.5px solid #e2e8f0', borderTop:'0.5px solid #f1f5f9', padding:'4px 8px 4px 34px', display:'flex', alignItems:'center', gap:5, cursor:'pointer', borderLeft: hasBloq ? '3px solid #dc2626' : hasAlert ? '3px solid #f59e0b' : r.late ? '3px solid #f97316' : '3px solid transparent' }}>
                            {r.a.bbva && <span style={{ fontSize:7, padding:'0 3px', borderRadius:3, background:'#dbeafe', color:'#1d4ed8', fontWeight:700, flexShrink:0 }}>BBVA</span>}
                            <span style={{ fontSize:10, color:'#374151', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.a.name}</span>
                            {r.ext.changeDays > 0 && <span style={{ fontSize:8, color:'#6d28d9', fontWeight:700 }}>Δ+{r.ext.changeDays}d</span>}
                            {r.ext.blockDays > 0 && <span style={{ fontSize:8, color:'#b91c1c', fontWeight:700 }}>⛔+{r.ext.blockDays}d</span>}
                            <span style={{ fontSize:9, fontWeight:700, color: r.done ? '#15803d' : r.late ? '#c2410c' : '#64748b', minWidth:28, textAlign:'right' }}>{r.pct}%</span>
                          </div>
                          <div style={{ position:'relative', height:24, borderTop:'0.5px solid #f1f5f9', background: rowBg }}>
                            {Array.from({ length: weeks }).map((_, i) => <div key={i} style={{ position:'absolute', top:0, bottom:0, left:`${(i * 7) / spanDays * 100}%`, borderLeft:'0.5px solid #f1f5f9' }}/>)}
                            {/* planificado + ejecutado */}
                            <div style={{ position:'absolute', top:6, height:12, left:`${pos(r.start)}%`, width:`${width(r.start, r.baseEnd)}%`, background:'rgba(13,148,136,.22)', borderRadius:3, overflow:'hidden' }}>
                              <div style={{ width:`${Math.min(100, r.pct)}%`, height:'100%', background:'#0d9488' }}/>
                            </div>
                            {/* extensión por cambios */}
                            {r.ext.changeDays > 0 && <div style={{ position:'absolute', top:6, height:12, left:`${pos(extStart)}%`, width:`${width(extStart, purpleEnd)}%`, background:'repeating-linear-gradient(135deg,#c4b5fd 0 3px,#ede9fe 3px 6px)', borderRadius:'0 3px 3px 0' }}/>}
                            {/* bloqueo */}
                            {r.ext.blockDays > 0 && <div style={{ position:'absolute', top:6, height:12, left:`${pos(new Date(purpleEnd.getTime() + DAY))}%`, width:`${width(new Date(purpleEnd.getTime() + DAY), r.end)}%`, background:'repeating-linear-gradient(135deg,#fca5a5 0 3px,#fee2e2 3px 6px)', borderRadius:'0 3px 3px 0', boxShadow:'inset -2px 0 0 #dc2626' }}/>}
                            {/* issues abiertos: franja inferior desde su inicio hasta hoy */}
                            {r.open.map(x => { const a = new Date(x.startDate + 'T12:00:00'); return <div key={x.id} title={`${x.type === 'bloqueante' ? '⛔' : '⚠'} ${x.title} · desde ${x.startDate}`} style={{ position:'absolute', bottom:1, height:3, left:`${pos(a)}%`, width:`${width(a, today)}%`, background: x.type === 'bloqueante' ? '#dc2626' : '#f59e0b' }}/>; })}
                            <div style={{ position:'absolute', top:0, bottom:0, left:`${todayLeft}%`, width:2, background:'#16a34a', opacity:.5 }}/>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                ))}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── AccountView — vista de cuenta: todos los proyectos, números y Gantt por PM ─
// Para el gerente de cuenta (todos los PM) y para un PM (sus proyectos).

function AccountView({ summaries, onOpenProject, projectIds }: { summaries: PlanSummary[]; onOpenProject: (projectId: string) => void; projectIds: string[] }) {
  const projects = adminStore.getProjects().filter(p => p.active && projectIds.includes(p.id));
  const users = adminStore.getUsers().filter(u => u.active);
  const issues = adminStore.getPlanIssues().filter(i => !i.endDate);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const DAY = 86400000;
  const MES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const fmt = (d: Date | null) => d ? `${d.getDate()} ${MES[d.getMonth()]}` : '—';

  type Row = { p: AdminProject; pm: string; pmUser?: AdminUser; real: number; exp: number; dif: number; n: number; done: number; late: number; bloq: number; alert: number; lost: number; start: Date | null; end: Date | null; crons: number; risk: number };
  const rows: Row[] = projects.map(p => {
    const ps = summaries.filter(s => s.projectId === p.id);
    const n = ps.reduce((a, s) => a + s.nActs, 0);
    const real = n ? ps.reduce((a, s) => a + s.real * s.nActs, 0) / n : 0;
    const exp = n ? ps.reduce((a, s) => a + s.exp * s.nActs, 0) / n : 0;
    const pmUser = users.find(u => u.role === 'pm' && u.projectIds.includes(p.id)) ?? users.find(u => u.name === p.area);
    const pi = issues.filter(i => i.planKey.split('::')[0] === p.id || issueImpacts(i).some(m => m.planKey.split('::')[0] === p.id));
    const starts = ps.map(s => s.start).filter(Boolean) as Date[]; const ends = ps.map(s => s.end).filter(Boolean) as Date[];
    const late = ps.reduce((a, s) => a + s.late, 0), bloq = pi.filter(i => i.type === 'bloqueante').length, lost = ps.reduce((a, s) => a + s.blockDays + s.changeDays, 0);
    const dif = real - exp;
    let risk = 0; if (dif < -10) risk += 35; else if (dif < -3) risk += 15; risk += Math.min(30, 15 * bloq) + Math.min(20, 5 * late) + Math.min(15, lost); if (!ps.length) risk += 10;
    return { p, pm: pmUser?.name ?? p.area, pmUser, real, exp, dif, n, done: ps.reduce((a, s) => a + s.done, 0), late, bloq, alert: pi.filter(i => i.type === 'alerta').length, lost,
      start: starts.length ? new Date(Math.min(...starts.map(d => d.getTime()))) : null, end: ends.length ? new Date(Math.max(...ends.map(d => d.getTime()))) : null, crons: ps.length, risk: Math.min(100, risk) };
  });
  const byPm = new Map<string, Row[]>(); rows.forEach(r => byPm.set(r.pm, [...(byPm.get(r.pm) ?? []), r]));
  const totalN = rows.reduce((a, r) => a + r.n, 0);
  const gReal = totalN ? rows.reduce((a, r) => a + r.real * r.n, 0) / totalN : 0;
  const gExp = totalN ? rows.reduce((a, r) => a + r.exp * r.n, 0) / totalN : 0;
  const riskColor = (r: number) => r >= 60 ? '#dc2626' : r >= 30 ? '#d97706' : '#15803d';

  // Eje calendario común
  const dated = rows.filter(r => r.start && r.end);
  const axisStart = dated.length ? new Date(Math.min(...dated.map(r => r.start!.getTime()))) : today;
  const axisEnd = dated.length ? new Date(Math.max(...dated.map(r => r.end!.getTime()), today.getTime())) : today;
  axisStart.setDate(1); axisEnd.setMonth(axisEnd.getMonth() + 1, 0);
  const span = Math.max(1, (axisEnd.getTime() - axisStart.getTime()) / DAY);
  const pos = (d: Date) => Math.min(100, Math.max(0, (d.getTime() - axisStart.getTime()) / DAY / span * 100));
  const months: { label: string; left: number; width: number }[] = [];
  { const c = new Date(axisStart); while (c <= axisEnd) { const nx = new Date(c.getFullYear(), c.getMonth() + 1, 1); months.push({ label: `${MES[c.getMonth()]} ${String(c.getFullYear()).slice(2)}`, left: pos(c), width: pos(nx > axisEnd ? axisEnd : nx) - pos(c) }); c.setMonth(c.getMonth() + 1); } }

  const KPI = ({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color: string }) => (
    <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderLeft:`4px solid ${color}`, borderRadius:12, padding:'12px 16px' }}>
      <div style={{ fontSize:22, fontWeight:700, color:'#111', lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:11, color:'#374151', marginTop:4 }}>{label}</div>
      {sub && <div style={{ fontSize:10, color:'#94a3b8' }}>{sub}</div>}
    </div>
  );

  return (
    <div>
      <div style={{ display:'flex', alignItems:'center', gap:12, padding:'14px 18px', background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, marginBottom:12 }}>
        <div style={{ width:40, height:40, borderRadius:10, background:'#fef2f2', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}><LayoutList size={18} color="#dc2626"/></div>
        <div style={{ flex:1 }}>
          <h3 style={{ margin:0, fontSize:15, fontWeight:600, color:'#111' }}>Cuenta · {Array.from(new Set(projects.map(p => p.client))).join(' · ') || 'Todos los proyectos'}</h3>
          <p style={{ margin:'2px 0 0', fontSize:10, color:'#64748b' }}>{rows.length} proyectos · {byPm.size} PM · {totalN} tareas de plan · avance ponderado por tarea</p>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:8, marginBottom:14 }}>
        <KPI label="Avance real" value={`${gReal.toFixed(0)}%`} sub={`esperado ${gExp.toFixed(0)}%`} color="#111"/>
        <KPI label="Desviación" value={fmt1(parseFloat((gReal - gExp).toFixed(1)))} sub={gReal - gExp >= 0 ? 'a tiempo o adelante' : 'por debajo de lo esperado'} color={difColor(gReal - gExp)}/>
        <KPI label="Tareas atrasadas" value={rows.reduce((a, r) => a + r.late, 0)} sub={`${rows.reduce((a, r) => a + r.done, 0)}/${totalN} completadas`} color="#c2410c"/>
        <KPI label="Bloqueantes abiertos" value={rows.reduce((a, r) => a + r.bloq, 0)} sub={`${rows.reduce((a, r) => a + r.alert, 0)} alertas`} color="#dc2626"/>
        <KPI label="Días perdidos" value={rows.reduce((a, r) => a + r.lost, 0)} sub="bloqueos + cambios (hábiles)" color="#6d28d9"/>
        <KPI label="Proyectos en riesgo" value={rows.filter(r => r.risk >= 60).length} sub={`${rows.filter(r => r.risk >= 30 && r.risk < 60).length} en observación`} color="#d97706"/>
      </div>

      {/* Gantt de proyectos por PM */}
      <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, marginBottom:12, overflow:'hidden' }}>
        <div style={{ padding:'10px 14px', borderBottom:'0.5px solid #f1f5f9', display:'flex', alignItems:'center', gap:8 }}>
          <p style={{ margin:0, fontSize:11, fontWeight:700, color:'#111', flex:1 }}>Cronograma de proyectos</p>
          <span style={{ fontSize:9, color:'#94a3b8' }}>barra = duración del plan · relleno = % real · marca = esperado · HOY en verde · clic abre el plan</span>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'260px 1fr' }}>
          <div style={{ borderRight:'0.5px solid #e2e8f0', borderBottom:'0.5px solid #e2e8f0', padding:'6px 12px', fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em', fontWeight:700, display:'flex', alignItems:'flex-end' }}>PM › proyecto</div>
          <div style={{ position:'relative', height:26, borderBottom:'0.5px solid #e2e8f0' }}>
            {months.map(m => <div key={m.label} style={{ position:'absolute', top:6, left:`${m.left}%`, width:`${m.width}%`, fontSize:9, fontWeight:700, color:'#64748b', borderLeft:'0.5px solid #e2e8f0', paddingLeft:4 }}>{m.label}</div>)}
            <div style={{ position:'absolute', top:0, bottom:0, left:`${pos(today)}%`, width:2, background:'#16a34a' }}/>
            <span style={{ position:'absolute', top:0, left:`${pos(today)}%`, transform:'translateX(-50%)', fontSize:7, fontWeight:800, color:'#16a34a', background:'#fff', padding:'0 2px' }}>HOY</span>
          </div>
          {Array.from(byPm.entries()).map(([pm, prs]) => {
            const pmUser = prs[0].pmUser; const n = prs.reduce((a, r) => a + r.n, 0); const avg = n ? prs.reduce((a, r) => a + r.real * r.n, 0) / n : 0;
            return (
              <React.Fragment key={pm}>
                <div style={{ background:'#f8fafc', borderTop:'0.5px solid #e2e8f0', borderRight:'0.5px solid #e2e8f0', padding:'6px 12px', display:'flex', alignItems:'center', gap:6 }}>
                  {pmUser && <div style={{ width:22, height:22, borderRadius:'50%', background:pmUser.avatarColor + '20', color:pmUser.avatarColor, display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, fontWeight:700 }}>{pmUser.initials}</div>}
                  <span style={{ fontSize:11, fontWeight:700, color:'#111', flex:1 }}>{pm}</span>
                  <span style={{ fontSize:9, color:'#64748b' }}>{prs.length} proy · {avg.toFixed(0)}%</span>
                </div>
                <div style={{ background:'#f8fafc', borderTop:'0.5px solid #e2e8f0', position:'relative', height:34 }}>
                  {months.map(m => <div key={m.label} style={{ position:'absolute', top:0, bottom:0, left:`${m.left}%`, borderLeft:'0.5px solid #f1f5f9' }}/>)}
                  <div style={{ position:'absolute', top:0, bottom:0, left:`${pos(today)}%`, width:2, background:'#16a34a', opacity:.4 }}/>
                </div>
                {prs.map(r => (
                  <React.Fragment key={r.p.id}>
                    <div onClick={() => onOpenProject(r.p.id)} style={{ borderTop:'0.5px solid #f1f5f9', borderRight:'0.5px solid #e2e8f0', borderLeft:`3px solid ${r.bloq ? '#dc2626' : r.late ? '#f97316' : 'transparent'}`, padding:'6px 10px 6px 28px', cursor:'pointer' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                        <span style={{ width:7, height:7, borderRadius:'50%', background:r.p.color, flexShrink:0 }}/>
                        <span style={{ fontSize:11, fontWeight:600, color:'#111', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.p.name}</span>
                        {r.bloq > 0 && <span style={{ fontSize:10 }}>⛔{r.bloq > 1 ? r.bloq : ''}</span>}{r.alert > 0 && <span style={{ fontSize:10 }}>⚠</span>}
                        <span style={{ fontSize:9, fontWeight:700, color:riskColor(r.risk) }}>{r.risk}</span>
                      </div>
                      <div style={{ fontSize:9, color:'#94a3b8' }}>{r.p.sda ? `${r.p.sda} · ` : ''}{r.done}/{r.n} tareas{r.late ? ` · ${r.late} atr.` : ''}{r.crons > 1 ? ` · ${r.crons} cronogramas` : ''}</div>
                    </div>
                    <div onClick={() => onOpenProject(r.p.id)} style={{ position:'relative', height:40, borderTop:'0.5px solid #f1f5f9', cursor:'pointer' }}>
                      {months.map(m => <div key={m.label} style={{ position:'absolute', top:0, bottom:0, left:`${m.left}%`, borderLeft:'0.5px solid #f1f5f9' }}/>)}
                      {r.start && r.end ? (
                        <div title={`${fmt(r.start)} → ${fmt(r.end)} · ${r.real.toFixed(0)}% real · ${r.exp.toFixed(0)}% esperado`}
                          style={{ position:'absolute', top:10, height:20, left:`${pos(r.start)}%`, width:`${Math.max(1, pos(r.end) - pos(r.start))}%`, background:`${r.p.color}22`, border:`0.5px solid ${r.p.color}66`, borderRadius:5, overflow:'hidden' }}>
                          <div style={{ width:`${Math.min(100, r.real)}%`, height:'100%', background:r.p.color, opacity:.75 }}/>
                          <div style={{ position:'absolute', top:0, bottom:0, left:`${Math.min(100, r.exp)}%`, width:2, background:'#111', opacity:.6 }}/>
                          <span style={{ position:'absolute', left:6, top:3, fontSize:9, fontWeight:700, color: r.real > 12 ? '#fff' : '#374151' }}>{r.real.toFixed(0)}% <span style={{ fontWeight:500, opacity:.8 }}>/ {r.exp.toFixed(0)}%</span></span>
                        </div>
                      ) : <span style={{ position:'absolute', left:8, top:13, fontSize:9, color:'#94a3b8' }}>sin plan generado</span>}
                      <div style={{ position:'absolute', top:0, bottom:0, left:`${pos(today)}%`, width:2, background:'#16a34a', opacity:.4 }}/>
                    </div>
                  </React.Fragment>
                ))}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Tabla por PM */}
      <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, overflow:'auto' }}>
        <table style={{ borderCollapse:'collapse', width:'100%' }}>
          <thead><tr style={{ background:'#fafafa' }}>{['PM', 'Proyectos', 'Tareas', 'Real', 'Esperado', 'Desv.', 'Atrasadas', '⛔', '⚠', 'Días perdidos', 'Riesgo'].map((h, i) => <th key={h} style={{ padding:'8px 12px', fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em', textAlign: i < 2 ? 'left' : 'center', borderBottom:'0.5px solid #e2e8f0' }}>{h}</th>)}</tr></thead>
          <tbody>
            {Array.from(byPm.entries()).map(([pm, prs]) => {
              const n = prs.reduce((a, r) => a + r.n, 0); const real = n ? prs.reduce((a, r) => a + r.real * r.n, 0) / n : 0; const exp = n ? prs.reduce((a, r) => a + r.exp * r.n, 0) / n : 0; const risk = Math.max(...prs.map(r => r.risk));
              return (
                <tr key={pm} style={{ borderBottom:'0.5px solid #f1f5f9' }}>
                  <td style={{ padding:'8px 12px', fontSize:11, fontWeight:700, color:'#111' }}>{pm}</td>
                  <td style={{ padding:'8px 12px', fontSize:10, color:'#374151' }}>{prs.map(r => r.p.name).join(', ')}</td>
                  <td style={{ padding:'8px 12px', fontSize:11, textAlign:'center' }}>{prs.reduce((a, r) => a + r.done, 0)}/{n}</td>
                  <td style={{ padding:'8px 12px', fontSize:12, fontWeight:700, textAlign:'center' }}>{real.toFixed(0)}%</td>
                  <td style={{ padding:'8px 12px', fontSize:11, color:'#64748b', textAlign:'center' }}>{exp.toFixed(0)}%</td>
                  <td style={{ padding:'8px 12px', fontSize:11, fontWeight:700, textAlign:'center', color:difColor(real - exp) }}>{fmt1(parseFloat((real - exp).toFixed(1)))}</td>
                  <td style={{ padding:'8px 12px', fontSize:11, textAlign:'center', color: prs.some(r => r.late) ? '#c2410c' : '#64748b' }}>{prs.reduce((a, r) => a + r.late, 0)}</td>
                  <td style={{ padding:'8px 12px', fontSize:11, textAlign:'center' }}>{prs.reduce((a, r) => a + r.bloq, 0)}</td>
                  <td style={{ padding:'8px 12px', fontSize:11, textAlign:'center' }}>{prs.reduce((a, r) => a + r.alert, 0)}</td>
                  <td style={{ padding:'8px 12px', fontSize:11, textAlign:'center' }}>{prs.reduce((a, r) => a + r.lost, 0)}</td>
                  <td style={{ padding:'8px 12px', textAlign:'center' }}><span style={{ fontSize:10, fontWeight:700, color:riskColor(risk), background:`${riskColor(risk)}15`, borderRadius:10, padding:'2px 8px' }}>{risk}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── ConsolidadoView — vista de proyecto con varios cronogramas ───────────────
// Muestra el % ponderado por actividades del proyecto completo, una tarjeta por
// cronograma y una línea de tiempo calendario donde se ve el solapamiento.

function ConsolidadoView({ plans, holidays, getActivityPct, onOpen, openIssues = [], changes = [], allIssues = [], onOpenActivity }: {
  plans: WorkPlan[];
  holidays: Set<string>;
  openIssues?: PlanIssue[];
  allIssues?: PlanIssue[];
  changes?: BitacoraEntry[];
  onOpenActivity?: (planKey: string, eid: string, ai: number, a: PlanActivity) => void;
  getActivityPct: (planKey: string, eid: string, ai: number, a: PlanActivity) => number;
  onOpen: (planKey: string) => void;
}) {
  const projectId = plans[0].projectId;
  const color = PROJECTS.find(p => p.id === projectId)?.color ?? '#64748b';
  const today = new Date(); today.setHours(12,0,0,0);
  const [showTimeline, setShowTimeline] = useState(false);

  type Row = { p: WorkPlan; real: number; exp: number; n: number; start: Date | null; end: Date | null; weeks: number; todayIdx: number; extDays: number; weeksShift: number };
  const rows: Row[] = plans.map(p => {
    const todayIdx = computeCurrentWeekIdx(p.startDate, holidays);
    let sr = 0, n = 0;
    let extDays = 0, baseEndW = 0, effEndW = 0;
    p.entregables.forEach(e => e.activities.forEach((a, i) => {
      const ex = extensionFor(changes, p.planKey, e.id, i, a.endWeek, allIssues, holidays);
      sr += getActivityPct(p.planKey, e.id, i, a); n++;
      extDays += ex.days; baseEndW = Math.max(baseEndW, a.endWeek); effEndW = Math.max(effEndW, ex.effEndWeek);
    }));
    const se = esperadoPlan(p, (eid, i, a) => getActivityPct(p.planKey, eid, i, a), holidays, allIssues, changes);
    const weeks = Math.max(weeksOf(p), effEndW);
    const weeksShift = Math.max(0, effEndW - baseEndW);
    const start = weekToActualDate(p.startDate, 1, holidays);
    const end   = weekToActualDate(p.startDate, weeks + 1, holidays);
    return { p, real: n ? sr / n : 0, exp: se, n, start, end, weeks, todayIdx, extDays, weeksShift };
  });
  const totalExtDays = rows.reduce((s, r) => s + r.extDays, 0);
  const totalN = rows.reduce((s, r) => s + r.n, 0);
  const real = totalN ? rows.reduce((s, r) => s + r.real * r.n, 0) / totalN : 0;
  const exp  = totalN ? rows.reduce((s, r) => s + r.exp  * r.n, 0) / totalN : 0;
  const dif  = real - exp;

  // Eje de tiempo común
  const starts = rows.map(r => r.start).filter(Boolean) as Date[];
  const ends   = rows.map(r => r.end).filter(Boolean) as Date[];
  const axisMin = starts.length ? new Date(Math.min(...starts.map(d => d.getTime()))) : today;
  const axisMax = ends.length   ? new Date(Math.max(...ends.map(d => d.getTime()), today.getTime())) : today;
  const span = Math.max(1, axisMax.getTime() - axisMin.getTime());
  const pos = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - axisMin.getTime()) / span) * 100));
  const fmt = (d: Date | null) => d ? `${d.getDate()} ${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][d.getMonth()]}` : '—';
  // Marcas de mes en el eje
  const months: { label: string; left: number }[] = [];
  { const c = new Date(axisMin.getFullYear(), axisMin.getMonth(), 1);
    while (c <= axisMax) { if (c >= axisMin) months.push({ label: fmt(c).split(' ')[1], left: pos(c) }); c.setMonth(c.getMonth() + 1); } }

  return (
    <div>
      {/* Cabecera consolidada */}
      <div style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 18px', background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, marginBottom:12 }}>
        <div style={{ width:40, height:40, borderRadius:10, background:`${color}15`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
          <span style={{ fontSize:15, fontWeight:700, color }}>{projectId.slice(0,2)}</span>
        </div>
        <div style={{ flex:1 }}>
          <h3 style={{ margin:0, fontSize:15, fontWeight:600, color:'#111' }}>Proyecto {projectId} · Plan general</h3>
          <p style={{ margin:'2px 0 0', fontSize:10, color:'#64748b' }}>{plans.length} cronogramas · {totalN} actividades · ponderado por actividad</p>
        </div>
        <button onClick={() => setShowTimeline(true)} style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', fontSize:11, fontWeight:600, background:'#fff', border:`0.5px solid ${color}60`, color, borderRadius:8, cursor:'pointer' }}>
          <LayoutList size={12}/> Ver cronogramas en el tiempo
        </button>
        {[['Real', real, '#111'], ['Esperado', exp, '#64748b']].map(([l, v, c]) => (
          <div key={l as string} style={{ textAlign:'right' }}>
            <div style={{ fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em' }}>{l as string}</div>
            <div style={{ fontSize:20, fontWeight:700, color: c as string }}>{(v as number).toFixed(1)}%</div>
          </div>
        ))}
        <div style={{ textAlign:'right' }}>
          <div style={{ fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em' }}>Dif.</div>
          <div style={{ fontSize:20, fontWeight:700, color: difColor(dif) }}>{fmt1(parseFloat(dif.toFixed(1)))}</div>
        </div>
        {totalExtDays > 0 && (
          <div style={{ textAlign:'right' }} title="Días hábiles agregados por cambios funcionales y bloqueantes">
            <div style={{ fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.05em' }}>Δ⛔ vs. base</div>
            <div style={{ fontSize:20, fontWeight:700, color:'#6d28d9' }}>+{totalExtDays} d</div>
          </div>
        )}
      </div>

      {/* Issues abiertos y cambios en todo el proyecto */}
      {(openIssues.filter(i => plans.some(p => p.planKey === i.planKey)).length > 0 || changes.some(c => (c.impacts ?? []).some(m => plans.some(p => p.planKey === m.planKey)))) && (
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:12 }}>
          <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, padding:'10px 14px' }}>
            <p style={{ margin:'0 0 6px', fontSize:10, fontWeight:700, color:'#374151' }}>Alertas y bloqueantes abiertos</p>
            {openIssues.filter(i => plans.some(p => p.planKey === i.planKey)).sort((a, b) => a.type === b.type ? a.startDate.localeCompare(b.startDate) : a.type === 'bloqueante' ? -1 : 1).map(i => {
              const p = plans.find(x => x.planKey === i.planKey)!;
              return (
                <div key={i.id} onClick={() => onOpen(i.planKey)} style={{ display:'flex', alignItems:'center', gap:6, fontSize:10, padding:'4px 0', borderTop:'0.5px solid #f1f5f9', cursor:'pointer' }}>
                  <span>{i.type === 'bloqueante' ? '⛔' : '⚠'}</span>
                  <span style={{ flex:1, color:'#111', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{i.title}</span>
                  <span style={{ fontSize:9, color, background:`${color}15`, borderRadius:8, padding:'1px 6px', whiteSpace:'nowrap' }}>{p.cronoId ? (p.cronoName ?? p.cronoId) : CRONO_MAIN_NAME}</span>
                  <span style={{ fontSize:9, color:'#94a3b8', whiteSpace:'nowrap' }}>desde {fmtShort(i.startDate)}</span>
                </div>
              );
            })}
            {openIssues.filter(i => plans.some(p => p.planKey === i.planKey)).length === 0 && <p style={{ margin:0, fontSize:10, color:'#94a3b8' }}>Ninguno</p>}
          </div>
          <div style={{ background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:12, padding:'10px 14px' }}>
            <p style={{ margin:'0 0 6px', fontSize:10, fontWeight:700, color:'#374151' }}>Cambios funcionales con impacto</p>
            {changes.filter(c => (c.impacts ?? []).some(m => plans.some(p => p.planKey === m.planKey))).map(c => (
              <div key={c.id} style={{ display:'flex', alignItems:'center', gap:6, fontSize:10, padding:'4px 0', borderTop:'0.5px solid #f1f5f9' }}>
                <span style={{ color:'#6d28d9', fontWeight:700 }}>Δ</span>
                <span style={{ flex:1, color:'#111', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{c.descripcion}</span>
                <span style={{ fontSize:9, color:'#6d28d9', fontWeight:700, whiteSpace:'nowrap' }}>+{c.horasEstimadas ?? 0} h{c.modo === 'absorbe' ? ' (abs.)' : ''}</span>
                <span style={{ fontSize:9, color:'#94a3b8', whiteSpace:'nowrap' }}>{c.fecha}</span>
              </div>
            ))}
            {!changes.some(c => (c.impacts ?? []).some(m => plans.some(p => p.planKey === m.planKey))) && <p style={{ margin:0, fontSize:10, color:'#94a3b8' }}>Ninguno</p>}
          </div>
        </div>
      )}

      {/* Gantt calendario común */}
      <GeneralGantt plans={plans} holidays={holidays} getActivityPct={getActivityPct} issues={allIssues} changes={changes} onOpen={onOpen}
        onOpenActivity={(k, eid, ai, a) => onOpenActivity ? onOpenActivity(k, eid, ai, a) : onOpen(k)}/>

      {/* Línea de tiempo calendario — en modal (botón "Ver cronogramas en el tiempo") */}
      {showTimeline && (
      <div onClick={() => setShowTimeline(false)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background:'#fff', borderRadius:14, width:'min(1100px, 96vw)', maxHeight:'90vh', overflow:'auto', padding:'16px 20px 18px', boxShadow:'0 20px 60px rgba(0,0,0,.25)' }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:12 }}>
          <p style={{ margin:0, fontSize:13, fontWeight:700, color:'#111', flex:1 }}>Cronogramas en el tiempo · {projectId}</p>
          <span style={{ fontSize:10, color:'#94a3b8' }}>Barra = duración planificada · relleno = % real · HOY en verde</span>
          <button onClick={() => setShowTimeline(false)} style={{ border:'none', background:'none', cursor:'pointer', color:'#94a3b8', display:'flex' }}><X size={16}/></button>
        </div>
        <div style={{ position:'relative', marginLeft:150 }}>
          {/* eje meses */}
          <div style={{ position:'relative', height:14, borderBottom:'0.5px solid #e2e8f0', marginBottom:6 }}>
            {months.map(m => <span key={m.label + m.left} style={{ position:'absolute', left:`${m.left}%`, fontSize:8, color:'#94a3b8', textTransform:'uppercase' }}>{m.label}</span>)}
          </div>
          {rows.map(r => (
            <div key={r.p.planKey} style={{ position:'relative', height:26, marginBottom:4 }}>
              <div style={{ position:'absolute', left:-150, width:142, top:5, fontSize:10, fontWeight:600, color:'#374151', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', cursor:'pointer' }}
                onClick={() => onOpen(r.p.planKey)} title={r.p.cronoName ?? CRONO_MAIN_NAME}>
                {r.p.cronoId ? (r.p.cronoName ?? r.p.cronoId) : CRONO_MAIN_NAME}
              </div>
              {r.start && r.end && (
                <div onClick={() => onOpen(r.p.planKey)} title={`${fmt(r.start)} → ${fmt(r.end)} · ${r.weeks} semanas`}
                  style={{ position:'absolute', left:`${pos(r.start)}%`, width:`${Math.max(1.5, pos(r.end) - pos(r.start))}%`, top:4, height:18, borderRadius:5,
                    background:`${color}22`, border:`0.5px solid ${color}55`, overflow:'hidden', cursor:'pointer' }}>
                  <div style={{ width:`${Math.min(100, r.real)}%`, height:'100%', background:color, opacity:.75 }}/>
                  <span style={{ position:'absolute', left:6, top:2, fontSize:9, fontWeight:600, color: r.real > 15 ? '#fff' : '#374151' }}>{r.real.toFixed(0)}%</span>
                </div>
              )}
            </div>
          ))}
          {/* hoy */}
          <div style={{ position:'absolute', top:0, bottom:0, left:`${pos(today)}%`, width:2, background:'#16a34a', opacity:.8 }}/>
          <span style={{ position:'absolute', top:-14, left:`${pos(today)}%`, transform:'translateX(-50%)', fontSize:7, fontWeight:800, color:'#16a34a', letterSpacing:'.05em' }}>HOY</span>
        </div>
      </div>
      </div>
      )}

      {/* Tarjetas por cronograma */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(230px, 1fr))', gap:8 }}>
        {rows.map(r => {
          const d = r.real - r.exp;
          return (
            <button key={r.p.planKey} onClick={() => onOpen(r.p.planKey)}
              style={{ textAlign:'left', background:'#fff', border:'0.5px solid #e2e8f0', borderRadius:10, padding:'10px 14px', cursor:'pointer', transition:'all .12s' }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>
                <span style={{ fontSize:11, fontWeight:600, color:'#111', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                  {r.p.cronoId ? (r.p.cronoName ?? r.p.cronoId) : CRONO_MAIN_NAME}
                </span>
                {(() => { const oi = openIssues.filter(i => i.planKey === r.p.planKey);
                  const nb = oi.filter(i=>i.type==='bloqueante').length + r.p.bloqueantes.length, na = oi.filter(i=>i.type==='alerta').length + r.p.alertas.length;
                  return nb > 0 ? <span style={{ fontSize:10 }} title={`${nb} bloqueante(s)`}>⛔{nb>1?nb:''}</span> : na > 0 ? <span style={{ fontSize:10 }} title={`${na} alerta(s)`}>⚠{na>1?na:''}</span> : null; })()}
              </div>
              <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:4 }}>
                <span style={{ fontSize:18, fontWeight:700, color:'#111' }}>{r.real.toFixed(1)}%</span>
                <span style={{ fontSize:10, color:'#94a3b8' }}>real · {r.exp.toFixed(1)}% esp.</span>
                <span style={{ fontSize:11, fontWeight:700, color:difColor(d), marginLeft:'auto' }}>{fmt1(parseFloat(d.toFixed(1)))}</span>
              </div>
              <div style={{ height:5, background:'#f1f5f9', borderRadius:4, overflow:'hidden', marginBottom:6 }}>
                <div style={{ width:`${Math.min(r.real,100)}%`, height:'100%', background:color }}/>
              </div>
              <div style={{ fontSize:9, color:'#64748b' }}>
                {fmt(r.start)} → {fmt(r.end)} · {r.weeks} sem · {r.n} act.{r.weeksShift > 0 && <span style={{ color:'#6d28d9', fontWeight:600 }}> · +{r.weeksShift} sem Δ</span>}
                {r.todayIdx >= 0 && r.todayIdx < r.weeks && <span style={{ marginLeft:4, color:'#16a34a', fontWeight:600 }}>S{r.todayIdx + 1}</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── PPTX Export ──────────────────────────────────────────────────────────────

/**
 * Los números del encabezado del plan, calculados en un solo sitio.
 *
 * Había tres versiones distintas de lo mismo: la pantalla, las tarjetas de
 * fase y el PPTX —y el PPTX además leía el `pctExp` congelado de la
 * configuración, así que el deck salía con cifras que no coincidían con lo que
 * se veía al generarlo. Si hay un número que tiene que ser uno solo, es éste.
 *
 * `esperadoBase` es contra lo prometido y `esperadoReplan` contra los fines ya
 * corridos por cambios y bloqueantes. El que se reporta es el primero: el
 * replanificado explica por qué se va tarde, no sustituye al compromiso.
 */
export interface KpisPlan {
  real: number;
  esperadoBase: number;
  esperadoReplan: number;
  dif: number;
  difReplan: number;
  hayExtension: boolean;
  semana: number;
  dia: number;
  fases: AvanceFase[];
  fasesExt: AvanceFase[];
  planWeeks: number;
}

function kpisDelPlan(
  plan: WorkPlan,
  getActivityPct: (eid: string, ai: number, a: PlanActivity) => number,
  holidays: Set<string>,
  issues: PlanIssue[] = [],
  changes: BitacoraEntry[] = [],
  corte?: Date,
): KpisPlan {
  const semana = computeCurrentWeekIdx(plan.startDate, holidays, corte) + 1;
  const dia = diaHabilDeSemana(plan.startDate, holidays, corte);
  const planWeeks = plan.totalWeeks ?? Math.max(1, ...plan.entregables.flatMap(e => e.activities.map(a => a.endWeek)));
  const horizonte = Math.max(planWeeks, semana);

  const fases: AvanceFase[] = plan.entregables.map(e => ({
    id: e.id, label: e.name,
    activities: e.activities.map((a, i) => ({
      weeks: a.weeks, startWeek: a.startWeek, endWeek: a.endWeek, pct: getActivityPct(e.id, i, a),
    })),
  }));
  const fasesExt: AvanceFase[] = plan.entregables.map(e => ({
    id: e.id, label: e.name,
    activities: e.activities.map((a, i) => {
      const eff = extensionFor(changes, plan.planKey, e.id, i, a.endWeek, issues, holidays).effEndWeek;
      const base = marcasDe({ weeks: a.weeks, startWeek: a.startWeek, endWeek: a.endWeek });
      const extra: number[] = [];
      for (let w = a.endWeek + 1; w <= eff; w++) extra.push(w);
      return { weeks: [...base, ...extra], startWeek: a.startWeek, endWeek: eff, pct: getActivityPct(e.id, i, a) };
    }),
  }));
  const hayExtension = plan.entregables.some((e, _ei) => e.activities.some((a, i) =>
    extensionFor(changes, plan.planKey, e.id, i, a.endWeek, issues, holidays).days > 0));

  const r1 = (n: number) => parseFloat(n.toFixed(1));
  const media = (f: (e: PlanEntregable) => number) =>
    r1(plan.entregables.reduce((s, e) => s + f(e), 0) / Math.max(1, plan.entregables.length));

  const real = r1(realPlan(fases, 'actividad-semana'));
  const esperadoBase = r1(enDia(seriePlanConsolidada(fases, horizonte), semana, dia));
  const esperadoReplan = r1(enDia(seriePlanConExtension(fases, fasesExt, horizonte), semana, dia));

  return {
    real, esperadoBase, esperadoReplan,
    dif: r1(real - esperadoBase), difReplan: r1(real - esperadoReplan),
    hayExtension, semana, dia, fases, fasesExt, planWeeks,
  };
}

async function exportPlanPPTX(plan: WorkPlan, getActivityPct: (eid: string, ai: number, a: PlanActivity) => number, screenshots: string[] = [], issues: PlanIssue[] = [], changes: BitacoraEntry[] = []) {
  const pptxgen = (await import('pptxgenjs')).default;
  const pptx = new pptxgen();
  // Todo el contenido está maquetado sobre 10 pulgadas de ancho, pero la lámina
  // se declaraba de 13,33: sobraba un tercio de diapositiva a la derecha. Con
  // una lámina propia de 10 × 5,625 el contenido llena la hoja y además queda
  // en 16:9, que es el formato de la plantilla y del PDF que manda Juan.
  pptx.defineLayout({ name: 'TIMIA_16_9', width: 10, height: 5.625 });
  pptx.layout = 'TIMIA_16_9';
  pptx.title = `Plan de Trabajo · ${planLabel(plan)}`;

  // ── Paleta ───────────────────────────────────────────────────────────────────
  const BG_DARK  = '0F172A';                   // portada y última slide
  const WHITE    = 'FFFFFF';
  const VINO_TIMIA = '9A003D';                 // muestreado de la barra bajo la A del logo
  const TBL_HDR  = VINO_TIMIA;                 // header row de la tabla, con el vino de la marca
  const ROW_ODD  = 'FFFFFF';
  const ROW_EVEN = 'F8FAFC';
  const ROW_BORD = 'E2E8F0';
  const BAR_DONE = '0D9488';                   // barra ejecutado (teal sólido)
  const BAR_PLAN = 'CCFBF1';                   // barra planificado (teal claro)
  const BBVA_BG  = '1D4ED8';
  const GREEN    = '15803D';
  const GREEN_L  = '22C55E';
  const AMBER    = 'A16207';
  const RED      = 'DC2626';
  const ERR      = 'EF4444';
  const WARN     = 'EAB308';
  const GRAY     = '9CA3AF';
  const MUT      = '64748B';
  const DARK     = '1E293B';
  const CARD     = '1E293B';
  const BORDER_D = '334155';
  const ENT_COLORS = [RED,'0D9488','7C3AED','0891B2','BE185D'];

  // ── Plantilla ────────────────────────────────────────────────────────────
  // El logo y la marca de agua salen del PPTX de seguimiento de TIMIA, así que
  // la baraja no imita el formato del banco: lleva el formato.
  const _raiz = (() => { const b = import.meta.env.BASE_URL ?? '/'; return b.endsWith('/') ? b : `${b}/`; })();
  const LOGO = `${_raiz}plantilla/timia-logo.png`;
  const MARCA = `${_raiz}plantilla/timia-marca.png`;
  const RATIO_LOGO = 2048 / 326;

  /** Marca de agua y logo de las láminas de contenido. */
  const vestir = (sl: any, claro = true) => {
    sl.addImage({ path: MARCA, x: 7.05, y: 1.95, w: 3.1, h: 2.99, transparency: claro ? 93 : 88 });
    sl.addImage({ path: LOGO, x: 0.18, y: 0.14, w: 1.15, h: 1.15 / RATIO_LOGO });
  };

  // ── Semanas — dinámico basado en startDate del plan ──────────────────────
  const _holidays = new Set(adminStore.getHolidays().map(h => h.date));
  const WKS: { l: string; d: string }[] = weekColsFor(plan, _holidays);

  // ── Layout de la tabla ────────────────────────────────────────────────────
  const LM      = 0.18;       // left margin
  const RM      = 0.18;       // right margin
  const TW      = 10 - LM - RM;          // total table width: 9.64"
  const NAME_W  = 4.55;       // column: actividad
  const PCT_W   = 0.52;       // column: %
  const WK_X0   = LM + NAME_W + PCT_W;   // x donde empiezan las semanas
  const WK_TOTAL= TW - NAME_W - PCT_W;   // 4.57"
  const WK_W    = WK_TOTAL / 13;         // ~0.351" por semana
  const TBL_Y   = 0.76;       // y donde empieza la tabla
  const HDR_H   = 0.31;       // altura header
  const ROW_H   = 0.285;      // altura fila actividad
  const BAR_H   = ROW_H * 0.38; // altura de la barra Gantt
  const BAR_PAD = 0.018;      // padding horizontal dentro de cada celda de semana

  const today = new Date().toLocaleDateString('es-CO',{day:'numeric',month:'long',year:'numeric'});
  // Exactamente lo que muestra la pantalla al generar el deck: el esperado de
  // la semana en curso, no el `pctExp` congelado de la configuración, que es lo
  // que se exportaba antes y no cuadraba con nada.
  const kpis = kpisDelPlan(plan, getActivityPct, _holidays, issues, changes);
  const overallReal = kpis.real;
  const overallExp  = kpis.esperadoBase;
  const dif = kpis.dif;

  // ══ SLIDE 1: Portada ═════════════════════════════════════════════════════════
  const s1=pptx.addSlide(); s1.background={color:'000000'};
  s1.addImage({ path: MARCA, x: 5.6, y: 0.55, w: 4.3, h: 4.15, transparency: 86 });
  s1.addImage({ path: LOGO, x: 0.4, y: 0.4, w: 2.1, h: 2.1 / RATIO_LOGO });
  s1.addShape('rect'as any,{x:0,y:5.17,w:10,h:0.46,fill:{color:VINO_TIMIA}});
  s1.addText(today,{x:0.4,y:5.24,w:9.2,fontSize:11,color:WHITE,align:'right'});
  s1.addText('Seguimiento',{x:0.4,y:2.2,w:6,fontSize:34,bold:true,color:WHITE,align:'left'});
  s1.addText('Plan de Trabajo',{x:0.4,y:1.05,w:9,fontSize:22,bold:false,color:GRAY,align:'left'});
  s1.addText(`Proyecto ${planLabel(plan)}`,{x:0.4,y:1.55,w:9,fontSize:50,bold:true,color:WHITE,align:'left'});
  s1.addText(today,{x:0.4,y:2.85,w:9,fontSize:12,color:GRAY,align:'left'});
  [{label:'AVANCE REAL',val:`${overallReal}%`,col:WHITE},{label:'AVANCE ESPERADO',val:`${overallExp}%`,col:WHITE},{label:'DIFERENCIA',val:difTexto(dif),col:dif>=0?GREEN_L:ERR}].forEach((c,ci)=>{
    const x=0.4+ci*3.1;
    s1.addShape('rect'as any,{x,y:3.4,w:2.9,h:1.1,fill:{color:CARD},line:{color:BORDER_D,width:0.5}});
    s1.addText(c.label,{x,y:3.48,w:2.9,fontSize:7,color:GRAY,align:'center'});
    s1.addText(c.val,  {x,y:3.75,w:2.9,fontSize:26,bold:true,color:c.col,align:'center'});
  });
  // Los mismos que enseña la cabecera y usa el correo: salen de correo_config,
  // no del plan, que nace con "Por definir" fijo cuando viene de Estimaciones.
  const respPortada = responsablesDe(plan.projectId, plan);
  s1.addText(`Resp. Timia: ${respPortada.respTimia}   ·   Resp. BBVA: ${respPortada.respBBVA}`,{x:0.4,y:4.82,w:9.2,fontSize:9,color:MUT,align:'left'});

  // ══ SLIDES 2+: Una tabla Gantt por entregable (mismo visual que la app) ═══════
  const PAGE=13; // max actividades por slide antes de paginar

  plan.entregables.forEach((ent,ei)=>{
    const ACC = ENT_COLORS[ei]??'0D9488';
    const ePct = ent.activities.length
      ? parseFloat((ent.activities.reduce((s,a,i)=>s+getActivityPct(ent.id,i,a),0)/ent.activities.length).toFixed(1))
      : ent.pctReal;
    const eDif = parseFloat((ePct-ent.pctExp).toFixed(1));

    // ── Si hay screenshot de DOM, usar slide de imagen (más fiel a la app) ──
    if (screenshots[ei]) {
      const sl=pptx.addSlide(); sl.background={color:WHITE}; vestir(sl);
      sl.addText(ent.name,{x:LM,y:0.07,w:7,fontSize:13,bold:true,color:DARK,align:'left'});
      // KPI badges
      const badges=[
        {label:'Avance real',val:`${ePct}%`,bg:DARK,vc:WHITE},
        {label:'Esperado',   val:`${ent.pctExp}%`,bg:DARK,vc:WHITE},
        {label:'Diferencia', val:difTexto(eDif),bg:DARK,vc:eDif>=0?GREEN_L:ERR},
      ];
      badges.forEach((b,bi)=>{
        const bx=8.0+bi*0.67; const bw=0.63;
        sl.addShape('rect'as any,{x:bx,y:0.05,w:bw,h:0.58,fill:{color:b.bg},line:{color:BORDER_D,width:0.3}});
        sl.addText(b.label,{x:bx,y:0.07,w:bw,fontSize:5,color:GRAY,align:'center'});
        sl.addText(b.val,  {x:bx,y:0.22,w:bw,fontSize:13,bold:true,color:b.vc,align:'center'});
      });
      // Imagen del Gantt (DOM screenshot)
      sl.addImage({data:screenshots[ei],x:LM,y:0.72,w:TW,h:4.72,sizing:{type:'contain',w:TW,h:4.72}});
      sl.addText(`Plan de Trabajo · ${plan.projectId} · Timia Hub`,{x:7,y:5.38,w:2.8,fontSize:5.5,color:MUT,align:'right'});
      return; // salta la generación manual para este entregable
    }

    for(let page=0; page*PAGE<Math.max(1,ent.activities.length); page++){
      const acts = ent.activities.slice(page*PAGE,(page+1)*PAGE);
      const totalPages = Math.ceil(Math.max(1,ent.activities.length)/PAGE);

      // ── fondo blanco (como la app) ──────────────────────────────────────────
      const sl=pptx.addSlide(); sl.background={color:WHITE};

      // ── Título del entregable (arriba a la izquierda) ───────────────────────
      const titleStr=`${ent.name}${totalPages>1?` (${page+1}/${totalPages})`:''}`;
      sl.addText(titleStr,{x:LM,y:0.14,w:5.6,fontSize:14,bold:true,color:DARK,align:'left'});

      // ── KPI badges (arriba a la derecha, mismo look que la app) ────────────
      // "Click actividad para etapas" hint label
      sl.addText('⊞  Click actividad para etapas',{x:5.85,y:0.17,w:2.1,fontSize:6,color:MUT,align:'right'});
      const badges=[
        {label:'Avance real',val:`${ePct}%`, bg:DARK, vc:WHITE},
        {label:'Esperado',   val:`${ent.pctExp}%`,bg:DARK,vc:WHITE},
        {label:'Diferencia', val:difTexto(eDif), bg:DARK,vc:eDif>=0?GREEN_L:ERR},
      ];
      badges.forEach((b,bi)=>{
        const bx=8.0+bi*0.67; // 3 badges in 2"
        const bw=0.63;
        sl.addShape('rect'as any,{x:bx,y:0.1,w:bw,h:0.58,fill:{color:b.bg},line:{color:BORDER_D,width:0.3}});
        sl.addText(b.label,{x:bx,y:0.12,w:bw,fontSize:5,color:GRAY,align:'center'});
        sl.addText(b.val,  {x:bx,y:0.28,w:bw,fontSize:13,bold:true,color:b.vc,align:'center'});
      });

      // ── Tabla header row (fondo maroon oscuro) ──────────────────────────────
      const hY=TBL_Y;
      sl.addShape('rect'as any,{x:LM,y:hY,w:TW,h:HDR_H,fill:{color:TBL_HDR}});
      // Cabecera izquierda
      sl.addText('Actividades / Avance',{x:LM+0.1,y:hY+0.09,w:NAME_W-0.1,fontSize:7,bold:true,color:WHITE,align:'left'});
      sl.addText('%',{x:LM+NAME_W+0.04,y:hY+0.09,w:PCT_W-0.08,fontSize:7,bold:true,color:WHITE,align:'center'});
      // Divisores verticales en header
      sl.addShape('rect'as any,{x:LM+NAME_W,y:hY,w:0.008,h:HDR_H,fill:{color:'9B1C2C'}});
      sl.addShape('rect'as any,{x:WK_X0-0.008,y:hY,w:0.008,h:HDR_H,fill:{color:'9B1C2C'}});
      // Cabecera semanas: S1-S13 con fechas
      WKS.forEach((wk,wi)=>{
        const wx=WK_X0+wi*WK_W;
        sl.addText(wk.l,{x:wx,y:hY+0.03,w:WK_W,fontSize:6.5,bold:true,color:WHITE,align:'center'});
        sl.addText(wk.d,{x:wx,y:hY+0.165,w:WK_W,fontSize:4.5,color:'FFCDD2',align:'center'});
      });

      // ── Filas de actividades ────────────────────────────────────────────────
      if(acts.length===0){
        sl.addText('Sin actividades — genera el plan desde Estimaciones',
          {x:LM,y:hY+HDR_H+0.7,w:TW,fontSize:11,color:MUT,align:'center',italic:true});
      } else {
        // Borde exterior de la tabla
        const tblH=HDR_H+acts.length*ROW_H;
        sl.addShape('rect'as any,{x:LM,y:hY,w:TW,h:tblH,fill:{color:'00000000'},line:{color:ROW_BORD,width:0.5}});

        acts.forEach((act,ai)=>{
          const gIdx=page*PAGE+ai;
          const aPct=getActivityPct(ent.id,gIdx,act);
          const rY=hY+HDR_H+ai*ROW_H;
          const isEven=ai%2===0;

          // Fondo de fila
          sl.addShape('rect'as any,{x:LM,y:rY,w:TW,h:ROW_H,fill:{color:isEven?ROW_ODD:ROW_EVEN}});
          // Borde inferior de fila
          sl.addShape('rect'as any,{x:LM,y:rY+ROW_H-0.006,w:TW,h:0.006,fill:{color:ROW_BORD}});

          // Divisor vertical nombre|%
          sl.addShape('rect'as any,{x:LM+NAME_W,y:rY,w:0.006,h:ROW_H,fill:{color:ROW_BORD}});
          // Divisor vertical %|semanas
          sl.addShape('rect'as any,{x:WK_X0-0.006,y:rY,w:0.006,h:ROW_H,fill:{color:ROW_BORD}});

          // ── BBVA badge ────────────────────────────────────────────────────
          let nameX=LM+0.08;
          if(act.bbva){
            sl.addShape('rect'as any,{x:LM+0.07,y:rY+0.075,w:0.35,h:0.135,fill:{color:BBVA_BG}});
            sl.addText('BBVA',{x:LM+0.07,y:rY+0.077,w:0.35,fontSize:5.5,bold:true,color:WHITE,align:'center'});
            nameX=LM+0.45;
          }

          // ── Icono etapas (⊞ como en la app) ──────────────────────────────
          const hasEtapas=!!(act.etapas&&act.etapas.length>0);

          // ── Nombre de la actividad ────────────────────────────────────────
          const nameW=NAME_W-nameX+LM-(hasEtapas?0.22:0.1);
          const nameColor=aPct>=100?GREEN:DARK;
          sl.addText(act.name,{x:nameX,y:rY+0.078,w:nameW,fontSize:8,color:nameColor,align:'left',shrinkText:true});

          // Icono ⊞ si tiene etapas
          if(hasEtapas){
            sl.addText('⊞',{x:LM+NAME_W-0.2,y:rY+0.065,w:0.18,fontSize:9,color:'0D9488',align:'right'});
          }

          // ── % ─────────────────────────────────────────────────────────────
          const pctColor=aPct>=100?GREEN:aPct>0?AMBER:MUT;
          sl.addText(`${aPct}%`,{x:LM+NAME_W+0.04,y:rY+0.078,w:PCT_W-0.08,fontSize:7.5,bold:true,color:pctColor,align:'center'});

          // ── Barras Gantt por semana ────────────────────────────────────────
          // Calculamos cuántas semanas de las planificadas están "ejecutadas"
          const sw=act.startWeek??1;
          const ew=act.endWeek??13;
          const spanWeeks=Math.max(1,ew-sw+1);
          const execWeeks=aPct/100*spanWeeks;
          const barY=rY+(ROW_H-BAR_H)/2;

          // Para cada semana, dibujamos la celda Gantt
          for(let wi=0;wi<13;wi++){
            const weekNum=wi+1;
            const wx=WK_X0+wi*WK_W;
            if(weekNum<sw||weekNum>ew) continue; // fuera del rango → nada

            const cellX=wx+BAR_PAD;
            const cellW=WK_W-BAR_PAD*2;

            // Siempre: barra planificado (fondo claro)
            sl.addShape('rect'as any,{x:cellX,y:barY,w:cellW,h:BAR_H,fill:{color:BAR_PLAN}});

            // Barra ejecutado: calculamos qué fracción de esta semana está done
            const relativeStart=weekNum-sw;           // 0-indexed dentro del span
            const weekStartFrac=relativeStart/spanWeeks;
            const weekEndFrac=(relativeStart+1)/spanWeeks;
            const execFrac=Math.min(1,Math.max(0,execWeeks/spanWeeks));

            if(execFrac>weekStartFrac){
              const fillFrac=Math.min(weekEndFrac,execFrac)-weekStartFrac;
              const normFill=fillFrac/(weekEndFrac-weekStartFrac);
              sl.addShape('rect'as any,{x:cellX,y:barY,w:Math.max(0.01,cellW*normFill),h:BAR_H,fill:{color:BAR_DONE}});
            }
          }
        });
      }

      // ── Leyenda (parte inferior, idéntica a la app) ─────────────────────────
      const legY=5.33;
      // Fondo sutil para la leyenda
      sl.addShape('rect'as any,{x:LM,y:legY-0.04,w:TW,h:0.26,fill:{color:'F8FAFC'},line:{color:ROW_BORD,width:0.3}});

      let lx=LM+0.12;
      // Ejecutado
      sl.addShape('rect'as any,{x:lx,y:legY+0.05,w:0.14,h:0.11,fill:{color:BAR_DONE}});
      sl.addText('Ejecutado',{x:lx+0.17,y:legY+0.02,w:0.85,fontSize:6.5,color:MUT});
      lx+=1.1;
      // Planificado
      sl.addShape('rect'as any,{x:lx,y:legY+0.05,w:0.14,h:0.11,fill:{color:BAR_PLAN},line:{color:ROW_BORD,width:0.3}});
      sl.addText('Planificado',{x:lx+0.17,y:legY+0.02,w:0.85,fontSize:6.5,color:MUT});
      lx+=1.1;
      // BBVA
      sl.addShape('rect'as any,{x:lx,y:legY+0.035,w:0.35,h:0.135,fill:{color:BBVA_BG}});
      sl.addText('BBVA',{x:lx,y:legY+0.037,w:0.35,fontSize:5.5,bold:true,color:WHITE,align:'center'});
      sl.addText('Depende de BBVA',{x:lx+0.38,y:legY+0.02,w:1.3,fontSize:6.5,color:MUT});
      lx+=1.8;
      // Etapas
      sl.addText('⊞',{x:lx,y:legY-0.005,w:0.15,fontSize:10,color:'0D9488'});
      sl.addText('Tiene etapas (click)',{x:lx+0.17,y:legY+0.02,w:1.4,fontSize:6.5,color:MUT});

      // Pie de página
      sl.addText(`Plan de Trabajo · ${plan.projectId} · Timia Hub`,{x:7,y:legY+0.02,w:2.8,fontSize:6,color:MUT,align:'right'});
    }
  });

  // ══ SLIDE FINAL: Estado y próximas acciones ═══════════════════════════════════
  const sL=pptx.addSlide(); sL.background={color:BG_DARK};
  sL.addShape('rect'as any,{x:0,y:0,w:0.07,h:5.63,fill:{color:WARN}});
  sL.addText('Estado y próximas acciones',{x:0.4,y:0.22,w:9,fontSize:18,bold:true,color:WHITE});
  // Esta lámina iba contra el texto congelado del plan generado en Estimaciones,
  // así que mostraba pasos y alertas de hace semanas. Ahora sale de lo que está
  // abierto hoy — que es lo que se presenta en la reunión.
  const pasosVivos = adminStore.getPlanPasos().filter(p => p.planKey === plan.planKey && !p.hechoEn).map(p => p.texto);
  const issuesVivos = adminStore.getPlanIssues().filter(i => i.planKey === plan.planKey && !i.endDate);
  const alertasVivas = issuesVivos.filter(i => i.type === 'alerta').map(i => i.title);
  const bloqVivos    = issuesVivos.filter(i => i.type === 'bloqueante').map(i => i.title);
  [{title:'✅ Siguientes pasos',items:pasosVivos.length?pasosVivos:['Sin pasos registrados'],col:GREEN_L,x:0.4},
   {title:'⚠ Alertas',        items:alertasVivas.length?alertasVivas:['Sin alertas'],col:WARN,x:3.5},
   {title:'🚧 Bloqueantes',    items:bloqVivos.length?bloqVivos:['Sin bloqueantes'],col:ERR,x:6.6}
  ].forEach(sec=>{
    sL.addShape('rect'as any,{x:sec.x,y:0.88,w:2.9,h:4.3,fill:{color:CARD},line:{color:BORDER_D,width:0.5}});
    sL.addText(sec.title,{x:sec.x+0.1,y:0.98,w:2.7,fontSize:9.5,bold:true,color:sec.col});
    // Numeradas: en la reunión se dice "el bloqueante 2", y sin número no hay
    // forma de saber a cuál se refieren ni de casarlo con el Gantt.
    sec.items.forEach((item,ii)=>sL.addText(`${ii+1}. ${item}`,{x:sec.x+0.1,y:1.5+ii*0.42,w:2.7,fontSize:9,color:'F1F5F9',wrap:true}));
  });

  await pptx.writeFile({fileName:`Plan_${plan.planKey.replace('::','_')}_${new Date().toISOString().slice(0,10)}.pptx`});
}

// ─── Main component ───────────────────────────────────────────────────────────

interface DrawerState { projectId: string; entregableId: string; actIdx: number; act: PlanActivity; }

// ─── Planes efectivos (módulo) ─────────────────────────────────────────────────
// ── Planes efectivos: WORK_PLANS estáticos + planes generados desde Estimaciones ──
// Si existe un plan generado para un proyecto estático, lo sobreescribe (permite generar NGA, CRONOS, etc.)
/** Los cronogramas vigentes en la forma reducida que usan el selector de tareas
 *  impactadas y la vista de Correos. Exportada para no duplicar el armado. */
export function planOutlines(): PlanOutline[] {
  return buildEffectivePlans().map(p => ({
    planKey: p.planKey, projectId: p.projectId, cronoId: p.cronoId, cronoName: p.cronoName, startDate: p.startDate,
    entregables: p.entregables.map(e => ({ id: e.id, name: e.name,
      activities: e.activities.map(a => ({ name: a.name, startWeek: a.startWeek, endWeek: a.endWeek,
        etapas: a.etapas?.map(x => ({ id: x.id, label: x.label })) })) })),
  }));
}

/** Los festivos como set de ISO, que es lo que piden los cálculos de días hábiles. */
export function holidaysSet(): Set<string> {
  return new Set(adminStore.getHolidays().map(h => h.date));
}

function buildEffectivePlans(): WorkPlan[] {
  const storedConfigs = adminStore.getPlanConfigs();
  // Fechas de inicio overrides desde db.json → localStorage
  // Permite cambiar startDate sin recompilar el código
  let startDateOverrides: Record<string, string> = {};
  try {
    const raw = localStorage.getItem('timia_plan_startdates');
    if (raw) startDateOverrides = JSON.parse(raw);
  } catch { /* ignorar */ }

  // Mapa de planes generados (planKey → WorkPlan). planKey = projectId (principal) o projectId::cronoId
  const generatedMap: Record<string, WorkPlan> = {};
  Object.entries(storedConfigs).forEach(([key, c]) => {
    if (c.generatedAt && c.entregables.length > 0) {
      const wp = planConfigToWorkPlan(c);
      // La key del storage manda (por si cronoId no está en el objeto)
      const { cronoId } = splitPlanKey(key);
      generatedMap[key] = cronoId && !wp.cronoId ? { ...wp, planKey: key, cronoId, cronoName: c.cronoName ?? cronoId } : wp;
    }
  });
  // Prioridad: generated sobre static; aplica startDate override si existe (solo principal)
  const merged = WORK_PLANS.map(p => {
    const base = generatedMap[p.planKey] ?? p;
    const override = startDateOverrides[p.planKey];
    return override ? { ...base, startDate: override } : base;
  });
  // Agregar planes generados sin plan estático: proyectos nuevos y cronogramas adicionales.
  // Los cronogramas se insertan justo después de su proyecto para mantener el orden.
  const staticKeys = new Set(WORK_PLANS.map(p => p.planKey));
  const extra = Object.values(generatedMap).filter(g => !staticKeys.has(g.planKey));
  const out: WorkPlan[] = [];
  merged.forEach(p => {
    out.push(p);
    extra.filter(e => e.projectId === p.projectId).forEach(e => out.push(e));
  });
  extra.filter(e => !merged.some(m => m.projectId === e.projectId)).forEach(e => out.push(e));
  return out;
}


/** % efectivo de una actividad sin estado React (misma lógica que getActivityPct del componente). */
function purePct(planKey: string, eid: string, i: number, act: PlanActivity, etapaStates: EtapaStates, pcts: Record<string, number>): number {
  // El mismo orden que usa la pantalla del plan: el % puesto a mano manda sobre
  // el que calculan las subtareas. Aquí estaba al revés —primero las etapas— y
  // una actividad con subtareas y % manual valía una cosa en el plan y otra en
  // el resumen del tablero.
  const k = `${planKey}-${eid}-${i}`;
  if (pcts[k] !== undefined) return pcts[k];
  if (act.etapas?.length) {
    const any = act.etapas.some(e => etapaStates[`${planKey}__${eid}__${i}__${e.id}`] !== undefined);
    if (!any) return act.pct;
    return Math.min(100, act.etapas.reduce((s, e) => s + (etapaStates[`${planKey}__${eid}__${i}__${e.id}`]?.done ? e.peso : 0), 0));
  }
  return act.pct;
}

export interface PlanSummary {
  planKey: string; projectId: string; cronoName: string; startDate?: string;
  real: number; exp: number; nActs: number; done: number; late: number; inProgress: number;
  openBloq: number; openAlert: number; changeDays: number; blockDays: number;
  start: Date | null; end: Date | null; todayIdx: number; weeks: number;
}
/** Resumen de todos los planes con datos reales (dashboards, standup, riesgo). */
export function getPlanSummaries(): PlanSummary[] {
  const holidays = new Set(adminStore.getHolidays().map(h => h.date));
  const etapaStates = adminStore.getEtapaStates(); const pcts = adminStore.getPlanPcts();
  const issues = adminStore.getPlanIssues(); const changes = adminStore.getBitacora().filter(c => (c.impacts?.length ?? 0) > 0);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  return buildEffectivePlans().map(p => {
    const todayIdx = computeCurrentWeekIdx(p.startDate, holidays);
    let n = 0, done = 0, late = 0, inProg = 0, cd = 0, bd = 0, maxEnd = 0;
    p.entregables.forEach(e => e.activities.forEach((a, i) => {
      const pct = purePct(p.planKey, e.id, i, a, etapaStates, pcts);
      const ex = extensionFor(changes, p.planKey, e.id, i, a.endWeek, issues, holidays);
      n++;
      cd += ex.changeDays; bd += ex.blockDays; maxEnd = Math.max(maxEnd, ex.effEndWeek);
      const end = effectiveEndDate(p.startDate, a.endWeek, ex.days, holidays);
      if (pct >= 100) done++; else if (end && end < today) late++; else if (todayIdx + 1 >= a.startWeek) inProg++;
    }));
    const mine = issues.filter(x => !x.endDate && issueImpacts(x).some(m => m.planKey === p.planKey) || (!x.endDate && x.planKey === p.planKey));
    const weeks = Math.max(weeksOf(p), maxEnd);
    // Los dos números salen de kpisDelPlan, que es el mismo cálculo que pinta la
    // cabecera del plan. Antes el resumen los rehacía por su cuenta y no coincidía
    // en ninguno de los dos: el real era la media simple de los % de actividad
    // —una actividad, un voto— y el esperado era el replanificado, no el de la
    // línea base que reporta la cabecera. El mismo plan decía 32% / 43% (-10.7)
    // en la tarjeta y 47.4% / 46.5% (+0.9) en su pantalla.
    const kpis = kpisDelPlan(p, (eid, i, a) => purePct(p.planKey, eid, i, a, etapaStates, pcts),
                             holidays, issues, changes);
    return { planKey: p.planKey, projectId: p.projectId, cronoName: p.cronoId ? (p.cronoName ?? p.cronoId) : CRONO_MAIN_NAME, startDate: p.startDate,
      real: kpis.real, exp: kpis.esperadoBase, nActs: n, done, late, inProgress: inProg,
      openBloq: mine.filter(x => x.type === 'bloqueante').length, openAlert: mine.filter(x => x.type === 'alerta').length,
      changeDays: cd, blockDays: bd, start: weekToActualDate(p.startDate, 1, holidays), end: weekToActualDate(p.startDate, weeks + 1, holidays), todayIdx, weeks };
  });
}

// ─── Detalle para el standup ────────────────────────────────────────────────
// El resumen por plan sirve para los KPI, pero un standup que solo diga «68 %»
// no es un standup. Lo que se cuenta en la reunión son tres cosas: qué se
// movió desde la última vez, qué está en curso y qué arranca. Eso necesita
// bajar a la actividad, y por eso vive aquí, donde están las fechas hábiles y
// las extensiones por bloqueo.

export interface ActividadStandup {
  planKey: string; projectId: string; cronoName: string;
  entregable: string; nombre: string;
  pct: number; de?: number;
  inicio: Date | null; fin: Date | null;
  responsables: string[];
  atrasada: boolean;
}

export interface DetalleStandup {
  /** Actividades cuyo % cambió dentro de la ventana. */
  movidas: ActividadStandup[];
  /** Empezadas y sin terminar hoy. */
  enCurso: ActividadStandup[];
  /** Arrancan dentro de la próxima semana hábil. */
  porVenir: ActividadStandup[];
  /** Terminadas dentro de la ventana. */
  cerradas: ActividadStandup[];
  /** Desde cuándo se está mirando. */
  desde: Date;
}

/**
 * Lo que se movió en los últimos `dias` y lo que viene.
 *
 * La ventana por omisión es de una semana: un standup diario repetiría lo de
 * ayer y uno mensual no cabría en la reunión.
 */
export function getStandupDetalle(dias = 7): Map<string, DetalleStandup> {
  const holidays = new Set(adminStore.getHolidays().map(h => h.date));
  const etapaStates = adminStore.getEtapaStates();
  const pcts = adminStore.getPlanPcts();
  const issues = adminStore.getPlanIssues();
  const changes = adminStore.getBitacora().filter(c => (c.impacts?.length ?? 0) > 0);
  const asignados = adminStore.getActivityAssignees();
  const usuarios = adminStore.getUsers();
  const historial = adminStore.getPctHistorial();

  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const desde = new Date(hoy.getTime() - dias * 86400000);
  const limite = addBusinessDays(hoy, 5, holidays);

  // El % anterior de cada actividad al inicio de la ventana: el primer cambio
  // registrado dentro de ella sabe de dónde venía.
  const previo = new Map<string, number>();
  historial
    .filter(c => c.en >= desde.toISOString())
    .sort((a, b) => a.en.localeCompare(b.en))
    .forEach(c => { if (!previo.has(c.clave) && c.de !== null) previo.set(c.clave, c.de); });

  const out = new Map<string, DetalleStandup>();

  buildEffectivePlans().forEach(p => {
    const todayIdx = computeCurrentWeekIdx(p.startDate, holidays);
    const d: DetalleStandup = { movidas: [], enCurso: [], porVenir: [], cerradas: [], desde };

    p.entregables.forEach(e => e.activities.forEach((a, i) => {
      const clave = `${p.planKey}-${e.id}-${i}`;
      const pct = purePct(p.planKey, e.id, i, a, etapaStates, pcts);
      const ex = extensionFor(changes, p.planKey, e.id, i, a.endWeek, issues, holidays);
      const fin = effectiveEndDate(p.startDate, a.endWeek, ex.days, holidays);
      const inicio = weekToActualDate(p.startDate, a.startWeek, holidays);
      const ids = asignados[`${p.planKey}__${e.id}__${i}`] ?? [];

      const act: ActividadStandup = {
        planKey: p.planKey, projectId: p.projectId,
        cronoName: p.cronoId ? (p.cronoName ?? p.cronoId) : CRONO_MAIN_NAME,
        entregable: e.name, nombre: a.name, pct,
        de: previo.get(clave),
        inicio, fin,
        responsables: ids.map(id => usuarios.find(u => u.id === id)?.name).filter(Boolean) as string[],
        atrasada: pct < 100 && !!fin && fin < hoy,
      };

      const semovio = previo.has(clave);
      if (semovio && pct >= 100) d.cerradas.push(act);
      else if (semovio) d.movidas.push(act);

      if (pct < 100 && todayIdx + 1 >= a.startWeek) d.enCurso.push(act);
      else if (pct < 100 && inicio && inicio > hoy && inicio <= limite) d.porVenir.push(act);
    }));

    // Lo más atrasado primero: es de lo que hay que hablar.
    d.enCurso.sort((x, y) => Number(y.atrasada) - Number(x.atrasada) || x.pct - y.pct);
    out.set(p.planKey, d);
  });

  return out;
}

/** Esqueleto de los planes (para selectores de impacto en otras vistas, ej. Tareas/Bitácora). */
export function getPlanOutlines(projectId?: string): PlanOutline[] {
  return buildEffectivePlans()
    .filter(p => !projectId || p.projectId === projectId)
    .map(p => ({ planKey: p.planKey, projectId: p.projectId, cronoId: p.cronoId, cronoName: p.cronoName, startDate: p.startDate,
      entregables: p.entregables.map(e => ({ id: e.id, name: e.name, activities: e.activities.map(a => ({ name: a.name, startWeek: a.startWeek, endWeek: a.endWeek, etapas: a.etapas?.map(x => ({ id: x.id, label: x.label })) })) })) }));
}

export default function PlanDeTrabajo({ onGoEstimaciones }: { onGoEstimaciones?: () => void }) {
  const { user } = useAuth();
  const role = user?.role ?? 'developer';
  const [effectivePlans, setEffectivePlans] = useState<WorkPlan[]>(buildEffectivePlans);
  // Refrescar en cada mount (puede venir de Estimaciones con nuevo plan)
  useEffect(() => { setEffectivePlans(buildEffectivePlans()); }, []);

  // Las asignaciones hechas antes de que el plan creara tarjetas quedaron sin
  // tarjeta, así que el asignado no las veía. Se reconstruyen una vez al abrir
  // el plan — solo en los proyectos donde este usuario puede gestionar tareas,
  // porque es él quien firma la escritura ante el servidor.
  useEffect(() => {
    const planes = buildEffectivePlans()
      .filter(p => canInProject(user, 'tasks.manage', p.projectId))
      .map(p => ({ planKey: p.planKey, startDate: p.startDate,
        entregables: p.entregables.map(e => ({ id: e.id, name: e.name,
          activities: e.activities.map(a => ({ name: a.name, startWeek: a.startWeek, endWeek: a.endWeek })) })) }));
    if (!planes.length) return;
    const n = reconciliarTablero(planes, new Set(adminStore.getHolidays().map(h => h.date)));
    if (n) console.info(`[plan→tablero] ${n} tarjeta(s) creadas para asignaciones que no tenían`);
  }, [user?.id]);

  // Filtrar según rol del usuario
  // Un plan se ve si el usuario tiene plan.view con su rol EN ese proyecto (p.ej. dev en FICO no lo ve)
  const visiblePlans = effectivePlans.filter(p => canInProject(user, 'plan.view', p.projectId));

  const [etapaStates,       setEtapaStates]       = useState<EtapaStates>(()         => adminStore.getEtapaStates());
  const [historial,         setHistorial]         = useState<PlanHistorialEntry[]>(() => adminStore.getHistorial());
  const [activityAssignees, setActivityAssignees] = useState<ActivityAssignees>(()   => adminStore.getActivityAssignees());
  const [pctOverrides,      setPctOverrides]      = useState<Record<string,number>>(()=> adminStore.getPlanPcts());
  const [pctHistorial,      setPctHistorial]      = useState<CambioPct[]>(()=> adminStore.getPctHistorial());
  const [activityJiras,     setActivityJiras]     = useState<Record<string,string>>(()=> adminStore.getActivityJiras());
  const [activityDoneDates, setActivityDoneDates] = useState<Record<string,string>>(()=> adminStore.getActivityDoneDates());
  const [issues,            setIssues]            = useState<PlanIssue[]>(() => adminStore.getPlanIssues());
  // Hilos de correo: viven aparte de los issues porque no son un problema del
  // plan, son una conversación con el banco que puede acabar en uno.
  const [mailHilos,         setMailHilos]         = useState<MailHilo[]>(() => adminStore.getMailHilos());
  // Reactividad: cuando el sondeo trae un cambio del servidor, se vuelve a
  // leer del almacén. Hasta ahora estas instantáneas se tomaban solo al montar,
  // así que lo que editaba otra persona no existía aquí hasta recargar la
  // página — revisar el plan en una videollamada era dictar los cambios en voz
  // alta y pedir F5. Se escucha `onRemoteChange` y no `onChange` a propósito:
  // aquel se dispara también con cada escritura propia y repintaría el plan
  // entero en cada tecla.
  useEffect(() => persist.onRemoteChange(() => {
    setEffectivePlans(buildEffectivePlans());
    setEtapaStates(adminStore.getEtapaStates());
    setHistorial(adminStore.getHistorial());
    setActivityAssignees(adminStore.getActivityAssignees());
    setPctOverrides(adminStore.getPlanPcts());
    setPctHistorial(adminStore.getPctHistorial());
    setActivityJiras(adminStore.getActivityJiras());
    setActivityDoneDates(adminStore.getActivityDoneDates());
    setIssues(adminStore.getPlanIssues());
    setMailHilos(adminStore.getMailHilos());
  }), []);

  const [hiloAbierto,       setHiloAbierto]       = useState<MailHilo | null>(null);
  const [hiloNuevo,         setHiloNuevo]         = useState<PlanImpact[] | null>(null);
  function guardarHilo(h: MailHilo) {
    const next = mailHilos.some(x => x.id === h.id) ? mailHilos.map(x => (x.id === h.id ? h : x)) : [...mailHilos, h];
    setMailHilos(next);
    adminStore.saveMailHilos(next);
    setHiloAbierto(prev => (prev && prev.id === h.id ? h : prev));
  }
  // Cambios funcionales (vista Tareas) con impactos sobre el plan
  const changes = React.useMemo(() => adminStore.getBitacora().filter(c => (c.impacts?.length ?? 0) > 0), []);
  const outlines = React.useMemo(() => effectivePlans.map(p => ({ planKey: p.planKey, projectId: p.projectId, cronoId: p.cronoId, cronoName: p.cronoName,
    entregables: p.entregables.map(e => ({ id: e.id, name: e.name, activities: e.activities.map(a => ({ name: a.name, startWeek: a.startWeek, endWeek: a.endWeek, etapas: a.etapas?.map(x => ({ id: x.id, label: x.label })) })) })) })) as PlanOutline[], [effectivePlans]);
  function handleIssuesChange(next: PlanIssue[]) { setIssues(next); adminStore.savePlanIssues(next); }
  const openIssuesOf = (planKey: string) => issues.filter(i => i.planKey === planKey && !i.endDate);
  const [selected,          setSelected]          = useState<string>(() => {
    // Si vienen de Estimaciones con un proyecto recién generado, auto-seleccionarlo
    const lastGen = localStorage.getItem('timia_last_plan_project');
    if (lastGen) {
      localStorage.removeItem('timia_last_plan_project');
      return lastGen;
    }
    // Primer plan visible (los planes salen de Estimaciones)
    const plans = buildEffectivePlans().filter(p => canInProject(user, 'plan.view', p.projectId));
    return plans[0]?.planKey ?? '';
  });
  const [drawer,            setDrawer]            = useState<DrawerState | null>(null);
  // Las tarjetas del tablero: de ahí salen los comentarios que se ven al abrir
  // una tarea del diagrama. No son una copia — es la misma tarjeta.
  const [tareas,            setTareas]            = useState<KanbanTask[]>(() => adminStore.getKanbanTasks());
  // Vista consolidada del proyecto (solo aplica si tiene varios cronogramas)
  const [consolidado,       setConsolidado]       = useState<boolean>(false);
  // Vista de cuenta (todos los proyectos): por defecto para gerente de cuenta y PM
  const canAccount = !!user && (user.role === 'account_manager' || user.role === 'pm');
  const [accountView,       setAccountView]       = useState<boolean>(() => {
    const seg = window.location.pathname.split('/plan/')[1]?.split('/')[0];
    if (seg === 'cuenta') return true;
    if (seg) return false;
    return !!user && user.role === 'account_manager';
  });
  // Renombrar desde la lista lateral: ahí se ve el nombre mal mucho antes que
  // en la cabecera, y era el único sitio donde no se podía corregir.
  const [renombrandoLateral, setRenombrandoLateral] = useState<string | null>(null);
  const [renombradosLateral, setRenombradosLateral] = useState<Record<string, string>>({});
  const [exportingPptx,     setExportingPptx]     = useState(false);
  const [exportingPdf,      setExportingPdf]      = useState(false);
  const [exportError,       setExportError]       = useState<string>('');
  // inFlow: true cuando venimos del wizard (paso 3/3)
  const [inFlow, setInFlow] = useState<boolean>(
    () => localStorage.getItem('timia_setup_flow') === '3'
  );

  // Limpiar error de exportación al cambiar de proyecto (debe ir después de selected y setExportError)
  useEffect(() => { setExportError(''); }, [selected]);

  // ── Auto-limpiar el flag del wizard al montar ────────────────────────────────
  // El stepper/banner se muestra una sola vez (sesión actual).
  // Al recargar, timia_setup_flow ya no existe → inFlow = false.
  useEffect(() => {
    if (localStorage.getItem('timia_setup_flow') === '3') {
      localStorage.removeItem('timia_setup_flow');
    }
  }, []);

  // El plan activo (selected = planKey). Si el planKey ya no existe o no es visible, cae al primero visible.
  const plan = visiblePlans.find(p => p.planKey === selected)
    ?? visiblePlans.find(p => p.projectId === splitPlanKey(selected).projectId)
    ?? visiblePlans[0];
  // Permisos con el rol efectivo en el proyecto del plan activo
  const canMark = !!user && !!plan && canInProject(user, 'plan.edit_progress', plan.projectId);
  const canIssues = !!user && !!plan && canInProject(user, 'plan.manage_issues', plan.projectId);
  // URL refleja el proyecto/cuenta seleccionado (enlaces compartibles): /plan/MIGBD · /plan/cuenta
  useEffect(() => {
    if (!window.location.pathname.includes('/plan')) return;
    const base = window.location.pathname.split('/plan')[0];
    const target = accountView ? `${base}/plan/cuenta` : (plan ? `${base}/plan/${encodeURIComponent(plan.projectId)}` : `${base}/plan`);
    if (window.location.pathname !== target) window.history.replaceState(window.history.state, '', target);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountView, plan?.projectId]);

  // Cronogramas del proyecto activo (principal + adicionales) — para tabs y consolidado
  const projectPlans = plan ? effectivePlans.filter(p => p.projectId === plan.projectId) : [];

  // % real / esperado ponderado por actividades sobre uno o varios cronogramas (modelo del Excel:
  // cada actividad pesa igual sin importar el cronograma al que pertenece).
  function aggregatePlans(plans: WorkPlan[]): { real: number; exp: number; nActs: number } {
    let sumReal = 0, sumExp = 0, n = 0, nPlanes = 0;
    plans.forEach(p => {
      let nP = 0;
      p.entregables.forEach(e => e.activities.forEach((a, i) => {
        sumReal += getActivityPct(p.planKey, e.id, i, a); n++; nP++;
      }));
      // El esperado es del plan entero —por casillas e interpolado al día—, no
      // la suma de un esperado por actividad: al consolidar varios cronogramas
      // se promedian esos esperados, cada uno ya consolidado sobre el suyo.
      if (nP) { sumExp += esperadoPlan(p, (eid, i, a) => getActivityPct(p.planKey, eid, i, a), holidays, issues, changes); nPlanes++; }
    });
    if (n === 0) {
      // Sin actividades: promedio de pctReal/pctExp estáticos de entregables
      const ents = plans.flatMap(p => p.entregables);
      if (!ents.length) return { real: 0, exp: 0, nActs: 0 };
      return { real: ents.reduce((s,e)=>s+e.pctReal,0)/ents.length, exp: ents.reduce((s,e)=>s+e.pctExp,0)/ents.length, nActs: 0 };
    }
    return { real: sumReal / n, exp: nPlanes ? sumExp / nPlanes : 0, nActs: n };
  }

  // ── Effective pct: fallback to act.pct if no etapa states set yet ──────────
  // NOTA: el primer parámetro es el planKey del cronograma (projectId para el principal).
  /** % que suman las subtareas marcadas. null si la actividad no tiene o nadie las ha tocado. */
  function pctDeEtapas(projectId: string, entregableId: string, actIdx: number, act: PlanActivity): number | null {
    if (!act.etapas?.length) return null;
    const clave = (id: string) => `${projectId}__${entregableId}__${actIdx}__${id}`;
    if (!act.etapas.some(e => etapaStates[clave(e.id)] !== undefined)) return null;
    return Math.min(100, act.etapas.reduce((sum, e) => sum + (etapaStates[clave(e.id)]?.done ? e.peso : 0), 0));
  }

  /** Avance de una actividad.
   *  El % puesto a mano manda sobre el que calculan las subtareas: la suma de pesos
   *  es una guía, no una camisa de fuerza, y el líder necesita poder ajustarla sin
   *  tener que inventar marcas en las subtareas para llegar a la cifra real.
   *  Borrando el valor manual se vuelve al cálculo automático. */
  function getActivityPct(projectId: string, entregableId: string, actIdx: number, act: PlanActivity): number {
    const k = `${projectId}-${entregableId}-${actIdx}`;
    if (pctOverrides[k] !== undefined) return pctOverrides[k];
    const deEtapas = pctDeEtapas(projectId, entregableId, actIdx, act);
    return deEtapas !== null ? deEtapas : act.pct;
  }

  /** ¿El % de esta actividad está puesto a mano? */
  function esPctManual(projectId: string, entregableId: string, actIdx: number): boolean {
    return pctOverrides[`${projectId}-${entregableId}-${actIdx}`] !== undefined;
  }

  /**
   * Deja constancia de un movimiento de %. Es lo que permite volver a sacar la
   * foto de una fecha pasada: sin esto el plan solo sabe cómo está hoy.
   */
  function anotarCambio(clave: string, de: number | undefined, a: number | undefined) {
    if (de === a) return;
    const h = [...pctHistorial, nuevoCambio(clave, selected, de, a, user?.name ?? 'alguien')];
    setPctHistorial(h); adminStore.savePctHistorial(h);
  }

  /** Quita el valor manual y devuelve la actividad al cálculo de sus subtareas. */
  function quitarPctManual(entregableId: string, actIdx: number) {
    const k = `${selected}-${entregableId}-${actIdx}`;
    const next = { ...pctOverrides }; delete next[k];
    setPctOverrides(next); adminStore.savePlanPcts(next);
    anotarCambio(k, pctOverrides[k], undefined);
  }

  function setActivityPctManual(entregableId: string, actIdx: number, pct: number) {
    const k = `${selected}-${entregableId}-${actIdx}`;
    const next = { ...pctOverrides, [k]: pct };
    setPctOverrides(next); adminStore.savePlanPcts(next);
    anotarCambio(k, pctOverrides[k], pct);
    const doneKey = `${selected}-${entregableId}-${actIdx}`;
    const nextDone = { ...activityDoneDates };
    if (pct >= 100) {
      if (!nextDone[doneKey]) nextDone[doneKey] = new Date().toISOString();
    } else {
      delete nextDone[doneKey];
    }
    setActivityDoneDates(nextDone);
    adminStore.saveActivityDoneDates(nextDone);
  }

  function handleEtapaToggle(etapaId: string) {
    if (!user || !drawer) return;
    const { projectId, entregableId, actIdx, act } = drawer;
    const k = `${projectId}__${entregableId}__${actIdx}__${etapaId}`;
    const newDone = !(etapaStates[k]?.done ?? false);
    const nextEtapaStates: EtapaStates = { ...etapaStates, [k]: newDone
      ? { done: true, doneBy: user.name, doneAt: new Date().toISOString() }
      : { done: false, doneBy: '', doneAt: '' } };
    const newActPct = Math.min(100, (act.etapas ?? []).reduce((sum, e) => {
      const ek = `${projectId}__${entregableId}__${actIdx}__${e.id}`;
      const isDone = e.id === etapaId ? newDone : (nextEtapaStates[ek]?.done ?? false);
      return sum + (isDone ? e.peso : 0);
    }, 0));
    const pctKey = `${projectId}-${entregableId}-${actIdx}`;
    const nextPctOverrides = { ...pctOverrides, [pctKey]: newActPct };
    const etapa = (act.etapas ?? []).find(e => e.id === etapaId);
    const histEntry: PlanHistorialEntry = {
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      projectId, entregableId, actIdx, etapaLabel: etapa?.label ?? etapaId,
      action: newDone ? 'checked' : 'unchecked',
      userName: user.name, userInitials: user.initials, userColor: user.avatarColor,
      timestamp: new Date().toISOString(),
    };
    const nextHistorial = [histEntry, ...historial];
    const doneKey2 = `${projectId}-${entregableId}-${actIdx}`;
    const nextDone2 = { ...activityDoneDates };
    if (newActPct >= 100) {
      if (!nextDone2[doneKey2]) nextDone2[doneKey2] = new Date().toISOString();
    } else {
      delete nextDone2[doneKey2];
    }
    setActivityDoneDates(nextDone2);
    setEtapaStates(nextEtapaStates); setPctOverrides(nextPctOverrides); setHistorial(nextHistorial);
    adminStore.saveEtapaStates(nextEtapaStates); adminStore.savePlanPcts(nextPctOverrides); adminStore.saveHistorial(nextHistorial); adminStore.saveActivityDoneDates(nextDone2);
    // Marcar una etapa también mueve el % de la actividad: al historial va igual
    // que si lo hubieran escrito a mano, o la foto del día saldría incompleta.
    if (pctOverrides[pctKey] !== newActPct) {
      const h = [...pctHistorial, nuevoCambio(pctKey, projectId, pctOverrides[pctKey], newActPct, user.name)];
      setPctHistorial(h); adminStore.savePctHistorial(h);
    }
  }

  /** La tarjeta del tablero vinculada a la actividad abierta, si existe. */
  function tarjetaDelDrawer(lista = tareas): KanbanTask | undefined {
    if (!drawer) return undefined;
    const { projectId: planKey, entregableId, actIdx } = drawer;
    const { projectId, cronoId } = splitPlanKey(planKey);
    return lista.find(t => t.projectId === projectId && (t.cronoId ?? undefined) === cronoId
                        && t.entregableId === entregableId && t.actIdx === actIdx);
  }

  /**
   * Deja un comentario en la tarjeta de la actividad abierta.
   *
   * Si todavía no hay tarjeta —la actividad no se ha asignado a nadie— se crea
   * aquí: un comentario sin dónde vivir se perdería, y la tarjeta que nace así
   * es la misma que habría creado el tablero.
   */
  function comentarActividad(texto: string) {
    if (!drawer || !user) return;
    const { projectId: planKey, entregableId, actIdx } = drawer;
    const c: KanbanComment = {
      id: `c-${Date.now()}`,
      userId: user.id ?? '',
      userName: user.name,
      userInitials: user.initials ?? user.name.slice(0, 2).toUpperCase(),
      userColor: user.avatarColor ?? '#64748b',
      text: texto,
      date: new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }),
    };
    const actual = tarjetaDelDrawer();
    let next: KanbanTask[];
    if (actual) {
      next = tareas.map(t => t.id === actual.id ? { ...t, comments: [c, ...(t.comments ?? [])] } : t);
    } else {
      const meta = metaDelDrawer();
      if (!meta) return;
      const nueva = tarjetaDesdeActividad(planKey, entregableId, actIdx,
                                          activityAssignees[`${planKey}__${entregableId}__${actIdx}`] ?? [],
                                          meta, holidays);
      next = [...tareas, { ...nueva, comments: [c] }];
    }
    setTareas(next);
    adminStore.saveKanbanTasks(next);
  }

  /** Datos de la actividad del drawer que la tarjeta del tablero necesita. */
  function metaDelDrawer(): MetaActividad | undefined {
    if (!drawer) return undefined;
    const { projectId: planKey, entregableId, actIdx, act } = drawer;
    const plan = effectivePlans.find(p => p.planKey === planKey);
    const ent  = plan?.entregables.find(e => e.id === entregableId);
    return {
      titulo: act.name,
      entregableName: ent?.name,
      startWeek: act.startWeek, endWeek: act.endWeek,
      planStartDate: plan?.startDate,
      jiraId: activityJiras[`${planKey}__${entregableId}__${actIdx}`],
    };
  }

  /** Guarda los asignados y deja la tarjeta del tablero en línea con ellos. */
  function guardarAsignados(newIds: string[]) {
    if (!drawer) return;
    const { projectId: planKey, entregableId, actIdx } = drawer;
    const k = `${planKey}__${entregableId}__${actIdx}`;
    const next = { ...activityAssignees, [k]: newIds };
    setActivityAssignees(next);
    adminStore.saveActivityAssignees(next);
    // El tablero es donde el asignado ve su trabajo: si no existe la tarjeta, se crea.
    sincronizarAsignados(planKey, entregableId, actIdx, newIds, metaDelDrawer(), holidays);
  }

  function handleAssigneeAdd(userId: string) {
    if (!drawer) return;
    const current = activityAssignees[`${drawer.projectId}__${drawer.entregableId}__${drawer.actIdx}`] ?? [];
    if (current.includes(userId)) return;
    guardarAsignados([...current, userId]);
  }

  function handleAssigneeRemove(userId: string) {
    if (!drawer) return;
    const current = activityAssignees[`${drawer.projectId}__${drawer.entregableId}__${drawer.actIdx}`] ?? [];
    guardarAsignados(current.filter(id => id !== userId));
  }

  async function handleExportPptx() {
    if (!plan) return;
    setExportingPptx(true);
    setExportError('');
    // screenshots indexed by entregable index (sparse — empty string = use manual slide)
    const numEntregables = plan.entregables.length;
    const screenshots: string[] = new Array(numEntregables).fill('');
    try {
      const { default: html2canvas } = await import('html2canvas');
      const sectionEls = Array.from(document.querySelectorAll<HTMLElement>('[data-gantt-section]'));

      for (const el of sectionEls) {
        // The attribute value is the entregable index
        const sIdx = parseInt(el.getAttribute('data-gantt-section') ?? '-1', 10);
        if (sIdx < 0 || sIdx >= numEntregables) continue;
        try {
          // Temporarily expand overflow so the full Gantt is visible
          const saved: { el: HTMLElement; prop: string; val: string }[] = [];
          // Lo que la pantalla muestra y el reporte no debe llevar: la marca de
          // % manual y las etiquetas de fecha de finalizada. Se ocultan solo
          // durante la captura y se devuelven después, así la vista no cambia.
          el.querySelectorAll<HTMLElement>('[data-report-hide]').forEach(e => {
            saved.push({ el: e, prop: 'display', val: e.style.display ?? '' });
            e.style.display = 'none';
          });
          const expand = (e: HTMLElement, prop: string) => {
            saved.push({ el: e, prop, val: (e.style as Record<string,string>)[prop] ?? '' });
            (e.style as Record<string,string>)[prop] = 'visible';
          };
          expand(el, 'overflow');
          expand(el, 'overflowX');
          const innerTable = el.querySelector<HTMLElement>('[data-gantt-table]');
          if (innerTable) { expand(innerTable, 'overflow'); expand(innerTable, 'overflowX'); }
          // Reflow
          await new Promise<void>(r => setTimeout(r, 80));

          const canvas = await html2canvas(el, {
            scale: 1.5,
            backgroundColor: '#ffffff',
            useCORS: true,
            allowTaint: true,
            logging: false,
            width: el.scrollWidth,
            height: el.scrollHeight,
            windowWidth: el.scrollWidth + 100,
            onclone: (_doc: Document, clonedEl: HTMLElement) => {
              // html2canvas no captura 'background' en <tr> correctamente → forzar
              clonedEl.querySelectorAll<HTMLElement>('thead tr').forEach(tr => {
                tr.style.backgroundColor = '#881337';
              });
              clonedEl.querySelectorAll<HTMLElement>('thead th').forEach(th => {
                th.style.backgroundColor = '#881337';
                th.style.color = '#ffffff';
              });
            },
          });

          // Restore
          for (const { el: e, prop, val } of saved) { (e.style as Record<string,string>)[prop] = val; }

          if (canvas.width > 0 && canvas.height > 0) {
            screenshots[sIdx] = canvas.toDataURL('image/png');
          }
        } catch (screenshotErr) {
          console.warn(`html2canvas failed for section ${sIdx}:`, screenshotErr);
          // screenshots[sIdx] stays '' → exportPlanPPTX uses manual table for this section
        }
      }

      await exportPlanPPTX(plan, (eid,ai,a) => getActivityPct(plan.planKey,eid,ai,a), screenshots, issues, changes);
    } catch (err) {
      console.error('PPTX export error:', err);
      const msg = (err instanceof Error) ? err.message : String(err);
      setExportError(`Error al generar PPTX: ${msg}`);
    } finally {
      setExportingPptx(false);
    }
  }

  // ── PDF Export — jsPDF programático (sin html2canvas, 100% fiable) ──────────
  async function handleExportPdf() {
    if (!plan) return;
    setExportingPdf(true);
    setExportError('');
    try {
      const { default: jsPDF } = await (import('jspdf') as Promise<{ default: any }>);

      // ── Constantes de layout ──────────────────────────────────────────────
      const PW = 297, PH = 210;                          // A4 landscape mm
      const ML = 14, MR = 14;                           // márgenes laterales
      const CW = PW - ML - MR;                          // 269mm ancho útil
      const NAME_COL = 90, PCT_COL = 11;
      // Las semanas del PDF son las del plan; con 13 fijas un cronograma de 5
      // semanas salía con 8 columnas vacías.
      const SEMANAS = weeksOf(plan);
      const WKS_PDF = weekColsFor(plan, new Set(adminStore.getHolidays().map(h => h.date)), SEMANAS);
      const WEEK_COL = (CW - NAME_COL - PCT_COL) / SEMANAS;
      const HDR_H = 28, TBL_HDR_H = 8, ROW_H = 7.5;

      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const dateStr = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

      const ENT_COLORS = ['#9f1239','#0369a1','#0d9488','#7c3aed','#b45309','#059669'];

      // ── PORTADA ───────────────────────────────────────────────────────────
      pdf.setFillColor(26, 26, 46);
      pdf.rect(0, 0, PW, PH, 'F');
      // barra roja izquierda
      pdf.setFillColor(220, 38, 38);
      pdf.rect(0, 0, 5, PH, 'F');
      // logo box
      pdf.roundedRect(ML + 3, 18, 12, 12, 2, 2, 'F');
      pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
      pdf.text('T', ML + 9.5, 26.5, { align: 'center' });
      // tagline
      pdf.setFontSize(7.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(148, 163, 184);
      pdf.text('TIMIA Hub  ·  Gobierno del Dato', ML + 19, 26);
      // subtítulo
      pdf.setFontSize(10); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(148, 163, 184);
      pdf.text('Plan de Trabajo', ML + 3, 50);
      // nombre proyecto grande
      pdf.setFontSize(42); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
      pdf.text(planLabel(plan), ML + 3, 80);
      // info
      pdf.setFontSize(8.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(148, 163, 184);
      pdf.text(dateStr, ML + 3, 94);
      const respPdf = responsablesDe(plan.projectId, plan);
      pdf.text(`Resp. TIMIA: ${respPdf.respTimia}`, ML + 3, 103);
      if (respPdf.respBBVA && !respPdf.respBBVA.includes('Credicorp')) {
        const bbvaLines: string[] = pdf.splitTextToSize(`Resp. BBVA: ${respPdf.respBBVA}`, CW - 90);
        bbvaLines.slice(0, 2).forEach((l: string, i: number) => pdf.text(l, ML + 3, 112 + i * 7));
      }
      // barra progreso global
      const totalPct = plan.entregables.reduce((s, e) => {
        const p = e.activities.length
          ? e.activities.reduce((ss, a, i) => ss + getActivityPct(plan.planKey, e.id, i, a), 0) / e.activities.length
          : e.pctReal;
        return s + p;
      }, 0) / plan.entregables.length;
      pdf.setFillColor(42, 42, 70);
      pdf.roundedRect(ML + 3, 130, 100, 4, 1, 1, 'F');
      pdf.setFillColor(220, 38, 38);
      pdf.roundedRect(ML + 3, 130, Math.max(2, 100 * Math.min(totalPct, 100) / 100), 4, 1, 1, 'F');
      pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(220, 38, 38);
      pdf.text(`${totalPct.toFixed(1)}% completado`, ML + 3, 140);

      // tarjetas de entregables (columna derecha)
      let cardX = PW - MR - 88, cardY = 18;
      pdf.setFontSize(5.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(148, 163, 184);
      pdf.text('ENTREGABLES', cardX, cardY - 3);
      plan.entregables.forEach((e, i) => {
        const [er, eg, eb] = hexToRgb(ENT_COLORS[i % ENT_COLORS.length]);
        const ePct = e.activities.length
          ? e.activities.reduce((s, a, ai) => s + getActivityPct(plan.planKey, e.id, ai, a), 0) / e.activities.length
          : e.pctReal;
        const cH = 22;
        pdf.setFillColor(Math.min(255, er * 0.15 + 32), Math.min(255, eg * 0.1 + 30), Math.min(255, eb * 0.1 + 50));
        pdf.roundedRect(cardX, cardY, 85, cH, 2, 2, 'F');
        pdf.setFillColor(er, eg, eb);
        pdf.rect(cardX, cardY, 3, cH, 'F');
        const nameLines: string[] = pdf.splitTextToSize(e.name, 60);
        pdf.setFontSize(6); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(er, eg, eb);
        pdf.text(nameLines[0], cardX + 6, cardY + 7);
        if (nameLines.length > 1) { pdf.setFontSize(5); pdf.text(nameLines[1], cardX + 6, cardY + 11.5); }
        pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
        pdf.text(`${ePct.toFixed(0)}%`, cardX + 82, cardY + 13, { align: 'right' });
        // mini progress bar
        pdf.setFillColor(42, 42, 70);
        pdf.roundedRect(cardX + 5, cardY + cH - 5, 60, 2.5, 1, 1, 'F');
        pdf.setFillColor(er, eg, eb);
        pdf.roundedRect(cardX + 5, cardY + cH - 5, Math.max(1, 60 * Math.min(ePct, 100) / 100), 2.5, 1, 1, 'F');
        cardY += cH + 3;
      });

      // footer portada
      pdf.setFontSize(6); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(74, 85, 104);
      pdf.text(`Generado con Timia Hub  ·  ${dateStr}`, PW / 2, PH - 6, { align: 'center' });

      // ── PÁGINAS POR ENTREGABLE ────────────────────────────────────────────
      plan.entregables.forEach((ent, ei) => {
        pdf.addPage([297, 210], 'landscape');
        const [er, eg, eb] = hexToRgb(ENT_COLORS[ei % ENT_COLORS.length]);

        // cabecera de página
        pdf.setFillColor(26, 26, 46);
        pdf.rect(0, 0, PW, HDR_H, 'F');
        pdf.setFillColor(er, eg, eb);
        pdf.rect(0, 0, 5, HDR_H, 'F');

        pdf.setFontSize(6); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(148, 163, 184);
        pdf.text(`TIMIA  ·  Plan de Trabajo  ·  ${plan.projectId}`, ML + 3, 9);
        const entLines: string[] = pdf.splitTextToSize(ent.name, CW - 90);
        pdf.setFontSize(11); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
        pdf.text(entLines[0], ML + 3, 21);

        // estadísticas (derecha)
        const ePct = ent.activities.length
          ? ent.activities.reduce((s, a, ai) => s + getActivityPct(plan.planKey, ent.id, ai, a), 0) / ent.activities.length
          : ent.pctReal;
        const dif = ePct - ent.pctExp;
        const difClr: [number, number, number] = dif >= 0 ? [34, 197, 94] : dif < -5 ? [220, 38, 38] : [245, 158, 11];
        let sx = PW - MR;
        for (const { label, val, clr } of [
          { label: 'DIF.', val: difTexto(dif), clr: difClr },
          { label: 'ESP.',  val: `${ent.pctExp.toFixed(1)}%`, clr: [180, 190, 210] as [number, number, number] },
          { label: 'REAL', val: `${ePct.toFixed(1)}%`, clr: [255, 255, 255] as [number, number, number] },
        ]) {
          const bw = 34;
          sx -= bw + 3;
          pdf.setFillColor(42, 42, 70);
          pdf.roundedRect(sx, 3, bw, HDR_H - 5, 2, 2, 'F');
          pdf.setFontSize(4.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(...clr);
          pdf.text(label, sx + bw / 2, 9, { align: 'center' });
          pdf.setFontSize(9.5); pdf.setFont('helvetica', 'bold');
          pdf.text(val, sx + bw / 2, 20, { align: 'center' });
        }

        // ── TABLA GANTT ───────────────────────────────────────────────────
        const tY = HDR_H + 2;

        // fila cabecera (crimson)
        pdf.setFillColor(136, 19, 55);
        pdf.rect(ML, tY, CW, TBL_HDR_H, 'F');
        pdf.setFontSize(5.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
        pdf.text('Actividades / Avance', ML + 2, tY + 5.5);
        pdf.text('%', ML + NAME_COL + PCT_COL / 2, tY + 5.5, { align: 'center' });

        WKS_PDF.forEach((w, wi) => {
          const wx = ML + NAME_COL + PCT_COL + wi * WEEK_COL;
          pdf.setDrawColor(255, 255, 255); pdf.setLineWidth(0.2);
          pdf.line(wx, tY, wx, tY + TBL_HDR_H);
          pdf.setFontSize(5.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(255, 255, 255);
          pdf.text(w.l, wx + WEEK_COL / 2, tY + 4, { align: 'center' });
          pdf.setFontSize(4); pdf.setTextColor(252, 231, 243);
          pdf.text(w.d, wx + WEEK_COL / 2, tY + 7.2, { align: 'center' });
        });

        // filas de actividades
        ent.activities.forEach((act, ai) => {
          const ry = tY + TBL_HDR_H + ai * ROW_H;
          const rowPct = getActivityPct(plan.planKey, ent.id, ai, act);

          // fondo alternado
          pdf.setFillColor(ai % 2 === 0 ? 255 : 249, ai % 2 === 0 ? 255 : 250, ai % 2 === 0 ? 255 : 252);
          pdf.rect(ML, ry, CW, ROW_H, 'F');

          // nombre actividad
          const nameLines2: string[] = pdf.splitTextToSize(act.name, NAME_COL - 5);
          pdf.setFontSize(5.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(55, 65, 81);
          pdf.text(nameLines2[0], ML + 2, ry + 4.5);
          if (nameLines2.length > 1) {
            pdf.setFontSize(4.5); pdf.setTextColor(100, 116, 139);
            pdf.text(nameLines2[1], ML + 2, ry + 7.2);
          }
          // badge BBVA
          if (act.bbva) {
            pdf.setFillColor(219, 234, 254);
            pdf.roundedRect(ML + 2, ry + ROW_H - 3.2, 12, 2.4, 0.5, 0.5, 'F');
            pdf.setFontSize(3.8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(37, 99, 235);
            pdf.text('BBVA', ML + 8, ry + ROW_H - 1.4, { align: 'center' });
          }

          // % con color semáforo
          const pctClr: [number, number, number] = rowPct >= act.pctExp ? [34, 197, 94]
            : rowPct >= act.pctExp * 0.75 ? [245, 158, 11] : [220, 38, 38];
          pdf.setFontSize(6.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(...pctClr);
          pdf.text(`${rowPct.toFixed(0)}%`, ML + NAME_COL + PCT_COL / 2, ry + 5.2, { align: 'center' });

          // barras Gantt por semana
          for (let wi = 0; wi < SEMANAS; wi++) {
            const wx = ML + NAME_COL + PCT_COL + wi * WEEK_COL;
            pdf.setDrawColor(226, 232, 240); pdf.setLineWidth(0.12);
            pdf.line(wx, ry, wx, ry + ROW_H);

            const planStart = act.startWeek - 1, planEnd = act.endWeek;
            const totalSpan = planEnd - planStart;
            const execEnd = planStart + (rowPct / 100) * totalSpan;
            const planOverlap = Math.max(0, Math.min(planEnd, wi + 1) - Math.max(planStart, wi));
            if (planOverlap === 0) continue;
            const execOverlap = Math.max(0, Math.min(execEnd, wi + 1) - Math.max(planStart, wi));
            const execFrac = Math.min(1, execOverlap / planOverlap);

            const bH = 3.5, bY = ry + (ROW_H - bH) / 2;
            const bX = wx + 0.8, bW = WEEK_COL - 1.6;
            // fondo plan (teal claro)
            pdf.setFillColor(204, 236, 234);
            pdf.roundedRect(bX, bY, bW, bH, 0.8, 0.8, 'F');
            // ejecución (teal sólido)
            if (execFrac > 0.01) {
              pdf.setFillColor(13, 148, 136);
              pdf.roundedRect(bX, bY, Math.max(0.5, bW * execFrac), bH, 0.8, 0.8, 'F');
            }
          }

          // borde inferior fila
          pdf.setDrawColor(241, 245, 249); pdf.setLineWidth(0.2);
          pdf.line(ML, ry + ROW_H, ML + CW, ry + ROW_H);
        });

        const tableH = TBL_HDR_H + ent.activities.length * ROW_H;
        // borde exterior tabla
        pdf.setDrawColor(226, 232, 240); pdf.setLineWidth(0.3);
        pdf.rect(ML, tY, CW, tableH, 'S');
        // divisores columnas
        pdf.setLineWidth(0.2);
        pdf.line(ML + NAME_COL, tY, ML + NAME_COL, tY + tableH);
        pdf.line(ML + NAME_COL + PCT_COL, tY, ML + NAME_COL + PCT_COL, tY + tableH);

        // leyenda semáforo debajo de tabla
        const legY = tY + tableH + 4;
        [
          { clr: [34,197,94] as [number,number,number], label: 'En tiempo' },
          { clr: [245,158,11] as [number,number,number], label: 'Con demora leve' },
          { clr: [220,38,38] as [number,number,number], label: 'Atrasado' },
        ].forEach(({ clr, label }, i) => {
          const lx = ML + i * 40;
          pdf.setFillColor(...clr); pdf.circle(lx + 2, legY + 1.5, 1.5, 'F');
          pdf.setFontSize(5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(100, 116, 139);
          pdf.text(label, lx + 5, legY + 2.5);
        });

        // pie de página
        pdf.setFontSize(5.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(148, 163, 184);
        pdf.text(`Plan de Trabajo  ·  ${plan.projectId}  ·  Timia Hub`, PW - MR, PH - 5, { align: 'right' });
        pdf.text(`Pág. ${ei + 2} / ${plan.entregables.length + 1}`, ML, PH - 5);
      });

      pdf.save(`Plan_${plan.planKey.replace('::','_')}_${new Date().toISOString().slice(0,10)}.pdf`);
    } catch (err) {
      console.error('PDF export error:', err);
      const msg = (err instanceof Error) ? err.message : String(err);
      setExportError(`Error al generar PDF: ${msg}`);
    } finally {
      setExportingPdf(false);
    }
  }

  // ── Imprimir como PDF — ventana limpia (window.open) ─────────────────────────
  function handlePrint() {
    const printEl = document.getElementById('timia-plan-print');
    if (!printEl) { alert('No se encontró el contenido del plan.'); return; }

    // Clonar el nodo con todos sus estilos inline
    const clone = printEl.cloneNode(true) as HTMLElement;

    // Quitar elementos marcados como data-print-hide dentro del clon
    clone.querySelectorAll<HTMLElement>('[data-print-hide]').forEach(el => el.remove());
    // Ocultar botones que no sean parte del Gantt (Imprimir, Configurar, etc.)
    clone.querySelectorAll<HTMLButtonElement>('button').forEach(btn => {
      if (!btn.closest('[data-gantt-section]')) btn.style.display = 'none';
    });

    const projectLabel = plan?.projectId ?? 'Timia';
    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Plan de Trabajo · ${projectLabel}</title>
  <style>
    @page { size: A3 landscape; margin: 10mm 12mm; }

    *, *::before, *::after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      box-sizing: border-box;
    }

    html, body {
      margin: 0; padding: 0;
      width: 100%; height: auto;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 12px;
      color: #111;
    }

    /* El contenedor del plan ocupa todo el ancho — sin padres que restrinjan */
    #timia-plan-print {
      display: block;
      width: 100%;
    }

    /* ── Secciones Gantt ─────────────────────────────────────────────── */
    [data-gantt-section] {
      margin-bottom: 20px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    [data-gantt-section]:first-of-type { page-break-before: avoid; }
    [data-gantt-section] + [data-gantt-section] { page-break-before: always; }

    /* ── Tablas full width ───────────────────────────────────────────── */
    [data-gantt-table] {
      overflow: visible;
      width: 100%;
    }
    [data-gantt-table] table {
      width: 100%;
      min-width: unset !important;
      table-layout: fixed;
      border-collapse: collapse;
    }

    /* ── Tipografía ─────────────────────────────────────────────────── */
    [data-gantt-section] td,
    [data-gantt-section] th { font-size: 10pt; }
    [data-gantt-section] h4  { font-size: 13pt; }

    /* ── Ocultar botones y controles interactivos ───────────────────── */
    button { display: none !important; }
  </style>
</head>
<body>
  ${clone.outerHTML}
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1400,height=900');
    if (!win) {
      alert('Activa las ventanas emergentes para este sitio y vuelve a intentarlo.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();

    // Dar tiempo a que cargue el DOM antes de imprimir
    setTimeout(() => {
      win.focus();
      win.print();
      win.addEventListener('afterprint', () => win.close(), { once: true });
    }, 300);
  }

  function handleJiraSave(jiraId: string) {
    if (!drawer) return;
    const k = `${drawer.projectId}__${drawer.entregableId}__${drawer.actIdx}`;
    const next = { ...activityJiras };
    if (jiraId) next[k] = jiraId; else delete next[k];
    setActivityJiras(next); adminStore.saveActivityJiras(next);
  }

  function getDoneDateLabel(projectId: string, entregableId: string, actIdx: number): string | undefined {
    const k = `${projectId}-${entregableId}-${actIdx}`;
    const iso = activityDoneDates[k];
    if (!iso) return undefined;
    const d = new Date(iso);
    return `finalizada ${d.getDate()} ${d.toLocaleDateString('es-CO', { month: 'short' })}`;
  }

  function getDoneDateISO(projectId: string, entregableId: string, actIdx: number): string | undefined {
    return activityDoneDates[`${projectId}-${entregableId}-${actIdx}`];
  }

  /** Corrige a mano la fecha de finalizada. Se guarda al mediodía local: con la
   *  medianoche, el ISO cae en el día anterior según la zona y la fila mostraba
   *  un día menos. Vacío quita la fecha. */
  function setDoneDate(projectId: string, entregableId: string, actIdx: number, ymd: string | undefined) {
    const k = `${projectId}-${entregableId}-${actIdx}`;
    const next = { ...activityDoneDates };
    if (ymd) next[k] = new Date(`${ymd}T12:00:00`).toISOString(); else delete next[k];
    setActivityDoneDates(next);
    adminStore.saveActivityDoneDates(next);
  }

  // All active users for the search (not project-filtered — 100+ employees)
  const allUsers: AdminUser[] = adminStore.getUsers().filter(u => u.active);

  // Set de festivos para cálculo de días hábiles (cargado una vez por render)
  const holidays = React.useMemo(() => {
    const hols = adminStore.getHolidays();
    return new Set(hols.map(h => h.date));
  }, []);

  const drawerKey         = drawer ? `${drawer.projectId}__${drawer.entregableId}__${drawer.actIdx}` : '';
  const drawerAssigneeIds = drawer ? (activityAssignees[drawerKey] ?? []) : [];
  const drawerEffectivePct = drawer ? getActivityPct(drawer.projectId, drawer.entregableId, drawer.actIdx, drawer.act) : 0;

  return (
    <div id="timia-plan-root">
      {/* ── Flow stepper (paso 3/3 — solo si venimos del wizard) ─────────── */}
      {inFlow && (
        <div data-print-hide style={{ marginBottom: 20 }}>
          <FlowStepper current={3} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: '#f0fdf4', border: '0.5px solid #86efac', borderRadius: 10, marginTop: -12 }}>
            <CheckCircle size={14} color="#15803d"/>
            <p style={{ margin: 0, fontSize: 11, color: '#15803d', fontWeight: 600 }}>
              ¡Plan generado! Revisa el Gantt y marca el avance de cada actividad.
            </p>
            {onGoEstimaciones && (
              <button
                onClick={() => {
                  localStorage.removeItem('timia_setup_flow');
                  setInFlow(false);
                  onGoEstimaciones();
                }}
                style={{ marginLeft: 'auto', fontSize: 10, padding: '4px 10px', border: '0.5px solid #86efac', borderRadius: 6, background: '#fff', color: '#15803d', cursor: 'pointer', fontWeight: 500, flexShrink: 0 }}
              >
                ← Ajustar estimación
              </button>
            )}
          </div>
        </div>
      )}

    <div style={{ display: 'flex', gap: 14 }}>
      {/* Sidebar — hidden on print */}
      <div id="timia-plan-sidebar" data-print-hide style={{ width: 128, flexShrink: 0 }}>
        {canAccount && (
          <button onClick={() => setAccountView(true)} style={{ display:'flex', alignItems:'center', gap:6, padding:'7px 10px', marginBottom:10, width:'100%', background: accountView ? '#fef2f2' : '#fff', border: accountView ? '0.5px solid #fecaca' : '0.5px solid #e2e8f0', borderRadius:8, cursor:'pointer', textAlign:'left' }}>
            <LayoutList size={12} color="#dc2626"/>
            <span style={{ fontSize:11, fontWeight: accountView ? 700 : 500, color: accountView ? '#dc2626' : '#374151' }}>Vista cuenta</span>
          </button>
        )}
        <p style={{ margin:'0 0 8px', fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em', fontWeight:600 }}>Proyectos</p>
        <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
          {Array.from(new Set(visiblePlans.map(p => p.projectId))).map((pid: string) => {
            const group = visiblePlans.filter(p => p.projectId === pid);
            const proj=PROJECTS.find(pr=>pr.id===pid), color=proj?.color??'#64748b', isActive=!accountView && plan?.projectId===pid;
            // % consolidado ponderado por actividades (todos los cronogramas del proyecto)
            const agg = aggregatePlans(group);
            const overall = Math.round(agg.real);
            const hasBloq = group.some(p=>p.bloqueantes.length>0 || openIssuesOf(p.planKey).some(i=>i.type==='bloqueante'));
            const hasAlert = group.some(p=>p.alertas.length>0 || openIssuesOf(p.planKey).some(i=>i.type==='alerta'));
            // El nombre manda sobre el identificador, igual que en la cabecera:
            // en la lista se lee el nombre y el id queda al lado solo si difieren.
            const registro = adminStore.getProjects().find(pr => pr.id === pid);
            const nombre = renombradosLateral[pid] ?? registro?.name?.trim() ?? pid;
            const puedeRenombrarEste = puedeRenombrarProyecto(user, pid);
            return (
              // Contenedor en vez de un solo botón: el lápiz es otro botón y
              // un botón dentro de otro no es HTML válido.
              <div key={pid} style={{ display:'flex', alignItems:'center', gap:2, padding:'1px 2px', background:isActive?`${color}15`:'transparent', border:isActive?`0.5px solid ${color}50`:'0.5px solid transparent', borderRadius:8, transition:'all .12s' }}>
                <button onClick={()=>{ setSelected(group[0].planKey); setConsolidado(group.length>1); setAccountView(false); }} style={{ display:'flex', alignItems:'center', gap:6, padding:'6px 8px', background:'transparent', border:'none', borderRadius:7, cursor:'pointer', textAlign:'left', flex:1, minWidth:0 }}>
                  <div style={{ width:5, height:5, borderRadius:'50%', background:color, flexShrink:0 }}/>
                  <span style={{ fontSize:11, fontWeight:isActive?600:400, color:isActive?color:'#374151', flex:1, minWidth:0, overflowWrap:'anywhere' }}>
                    {nombre}
                    {nombre !== pid && <span style={{ marginLeft:4, fontSize:8, color:'#94a3b8', fontWeight:500 }}>{pid}</span>}
                    {group.length>1 && <span style={{ marginLeft:4, fontSize:8, color:'#94a3b8', fontWeight:500 }}>×{group.length}</span>}
                  </span>
                  {hasBloq
                    ? <span style={{ fontSize:9 }}>⛔</span>
                    : hasAlert
                      ? <span style={{ fontSize:9 }}>⚠</span>
                      : <span style={{ fontSize:9, color:'#94a3b8' }}>{overall}%</span>
                  }
                </button>
                {puedeRenombrarEste && registro && (
                  <BotonRenombrar onClick={() => setRenombrandoLateral(pid)}
                    titulo={`Renombrar ${nombre}`} size={11}/>
                )}
              </div>
            );
          })}
        </div>
        {renombrandoLateral && (() => {
          const registro = adminStore.getProjects().find(pr => pr.id === renombrandoLateral);
          if (!registro) return null;
          return <RenombrarProyecto proyecto={registro}
            onCerrar={() => setRenombrandoLateral(null)}
            onGuardado={nombre => setRenombradosLateral(previos => ({ ...previos, [registro.id]: nombre }))}/>;
        })()}
        <div style={{ marginTop:16, padding:'8px 10px', background:'#f8fafc', borderRadius:8, border:'0.5px solid #f1f5f9' }}>
          {[['⛔','Bloqueado'],['⚠','Con alertas'],['%','En tiempo'],['▨','Extensión Δ cambios'],['▧','Días perdidos ⛔']].map(([i,l])=>(
            <div key={l} style={{ display:'flex', alignItems:'center', gap:5, marginBottom:3 }}>
              <span style={{ fontSize:9 }}>{i}</span><span style={{ fontSize:9, color:'#64748b' }}>{l}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Plan detail */}
      <div id="timia-plan-print" style={{ flex:1, minWidth:0 }}>
        {accountView && canAccount ? (
          <AccountView summaries={getPlanSummaries().filter(s => visiblePlans.some(p => p.planKey === s.planKey))}
            projectIds={Array.from(new Set(visiblePlans.map(p => p.projectId)))}
            onOpenProject={pid => { const g = visiblePlans.filter(p => p.projectId === pid); if (g.length) { setSelected(g[0].planKey); setConsolidado(g.length > 1); setAccountView(false); } }}/>
        ) : plan ? (
          <>
            {/* Botones de exportar — se ocultan en print */}
            <div data-print-hide style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:6, marginBottom:10 }}>
              <div style={{ display:'flex', gap:8, flexWrap:'wrap', justifyContent:'flex-end' }}>
                {/* Estas dos construyen el archivo en código. La impresión del
                    navegador depende del motor de cada equipo y salía girada. */}
                <button onClick={handleExportPptx} disabled={exportingPptx}
                  style={{ display:'flex', alignItems:'center', gap:5, padding:'8px 14px', fontSize:12, background:'#fff', color:'#334155', border:'0.5px solid #cbd5e1', borderRadius:8, cursor: exportingPptx ? 'default' : 'pointer', fontWeight:500 }}>
                  <FileDown size={13}/> {exportingPptx ? 'Generando PPTX…' : 'Descargar PPTX'}
                </button>
                <button onClick={handlePrint} title="Usa el diálogo de impresión del navegador; el resultado depende de cada equipo"
                  style={{ display:'flex', alignItems:'center', gap:5, padding:'8px 12px', fontSize:11, background:'#fff', color:'#64748b', border:'0.5px solid #e2e8f0', borderRadius:8, cursor:'pointer' }}>
                  <Printer size={12}/> Imprimir
                </button>
              </div>
              {exportError && (
                <div style={{ display:'flex', alignItems:'center', gap:6, padding:'6px 10px', background:'#fef2f2', border:'0.5px solid #fecaca', borderRadius:7, maxWidth:380 }}>
                  <span style={{ fontSize:10, color:'#dc2626' }}>{exportError}</span>
                  <button onClick={()=>setExportError('')} style={{ border:'none', background:'none', cursor:'pointer', color:'#dc2626', padding:0, display:'flex', flexShrink:0 }}>✕</button>
                </div>
              )}
            </div>
            {/* ── Tabs de cronograma (solo si el proyecto tiene más de uno) ── */}
            {projectPlans.length > 1 && (
              <div data-print-hide style={{ display:'flex', alignItems:'center', gap:4, marginBottom:12, flexWrap:'wrap' }}>
                <span style={{ fontSize:9, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em', fontWeight:600, marginRight:4 }}>Plan</span>
                {(() => {
                  const color = PROJECTS.find(pr=>pr.id===plan.projectId)?.color ?? '#64748b';
                  const tab = (key: string, label: string, active: boolean, onClick: () => void, sub?: string) => (
                    <button key={key} onClick={onClick} style={{ display:'flex', alignItems:'center', gap:5, padding:'5px 11px', fontSize:11, fontWeight:active?600:500,
                      background: active ? color : '#fff', color: active ? '#fff' : '#374151',
                      border: `0.5px solid ${active ? color : '#e2e8f0'}`, borderRadius: 20, cursor:'pointer', transition:'all .12s' }}>
                      {label}
                      {sub && <span style={{ fontSize:9, opacity:.75 }}>{sub}</span>}
                    </button>
                  );
                  return [
                    tab('__all', 'General', consolidado, () => setConsolidado(true), `${Math.round(aggregatePlans(projectPlans).real)}%`),
                    ...projectPlans.map(p => {
                      const a = aggregatePlans([p]);
                      return tab(p.planKey, p.cronoId ? (p.cronoName ?? p.cronoId) : 'Cronograma base', !consolidado && p.planKey === plan.planKey,
                        () => { setSelected(p.planKey); setConsolidado(false); }, `${Math.round(a.real)}%`);
                    }),
                  ];
                })()}
              </div>
            )}

            {consolidado && projectPlans.length > 1 ? (
              <ConsolidadoView
                plans={projectPlans}
                holidays={holidays}
                openIssues={issues.filter(i => !i.endDate)}
                allIssues={issues}
                changes={changes}
                getActivityPct={getActivityPct}
                onOpen={(key) => { setSelected(key); setConsolidado(false); }}
                onOpenActivity={(key, eid, ai, a) => setDrawer({ projectId: key, entregableId: eid, actIdx: ai, act: a })}
              />
            ) : (
            <PlanDetail
              plan={plan}
              getActivityPct={(eid,ai,a)=>getActivityPct(plan.planKey,eid,ai,a)}
              setActivityPct={(eid,ai,pct)=> pct < 0 ? quitarPctManual(eid,ai) : setActivityPctManual(eid,ai,pct)}
              esPctManual={(eid,ai)=>esPctManual(selected,eid,ai)}
              onActivityClick={(eid,ai,a)=>setDrawer({projectId:plan.planKey,entregableId:eid,actIdx:ai,act:a})}
              onGoEstimaciones={onGoEstimaciones}
              getDoneDate={(eid,ai)=>getDoneDateLabel(plan.planKey,eid,ai)}
              getDoneDateISO={(eid,ai)=>getDoneDateISO(plan.planKey,eid,ai)}
              hilos={mailHilos}
              onHiloClick={setHiloAbierto}
              onHiloNuevo={() => setHiloNuevo([])}
              onVerLinks={() => { window.location.href = pathFor('links'); }}
              onDoneDateChange={canMark ? ((eid,ai,v)=>setDoneDate(plan.planKey,eid,ai,v)) : undefined}
              holidays={holidays}
              issues={issues}
              onIssuesChange={handleIssuesChange}
              userName={user?.name ?? 'Usuario'}
              changes={changes}
              outlines={outlines.filter(o => o.projectId === plan.projectId)}
              canIssues={canIssues}
              pctHistorial={pctHistorial}
              pctsActuales={pctOverrides}
            />
            )}
          </>
        ) : (
          <div style={{ textAlign:'center', padding:'60px', color:'#94a3b8', fontSize:13 }}>Selecciona un proyecto</div>
        )}
      </div>

      {/* ActivityDrawer */}
      {drawer && (
        <ActivityDrawer
          projectId={drawer.projectId} entregableId={drawer.entregableId} actIdx={drawer.actIdx}
          act={drawer.act} effectivePct={drawerEffectivePct}
          etapaStates={etapaStates} historial={historial}
          assigneeIds={drawerAssigneeIds} allUsers={allUsers} canMark={canMark}
          jiraId={activityJiras[drawerKey]}
          weekLabels={effectivePlans.find(p => p.planKey === drawer.projectId)?.weekLabels}
          planStartDate={effectivePlans.find(p => p.planKey === drawer.projectId)?.startDate}
          planLabel={(() => { const p = effectivePlans.find(p => p.planKey === drawer.projectId); return p ? planLabel(p) : drawer.projectId; })()}
          issues={issues.filter(i => !i.endDate && issueImpacts(i).some(m => m.planKey === drawer.projectId && m.entregableId === drawer.entregableId && m.actIdx === drawer.actIdx))}
          changes={changes.filter(c => (c.impacts ?? []).some(m => m.planKey === drawer.projectId && m.entregableId === drawer.entregableId && m.actIdx === drawer.actIdx))}
          holidays={holidays}
          comentarios={tarjetaDelDrawer()?.comments ?? []}
          puedeComentar={!!user && canInProject(user, 'tasks.comment', splitPlanKey(drawer.projectId).projectId)}
          onComentar={comentarActividad}
          onEtapaToggle={handleEtapaToggle}
          onAssigneeAdd={handleAssigneeAdd}
          onAssigneeRemove={handleAssigneeRemove}
          onJiraSave={handleJiraSave}
          onClose={() => setDrawer(null)}
        />
      )}

      {hiloAbierto && (
        <HiloPanel hilo={hiloAbierto} plans={outlines} holidays={holidays}
          puedeEditar={!!user && canInProject(user, 'plan.manage_issues', hiloAbierto.projectId)}
          onSave={guardarHilo} onClose={() => setHiloAbierto(null)}/>
      )}
      {hiloNuevo && (
        <HiloForm plans={outlines} planKey={selected} impactsIniciales={hiloNuevo}
          onSave={h => { guardarHilo(h); setHiloNuevo(null); }} onClose={() => setHiloNuevo(null)}/>
      )}
    </div>
    </div>
  );
}
