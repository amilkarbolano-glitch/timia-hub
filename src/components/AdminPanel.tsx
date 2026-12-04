import React, { useState } from 'react';
import {
  Folders, Users, Clock, Calendar, Building2, Plus, Trash2,
  Edit2, Save, X, CheckCircle, AlertTriangle, UserPlus, Check,
} from 'lucide-react';
import {
  adminStore, AdminProject, AdminUser, AnsConfig,
  BbvaAnsConfig, Holiday, Priority, UserRole, type AccessRequest,
} from '../lib/adminStore';
import { PROJECTS, useAuth, canAccess, esRolSoloTym } from '../contexts/AuthContext';
import { persistSet } from '../lib/persist';
import { allRoleMeta } from '../lib/permissions';
import ParchePermisos from './ParchePermisos';

// ─── Paleta colores ────────────────────────────────────────────────────────────
const COLORS = ['#dc2626','#7c3aed','#2563eb','#0891b2','#059669','#d97706','#be185d','#0369a1','#0f766e','#4f46e5','#b45309','#7e22ce'];
/** Roles asignables: los de fábrica más los creados en Herramientas › Roles y permisos.
 *  Se resuelve en cada render para que un rol nuevo aparezca sin recargar la app. */
function rolesAsignables(): { value: UserRole; label: string }[] {
  return Object.entries(allRoleMeta()).map(([value, m]) => ({ value: value as UserRole, label: m.name }));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function initials(name: string) {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, background: color + '20', color, fontWeight: 500, display: 'inline-block' }}>
      {children}
    </span>
  );
}

function SaveBanner({ onSave, dirty }: { onSave: () => void; dirty: boolean }) {
  // Avisa si se recarga o cierra con cambios pendientes. No cubre el cambio de
  // pestaña dentro de la app, por eso lo que se borra o se da de alta ya se
  // guarda solo; el banner queda para las ediciones en lote.
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  if (!dirty) return null;
  return (
    <div style={{ position: 'sticky', bottom: 12, zIndex: 40, background: '#1e293b', color: '#fff', padding: '10px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: 12, marginTop: 16, boxShadow: '0 8px 24px rgba(0,0,0,.18)' }}>
      <span style={{ fontSize: 12 }}>Tienes cambios sin guardar</span>
      <button onClick={onSave} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 18px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
        <Save size={13}/> Guardar cambios
      </button>
    </div>
  );
}

// ─── localStorage key para roles por proyecto ─────────────────────────────────
const PROJ_ROLES_KEY = 'timia_project_roles'; // { "u-amilkar:FICO": "tech_ref", ... }

function loadProjRoles(): Record<string, UserRole> {
  try { return JSON.parse(localStorage.getItem(PROJ_ROLES_KEY) ?? '{}'); } catch { return {}; }
}
function saveProjRoles(r: Record<string, UserRole>) {
  persistSet(PROJ_ROLES_KEY, r);
}
function projRoleKey(userId: string, projId: string) { return `${userId}:${projId}`; }

// ─── UserRow: componente nivel módulo — evita re-montaje en cada render ───────
// IMPORTANTE: definirlo FUERA de TeamModal para que React no lo trate como
// un tipo nuevo en cada render de TeamModal, lo que causaría pérdida de estado.
interface UserRowProps {
  u: AdminUser;
  proj: AdminProject;
  projRoles: Record<string, UserRole>;
  onSetProjRole: (userId: string, role: UserRole) => void;
  onToggle: (userId: string, projId: string) => void;
  ROLE_COLOR: Record<UserRole, string>;
}
function UserRow({ u, proj, projRoles, onSetProjRole, onToggle, ROLE_COLOR }: UserRowProps) {
  const isAssigned = u.projectIds.includes(proj.id);
  const pk = projRoleKey(u.id, proj.id);
  const effectiveRole = (projRoles[pk] ?? u.role) as UserRole;
  const rc = ROLE_COLOR[effectiveRole] ?? '#64748b';
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 12px', borderRadius:10,
      border:`1px solid ${isAssigned ? proj.color+'60' : '#e2e8f0'}`,
      background: isAssigned ? proj.color+'06' : '#fafafa' }}>
      {/* Avatar */}
      <div style={{ width:34, height:34, borderRadius:'50%', background:u.avatarColor+'20', color:u.avatarColor,
        display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:700, flexShrink:0 }}>
        {u.initials}
      </div>
      {/* Info */}
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:12, fontWeight:500, color:'#111', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.name}</div>
        <div style={{ fontSize:10, color:'#94a3b8', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.email}</div>
      </div>
      {/* Rol en el proyecto — editable si está asignado */}
      {isAssigned ? (
        <select
          value={effectiveRole}
          onChange={e => onSetProjRole(u.id, e.target.value as UserRole)}
          onClick={e => e.stopPropagation()}
          title="Rol en este proyecto"
          style={{ fontSize:10, padding:'3px 6px', borderRadius:6, border:`1px solid ${rc}40`,
            background:rc+'15', color:rc, fontWeight:600, outline:'none', cursor:'pointer', flexShrink:0 }}>
          {rolesAsignables().map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      ) : (
        <span style={{ fontSize:10, padding:'2px 7px', borderRadius:6, background:ROLE_COLOR[u.role]+'15', color:ROLE_COLOR[u.role], fontWeight:500, flexShrink:0 }}>
          {rolesAsignables().find(r=>r.value===u.role)?.label}
        </span>
      )}
      {/* Checkbox asignación */}
      <div
        onClick={() => onToggle(u.id, proj.id)}
        style={{ width:22, height:22, borderRadius:6, border:`2px solid ${isAssigned ? proj.color : '#d1d5db'}`,
          background: isAssigned ? proj.color : 'transparent', display:'flex', alignItems:'center',
          justifyContent:'center', flexShrink:0, cursor:'pointer', transition:'all .12s' }}>
        {isAssigned && <CheckCircle size={13} color="#fff" strokeWidth={3}/>}
      </div>
    </div>
  );
}

// ─── Modal gestión equipo (con búsqueda + rol por proyecto) ───────────────────
function TeamModal({
  proj, users, onToggle, onClose, onGoToPlan, ROLE_COLOR,
}: {
  proj: AdminProject;
  users: AdminUser[];
  onToggle: (userId: string, projId: string) => void;
  onClose: () => void;
  onGoToPlan?: () => void;
  ROLE_COLOR: Record<UserRole, string>;
}) {
  const [search,    setSearch]    = useState('');
  const [projRoles, setProjRoles] = useState<Record<string, UserRole>>(loadProjRoles);

  // Guarda el rol de userId dentro de ESTE proyecto en localStorage y en estado
  function handleSetProjRole(userId: string, role: UserRole) {
    const next = { ...projRoles, [projRoleKey(userId, proj.id)]: role };
    setProjRoles(next);
    saveProjRoles(next);
  }

  const filtered = users.filter(u =>
    !search ||
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );

  const assigned  = filtered.filter(u => u.projectIds.includes(proj.id));
  const available = filtered.filter(u => !u.projectIds.includes(proj.id));

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:999, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }} onClick={onClose}>
      <div style={{ background:'#fff', borderRadius:16, width:'100%', maxWidth:560, maxHeight:'85vh', display:'flex', flexDirection:'column', overflow:'hidden', boxShadow:'0 20px 60px rgba(0,0,0,.2)' }} onClick={e=>e.stopPropagation()}>

        {/* Header */}
        <div style={{ padding:'18px 22px 14px', borderBottom:'0.5px solid #f1f5f9' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:12 }}>
            <div>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <div style={{ width:28, height:28, borderRadius:7, background:proj.color+'20', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <span style={{ fontSize:10, fontWeight:700, color:proj.color }}>{proj.id.slice(0,2)}</span>
                </div>
                <h3 style={{ margin:0, fontSize:14, fontWeight:600, color:'#111' }}>{proj.id} · Gestionar equipo</h3>
              </div>
              <p style={{ margin:'3px 0 0 36px', fontSize:11, color:'#94a3b8' }}>
                Activa/desactiva personas y asigna su rol dentro de este proyecto
              </p>
            </div>
            <button onClick={onClose} style={{ border:'none', background:'none', cursor:'pointer', color:'#94a3b8', padding:4 }}><X size={16}/></button>
          </div>
          {/* Barra de búsqueda */}
          <div style={{ position:'relative' }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)' }}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input
              value={search}
              onChange={e=>setSearch(e.target.value)}
              placeholder="Buscar por nombre o correo…"
              style={{ width:'100%', padding:'8px 10px 8px 30px', fontSize:12, border:'1px solid #e2e8f0', borderRadius:8, outline:'none', boxSizing:'border-box' as const }}
            />
          </div>
        </div>

        {/* Body */}
        <div style={{ overflowY:'auto', flex:1, padding:'14px 22px 18px' }}>
          {/* Asignados */}
          {assigned.length > 0 && (
            <div style={{ marginBottom:16 }}>
              <p style={{ margin:'0 0 8px', fontSize:10, fontWeight:600, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em' }}>
                Asignados ({assigned.length})
              </p>
              <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                {assigned.map(u=><UserRow key={u.id} u={u} proj={proj} projRoles={projRoles} onSetProjRole={handleSetProjRole} onToggle={onToggle} ROLE_COLOR={ROLE_COLOR}/>)}
              </div>
            </div>
          )}

          {/* Disponibles */}
          {available.length > 0 && (
            <div>
              <p style={{ margin:'0 0 8px', fontSize:10, fontWeight:600, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'.06em' }}>
                Disponibles ({available.length})
              </p>
              <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                {available.map(u=><UserRow key={u.id} u={u} proj={proj} projRoles={projRoles} onSetProjRole={handleSetProjRole} onToggle={onToggle} ROLE_COLOR={ROLE_COLOR}/>)}
              </div>
            </div>
          )}

          {filtered.length === 0 && (
            <p style={{ textAlign:'center', color:'#94a3b8', fontSize:12, marginTop:20 }}>Sin resultados para "{search}"</p>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding:'12px 22px', borderTop:'0.5px solid #f1f5f9', display:'flex', justifyContent:'space-between', alignItems:'center', gap:10 }}>
          {/* Botón Plan de trabajo — solo si existe */}
          {onGoToPlan ? (
            <button
              onClick={onGoToPlan}
              style={{
                display:'flex', alignItems:'center', gap:6,
                padding:'8px 16px', fontSize:12, fontWeight:500,
                background:'#0f172a', color:'#fff',
                border:'none', borderRadius:8, cursor:'pointer',
                transition:'opacity .15s',
              }}
              onMouseEnter={e=>(e.currentTarget.style.opacity='.8')}
              onMouseLeave={e=>(e.currentTarget.style.opacity='1')}
            >
              {/* ícono Gantt inline */}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="6" height="3" rx="1"/><rect x="7" y="10" width="10" height="3" rx="1"/><rect x="5" y="16" width="8" height="3" rx="1"/>
              </svg>
              Ver Plan de Trabajo
            </button>
          ) : <span/>}
          <button onClick={onClose} style={{ padding:'8px 20px', fontSize:12, background:'#dc2626', color:'#fff', border:'none', borderRadius:8, cursor:'pointer', fontWeight:500 }}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab 1: Proyectos (con equipo inline)
// ═══════════════════════════════════════════════════════════════════════════════

function TabProyectos({ onViewChange, allowedProjectIds }: { onViewChange?: (view: string) => void; allowedProjectIds?: string[] }) {
  const allProjects = adminStore.getProjects();
  // Si allowedProjectIds está definido (tech_lead), mostramos solo sus proyectos
  const [projects, setProjects] = useState<AdminProject[]>(() =>
    allowedProjectIds ? allProjects.filter(p => allowedProjectIds.includes(p.id)) : allProjects
  );
  const [users, setUsers]         = useState<AdminUser[]>(() => adminStore.getUsers());
  const [editing, setEditing]     = useState<AdminProject | null>(null);
  const [expanded, setExpanded]   = useState<string | null>(null);
  const [teamModal, setTeamModal] = useState<{ proj: AdminProject } | null>(null);
  const [dirty, setDirty]         = useState(false);
  const [usersDirty, setUsersDirty] = useState(false);
  // Roles por proyecto (persona-dentro-de-proyecto): se refresca al cerrar el modal
  const [projRoles, setProjRolesDisplay] = useState<Record<string, UserRole>>(loadProjRoles);

  const PRIORIDADES: Priority[] = ['Baja', 'Media', 'Alta', 'Crítica'];
  const PRIO_COLOR: Record<Priority, string> = { Baja: '#64748b', Media: '#2563eb', Alta: '#d97706', Crítica: '#dc2626' };
  const ROLE_COLOR: Record<UserRole, string> = {
    platform_admin: '#0f172a', account_manager: '#dc2626', pm: '#7c3aed', tech_lead: '#0d9488', developer: '#d97706',
    ...Object.fromEntries(Object.entries(allRoleMeta()).map(([k, m]) => [k, m.color])),
  } as Record<UserRole, string>;
  const ROLE_LABEL: Record<UserRole, string> = {
    platform_admin: 'ADM', account_manager: 'GC', pm: 'PM', tech_lead: 'TL', developer: 'DEV',
    ...Object.fromEntries(Object.keys(allRoleMeta()).map(k => [k, (allRoleMeta()[k].name.match(/\b\w/g) ?? []).join('').slice(0, 3).toUpperCase()])),
  } as Record<UserRole, string>;

  function updateProject(proj: AdminProject) {
    setProjects(ps => ps.map(p => p.id === proj.id ? proj : p));
    setDirty(true);
    setEditing(null);
  }

  function toggle(id: string) {
    setProjects(ps => ps.map(p => p.id === id ? { ...p, active: !p.active } : p));
    setDirty(true);
  }

  function save() {
    adminStore.saveProjects(projects);
    if (usersDirty) { adminStore.saveUsers(users); setUsersDirty(false); }
    setDirty(false);
  }

  // Toggle a user on/off the project
  function toggleUserOnProject(userId: string, projId: string) {
    setUsers(us => us.map(u => {
      if (u.id !== userId) return u;
      const has = u.projectIds.includes(projId);
      return { ...u, projectIds: has ? u.projectIds.filter(x => x !== projId) : [...u.projectIds, projId] };
    }));
    setUsersDirty(true);
    setDirty(true);
  }

  const projTeam = (projId: string) => users.filter(u => u.projectIds.includes(projId));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>
          {projects.filter(p => p.active).length} activos de {projects.length} proyectos
        </p>
      </div>

      {/* Cards de proyecto */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {projects.map((p) => {
          const team = projTeam(p.id);
          const isExp = expanded === p.id;
          return (
            <div key={p.id} style={{ background: '#fff', border: `0.5px solid ${isExp ? p.color + '60' : '#e2e8f0'}`, borderRadius: 12, overflow: 'hidden', opacity: p.active ? 1 : 0.6, transition: 'border-color .15s' }}>
              {/* Main row */}
              <div style={{ display: 'grid', gridTemplateColumns: '56px 1fr 1fr 90px 100px 80px 120px 80px 60px', gap: 8, alignItems: 'center', padding: '12px 16px' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: p.color }}>{p.id}</span>
                <span style={{ fontSize: 12, fontWeight: 500, color: '#111' }}>{p.name}</span>
                <span style={{ fontSize: 11, color: '#64748b' }}>{p.area || '—'}</span>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  {p.client}
                  {p.sda && <span style={{ marginLeft: 5, fontSize: 10, padding: '1px 5px', background: '#eff6ff', color: '#1d4ed8', borderRadius: 4, fontWeight: 600, border: '0.5px solid #bfdbfe' }}>{p.sda}</span>}
                </span>
                <Badge color={PRIO_COLOR[p.priority]}>{p.priority}</Badge>
                <span style={{ fontSize: 11, color: '#64748b' }}>{p.startDate || '—'}</span>
                {/* Equipo inline: avatares */}
                <div style={{ display: 'flex', gap: 3, alignItems: 'center', flexWrap: 'wrap' }}>
                  {team.slice(0, 5).map(u => {
                    const pRoleLabel = (projRoles[projRoleKey(u.id, p.id)] ?? u.role) as UserRole;
                    return (
                      <div key={u.id} title={`${u.name} (${ROLE_LABEL[pRoleLabel]})`}
                        style={{ width: 26, height: 26, borderRadius: '50%', background: u.avatarColor + '25', color: u.avatarColor, border: `1.5px solid ${u.avatarColor}50`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
                        {u.initials}
                      </div>
                    );
                  })}
                  {team.length > 5 && <span style={{ fontSize: 10, color: '#94a3b8' }}>+{team.length - 5}</span>}
                  {team.length === 0 && <span style={{ fontSize: 10, color: '#cbd5e1' }}>Sin equipo</span>}
                </div>
                <button onClick={() => toggle(p.id)} style={{ fontSize: 10, padding: '3px 10px', borderRadius: 8, background: p.active ? '#dcfce7' : '#f1f5f9', color: p.active ? '#15803d' : '#64748b', border: 'none', cursor: 'pointer', fontWeight: 500 }}>
                  {p.active ? 'Activo' : 'Inactivo'}
                </button>
                <div style={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                  <button onClick={() => setEditing({ ...p })} title="Editar proyecto" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}><Edit2 size={13}/></button>
                  <button onClick={() => setExpanded(isExp ? null : p.id)} title="Ver / gestionar equipo"
                    style={{ border: 'none', background: 'none', cursor: 'pointer', color: isExp ? p.color : '#94a3b8', padding: 4, transition: 'color .15s' }}>
                    <Users size={13}/>
                  </button>
                </div>
              </div>

              {/* Expanded equipo panel */}
              {isExp && (
                <div style={{ borderTop: `0.5px solid ${p.color}30`, padding: '12px 16px 14px', background: p.color + '06' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: p.color }}>Equipo asignado a {p.id}</span>
                    <button onClick={() => setTeamModal({ proj: p })}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '4px 10px', background: p.color, color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>
                      <Plus size={11}/> Gestionar equipo
                    </button>
                  </div>
                  {team.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 11, color: '#94a3b8' }}>Ningún miembro asignado aún. Haz clic en "Gestionar equipo" para añadir personas.</p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {team.map(u => {
                        const pRole = (projRoles[projRoleKey(u.id, p.id)] ?? u.role) as UserRole;
                        return (
                          <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', background: '#fff', border: `0.5px solid ${u.avatarColor}40`, borderRadius: 20, boxShadow: '0 1px 3px rgba(0,0,0,.04)' }}>
                            <div style={{ width: 22, height: 22, borderRadius: '50%', background: u.avatarColor + '25', color: u.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, fontWeight: 700 }}>{u.initials}</div>
                            <span style={{ fontSize: 11, fontWeight: 500, color: '#111' }}>{u.name}</span>
                            <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: ROLE_COLOR[pRole] + '20', color: ROLE_COLOR[pRole], fontWeight: 600 }}>{rolesAsignables().find(r => r.value === pRole)?.label}</span>
                            <button onClick={() => toggleUserOnProject(u.id, p.id)}
                              style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#cbd5e1', padding: 1, lineHeight: 1 }} title="Quitar del proyecto">
                              <X size={11}/>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <SaveBanner onSave={save} dirty={dirty} />

      {/* Modal edición proyecto */}
      {editing && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setEditing(null)}>
          <div style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 480, padding: '22px 24px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>Editar proyecto {editing.id}</h3>
              <button onClick={() => setEditing(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8' }}><X size={16}/></button>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Nombre del proyecto</label>
                <input value={editing.name} onChange={e => setEditing(v => v && ({ ...v, name: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Líder técnico</label>
                <input value={editing.area} onChange={e => setEditing(v => v && ({ ...v, area: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Cliente</label>
                  <input value={editing.client} onChange={e => setEditing(v => v && ({ ...v, client: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Prioridad</label>
                  <select value={editing.priority} onChange={e => setEditing(v => v && ({ ...v, priority: e.target.value as Priority }))}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff' }}>
                    {PRIORIDADES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              {/* SDA — solo visible para clientes BBVA */}
              {editing.client.toUpperCase().includes('BBVA') && (
                <div>
                  <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>
                    Código SDA
                    <span style={{ marginLeft: 6, fontSize: 10, color: '#94a3b8', fontWeight: 400 }}>BBVA Colombia / Argentina</span>
                  </label>
                  <input value={editing.sda ?? ''} onChange={e => setEditing(v => v && ({ ...v, sda: e.target.value }))}
                    placeholder="Ej: BCOL-2026-0012"
                    style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #bfdbfe', borderRadius: 7, boxSizing: 'border-box', background: '#eff6ff' }}/>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Fecha inicio</label>
                  <input type="date" value={editing.startDate} onChange={e => setEditing(v => v && ({ ...v, startDate: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Color</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {COLORS.map(c => (
                      <button key={c} onClick={() => setEditing(v => v && ({ ...v, color: c }))}
                        style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: editing.color === c ? `2px solid ${c}` : '2px solid #fff', outline: editing.color === c ? `2px solid ${c}` : 'none', cursor: 'pointer' }}/>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20 }}>
              <button onClick={() => setEditing(null)} style={{ padding: '8px 14px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff', cursor: 'pointer' }}>Cancelar</button>
              <button onClick={() => updateProject(editing!)} style={{ padding: '8px 14px', fontSize: 12, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontWeight: 500 }}>Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal gestión equipo */}
      {teamModal && (
        <TeamModal
          proj={teamModal.proj}
          users={users}
          onToggle={toggleUserOnProject}
          onClose={() => { setTeamModal(null); setProjRolesDisplay(loadProjRoles()); }}
          onGoToPlan={onViewChange ? () => {
            localStorage.setItem('timia_last_plan_project', teamModal.proj.id);
            setTeamModal(null);
            onViewChange('plan-trabajo');
          } : undefined}
          ROLE_COLOR={ROLE_COLOR}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab 2: Equipo
// ═══════════════════════════════════════════════════════════════════════════════

function TabEquipo() {
  const { user: yo } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>(() => adminStore.getUsers());
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [dirty, setDirty] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const ROLE_COLOR: Record<UserRole, string> = {
    platform_admin: '#0f172a', account_manager: '#dc2626', pm: '#7c3aed', tech_lead: '#0d9488', developer: '#d97706',
    ...Object.fromEntries(Object.entries(allRoleMeta()).map(([k, m]) => [k, m.color])),
  } as Record<UserRole, string>;

  /** Alta y edición se guardan al confirmar. Antes solo cambiaban la pantalla y
   *  dejaban un banner al pie: si se salía de la pestaña, el cambio se perdía. */
  function upsert(u: AdminUser) {
    const exists = users.find(x => x.id === u.id);
    const next = exists ? users.map(x => x.id === u.id ? u : x) : [...users, u];
    setUsers(next);
    adminStore.saveUsers(next);
    setDirty(false);
    setEditing(null);
    setShowNew(false);
  }

  function del(id: string) {
    const u = users.find(x => x.id === id);
    if (!u) return;
    // Borrarse a uno mismo deja la instalación sin quien administre.
    if (u.id === yo?.id) { alert('No podés eliminar tu propia cuenta.'); return; }
    const conProyectos = u.projectIds.length;
    const aviso = [
      `¿Eliminar a ${u.name || u.email} del sistema?`,
      conProyectos ? `Está asignado a ${conProyectos} proyecto(s).` : '',
      'Podrá volver a pedir acceso con Google y quedará como solicitud pendiente.',
      'Si solo querés que deje de entrar y conservar su historial, desactivalo en vez de borrarlo.',
    ].filter(Boolean).join('\n\n');
    if (!confirm(aviso)) return;
    const next = users.filter(x => x.id !== id);
    setUsers(next);
    adminStore.saveUsers(next);   // se persiste de una: localStorage + API
    setDirty(false);
  }

  function save() { adminStore.saveUsers(users); setDirty(false); }

  const newUser: AdminUser = {
    id: 'u-' + Date.now(), name: '', email: '', role: 'developer',
    projectIds: [], initials: '', avatarColor: '#dc2626', active: true,
  };

  const EditModal = ({ user }: { user: AdminUser }) => {
    const [u, setU] = useState({ ...user });
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => { setEditing(null); setShowNew(false); }}>
        <div style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 500, padding: '22px 24px', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>{user.name ? 'Editar usuario' : 'Nuevo usuario'}</h3>
            <button onClick={() => { setEditing(null); setShowNew(false); }} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8' }}><X size={16}/></button>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Nombre completo *</label>
                <input value={u.name} onChange={e => setU(v => ({ ...v, name: e.target.value, initials: initials(e.target.value) }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Email (@timia.ai)</label>
                <input value={u.email} onChange={e => setU(v => ({ ...v, email: e.target.value }))}
                  placeholder="nombre.apellido@timia.ai"
                  style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
              </div>
            </div>
            <div>
              <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Rol</label>
              <select value={u.role} onChange={e => setU(v => ({ ...v, role: e.target.value as UserRole }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff' }}>
                {rolesAsignables().map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Proyectos asignados</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PROJECTS.map(p => {
                  const sel = u.projectIds.includes(p.id);
                  return (
                    <button key={p.id} onClick={() => setU(v => ({ ...v, projectIds: sel ? v.projectIds.filter(x => x !== p.id) : [...v.projectIds, p.id] }))}
                      style={{ padding: '4px 10px', fontSize: 11, borderRadius: 6, border: `1px solid ${sel ? p.color : '#e2e8f0'}`, background: sel ? p.color + '20' : '#fff', color: sel ? p.color : '#64748b', cursor: 'pointer', fontWeight: sel ? 500 : 400 }}>
                      {p.id}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Color avatar</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {COLORS.map(c => (
                  <button key={c} onClick={() => setU(v => ({ ...v, avatarColor: c }))}
                    style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: '2px solid #fff', outline: u.avatarColor === c ? `2px solid ${c}` : 'none', cursor: 'pointer' }}/>
                ))}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20 }}>
            <button onClick={() => { setEditing(null); setShowNew(false); }} style={{ padding: '8px 14px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff', cursor: 'pointer' }}>Cancelar</button>
            <button onClick={() => upsert(u)} style={{ padding: '8px 14px', fontSize: 12, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontWeight: 500 }}>Guardar</button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button onClick={() => setShowNew(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', fontSize: 12, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 500 }}>
          <Plus size={14}/> Nuevo usuario
        </button>
      </div>
      <div style={{ background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '44px 1fr 1fr 100px 1fr 60px', gap: 8, padding: '10px 16px', background: '#f8fafc', borderBottom: '0.5px solid #e2e8f0', fontSize: 10, color: '#94a3b8', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '.04em' }}>
          <span/><span>Nombre</span><span>Email</span><span>Rol</span><span>Proyectos</span><span style={{textAlign:'center'}}>Acción</span>
        </div>
        {users.map((u, i) => {
          const rc = ROLE_COLOR[u.role];
          return (
            <div key={u.id} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 1fr 100px 1fr 60px', gap: 8, alignItems: 'center', padding: '12px 16px', borderBottom: i < users.length - 1 ? '0.5px solid #f1f5f9' : 'none', background: i % 2 === 0 ? '#fff' : '#fafafe' }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: u.avatarColor + '20', color: u.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600 }}>{u.initials}</div>
              <span style={{ fontSize: 12, fontWeight: 500, color: '#111' }}>{u.name}</span>
              <span style={{ fontSize: 11, color: '#64748b' }}>{u.email}</span>
              <Badge color={rc}>{rolesAsignables().find(r => r.value === u.role)?.label ?? u.role}</Badge>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {u.projectIds.slice(0, 4).map(pid => {
                  const proj = PROJECTS.find(p => p.id === pid);
                  return <span key={pid} style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: (proj?.color ?? '#64748b') + '15', color: proj?.color ?? '#64748b', fontWeight: 600 }}>{pid}</span>;
                })}
                {u.projectIds.length > 4 && <span style={{ fontSize: 9, color: '#94a3b8' }}>+{u.projectIds.length - 4}</span>}
              </div>
              <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                <button onClick={() => setEditing(u)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}><Edit2 size={13}/></button>
                <button onClick={() => del(u.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}><Trash2 size={13}/></button>
              </div>
            </div>
          );
        })}
      </div>
      <SaveBanner onSave={save} dirty={dirty}/>
      {editing && <EditModal user={editing}/>}
      {showNew && <EditModal user={newUser}/>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab 3: ANS Config
// ═══════════════════════════════════════════════════════════════════════════════

function TabAns() {
  const [ans, setAns] = useState<AnsConfig>(() => adminStore.getAns());
  const [bbva, setBbva] = useState<BbvaAnsConfig>(() => adminStore.getBbvaAns());
  const [saved, setSaved] = useState(false);

  const PRIO_COLOR: Record<string, string> = { Baja: '#64748b', Media: '#2563eb', Alta: '#d97706', Crítica: '#dc2626' };
  const COL_COLOR: Record<string, string> = { Pendiente: '#64748b', Enviado: '#2563eb', 'En revisión': '#d97706', Observaciones: '#dc2626' };

  function save() {
    adminStore.saveAns(ans);
    adminStore.saveBbvaAns(bbva);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div style={{ maxWidth: 760 }}>
      {/* ANS interno por prioridad */}
      <h3 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 500, color: '#111' }}>ANS interno — días hábiles máximos por prioridad</h3>
      <p style={{ margin: '0 0 16px', fontSize: 12, color: '#94a3b8' }}>Define cuántos días hábiles tiene el equipo para resolver tareas según su prioridad (usado en la pantalla de alertas ANS).</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 32 }}>
        {(Object.keys(ans) as (keyof AnsConfig)[]).map(prio => (
          <div key={prio} style={{ background: '#fff', border: `0.5px solid ${PRIO_COLOR[prio]}40`, borderRadius: 12, padding: '18px 16px' }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: PRIO_COLOR[prio], textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 10 }}>{prio}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="number" min={1} max={60} value={ans[prio]}
                onChange={e => setAns(v => ({ ...v, [prio]: parseInt(e.target.value) || v[prio] }))}
                style={{ width: 60, padding: '8px 10px', fontSize: 18, fontWeight: 500, border: `0.5px solid ${PRIO_COLOR[prio]}60`, borderRadius: 8, textAlign: 'center', color: PRIO_COLOR[prio] }}/>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>días</span>
            </div>
          </div>
        ))}
      </div>

      {/* ANS BBVA circuitos */}
      <h3 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 500, color: '#111' }}>ANS circuitos BBVA — días máximos por columna</h3>
      <p style={{ margin: '0 0 16px', fontSize: 12, color: '#94a3b8' }}>Cuántos días puede estar un documento en cada estado del circuito antes de mostrarse como vencido (alerta roja).</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        {(Object.keys(bbva) as (keyof BbvaAnsConfig)[]).map(col => (
          <div key={col} style={{ background: '#fff', border: `0.5px solid ${COL_COLOR[col]}40`, borderRadius: 12, padding: '18px 16px' }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: COL_COLOR[col], textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 10 }}>{col}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="number" min={1} max={60} value={bbva[col]}
                onChange={e => setBbva(v => ({ ...v, [col]: parseInt(e.target.value) || v[col] }))}
                style={{ width: 60, padding: '8px 10px', fontSize: 18, fontWeight: 500, border: `0.5px solid ${COL_COLOR[col]}60`, borderRadius: 8, textAlign: 'center', color: COL_COLOR[col] }}/>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>días</span>
            </div>
          </div>
        ))}
      </div>

      <button onClick={save} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 22px', background: saved ? '#059669' : '#dc2626', color: '#fff', border: 'none', borderRadius: 9, cursor: 'pointer', fontSize: 13, fontWeight: 500, transition: 'background .3s' }}>
        {saved ? <><CheckCircle size={15}/> Guardado</> : <><Save size={15}/> Guardar configuración ANS</>}
      </button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab 4: Festivos
// ═══════════════════════════════════════════════════════════════════════════════

function TabFestivos() {
  const [holidays, setHolidays] = useState<Holiday[]>(() => adminStore.getHolidays());
  const [form, setForm] = useState<Holiday>({ date: '', name: '', type: 'nacional' });
  const [saved, setSaved] = useState(false);

  function add() {
    if (!form.date || !form.name) return;
    const next = [...holidays.filter(h => h.date !== form.date), form].sort((a, b) => a.date.localeCompare(b.date));
    setHolidays(next);
    setForm({ date: '', name: '', type: 'nacional' });
  }

  function del(date: string) { setHolidays(holidays.filter(h => h.date !== date)); }

  function save() { adminStore.saveHolidays(holidays); setSaved(true); setTimeout(() => setSaved(false), 2500); }

  const byYear: Record<string, Holiday[]> = {};
  holidays.forEach(h => {
    const y = h.date.slice(0, 4);
    if (!byYear[y]) byYear[y] = [];
    byYear[y].push(h);
  });

  return (
    <div style={{ maxWidth: 760 }}>
      {/* Agregar festivo */}
      <div style={{ background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 12, padding: '18px 20px', marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 13, fontWeight: 500, color: '#111' }}>Agregar festivo</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr 110px auto', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Fecha</label>
            <input type="date" value={form.date} onChange={e => setForm(v => ({ ...v, date: e.target.value }))}
              style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Nombre</label>
            <input value={form.name} onChange={e => setForm(v => ({ ...v, name: e.target.value }))}
              placeholder="Ej: Día del Trabajo"
              style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, boxSizing: 'border-box' }}/>
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 4 }}>Tipo</label>
            <select value={form.type} onChange={e => setForm(v => ({ ...v, type: e.target.value as Holiday['type'] }))}
              style={{ width: '100%', padding: '8px 10px', fontSize: 12, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff' }}>
              <option value="nacional">Nacional</option>
              <option value="regional">Regional</option>
            </select>
          </div>
          <button onClick={add} style={{ padding: '8px 16px', fontSize: 12, background: '#111', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', height: 36 }}>
            <Plus size={14}/>
          </button>
        </div>
      </div>

      {/* Lista por año */}
      {Object.entries(byYear).sort().map(([year, hs]) => (
        <div key={year} style={{ marginBottom: 20 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.05em' }}>{year} — {hs.length} festivos</h4>
          <div style={{ background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
            {hs.map((h, i) => {
              const d = new Date(h.date + 'T12:00');
              const dia = d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
              return (
                <div key={h.date} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 90px 36px', gap: 8, alignItems: 'center', padding: '10px 16px', borderBottom: i < hs.length - 1 ? '0.5px solid #f1f5f9' : 'none' }}>
                  <span style={{ fontSize: 11, color: '#64748b', textTransform: 'capitalize' }}>{dia}</span>
                  <span style={{ fontSize: 12, fontWeight: 500, color: '#111' }}>{h.name}</span>
                  <Badge color={h.type === 'nacional' ? '#dc2626' : '#2563eb'}>{h.type}</Badge>
                  <button onClick={() => del(h.date)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}><Trash2 size={13}/></button>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <button onClick={save} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 22px', background: saved ? '#059669' : '#dc2626', color: '#fff', border: 'none', borderRadius: 9, cursor: 'pointer', fontSize: 13, fontWeight: 500 }}>
        {saved ? <><CheckCircle size={15}/> Guardado</> : <><Save size={15}/> Guardar festivos</>}
      </button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Panel Principal
// ═══════════════════════════════════════════════════════════════════════════════

type AdminTab = 'proyectos' | 'usuarios' | 'solicitudes' | 'ans' | 'festivos' | 'datos';

const ADMIN_TABS: { id: AdminTab; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'proyectos', label: 'Proyectos & Equipo', icon: <Folders size={16}/>, desc: 'Proyectos con gestión de equipo integrada' },
  { id: 'usuarios',  label: 'Usuarios',  icon: <Users size={16}/>,     desc: 'CRUD de cuentas y roles' },
  { id: 'solicitudes', label: 'Solicitudes de acceso', icon: <UserPlus size={16}/>, desc: 'Correos del dominio que pidieron entrar' },
  { id: 'ans',       label: 'Config ANS', icon: <Clock size={16}/>,    desc: 'Días máximos por prioridad y circuito' },
  { id: 'festivos',  label: 'Festivos',  icon: <Calendar size={16}/>,  desc: 'Calendario Colombia' },
  { id: 'datos',     label: 'Datos',     icon: <Save size={16}/>,      desc: 'Exportar o importar un respaldo completo' },
];

export default function AdminPanel({ onViewChange }: { onViewChange?: (view: string) => void } = {}) {
  const { user } = useAuth();
  const isPM        = canAccess(user?.role ?? 'developer', 'team.manage');
  const isTechLead  = user?.role === 'tech_lead';
  // tech_lead solo ve sus proyectos asignados; PM ve todos
  const allowedProjectIds = isTechLead ? (user?.projectIds ?? []) : undefined;
  // Tabs visibles: tech_lead solo ve Proyectos (los globales son solo PM)
  const visibleTabs = isPM ? ADMIN_TABS : ADMIN_TABS.filter(t => t.id === 'proyectos');

  const [tab, setTab] = useState<AdminTab>('proyectos');

  return (
    <div style={{ padding: '28px 36px', maxWidth: 1520, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <div style={{ width: 32, height: 32, borderRadius: 9, background: '#dc262620', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={16} color="#dc2626"/>
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 500, color: '#111' }}>Panel de administración</h2>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>
          {isPM
            ? 'Configuración global del sistema — Project Manager'
            : 'Gestión de equipos de tus proyectos asignados — Líder Técnico'}
        </p>
      </div>

      {/* Proyectos con guion en el id: el API desplegado no deja guardar a quien
          no ve todos los proyectos. Se aplica desde aquí y se quita igual. */}
      {isPM && <ParchePermisos/>}

      {/* Nav tabs — solo se muestran los tabs que el rol puede ver */}
      {visibleTabs.length > 1 && (
        <div style={{ display: 'flex', gap: 0, marginBottom: 24, borderBottom: '0.5px solid #e2e8f0' }}>
          {visibleTabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id as AdminTab)}
              style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 18px', fontSize: 12, fontWeight: tab === t.id ? 500 : 400, color: tab === t.id ? '#dc2626' : '#64748b', background: 'none', border: 'none', borderBottom: tab === t.id ? '2px solid #dc2626' : '2px solid transparent', cursor: 'pointer', transition: 'all .15s' }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      {tab === 'proyectos' && <TabProyectos onViewChange={onViewChange} allowedProjectIds={allowedProjectIds}/>}
      {tab === 'usuarios'  && isPM && <TabEquipo/>}
      {tab === 'solicitudes' && isPM && <TabSolicitudes/>}
      {tab === 'ans'       && isPM && <TabAns/>}
      {tab === 'festivos'  && isPM && <TabFestivos/>}
      {tab === 'datos'     && isPM && <TabDatos/>}
    </div>
  );
}


// ─── Tab: Solicitudes de acceso ───────────────────────────────────────────────
// Correos del dominio que se autenticaron con Google pero no están en el panel.
// Aprobar = crear el usuario (rol + proyectos) y marcar la solicitud; el servidor
// exige team.manage para escribir timia_access_requests y timia_admin_users.

function TabSolicitudes() {
  const { user } = useAuth();
  const [reqs, setReqs] = useState<AccessRequest[]>(() => adminStore.getAccessRequests());
  const [draft, setDraft] = useState<Record<string, { role: UserRole; projectIds: string[] }>>({});
  const projects = adminStore.getProjects().filter(p => p.active);
  const pending = reqs.filter(r => r.status === 'pending').sort((a, b) => (b.lastAttemptAt ?? b.requestedAt).localeCompare(a.lastAttemptAt ?? a.requestedAt));
  const resolved = reqs.filter(r => r.status !== 'pending').sort((a, b) => (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? '')).slice(0, 20);
  const d = (r: AccessRequest) => draft[r.id] ?? { role: 'developer' as UserRole, projectIds: [] };
  /** Los proyectos que tiene sentido ofrecerle a este rol. */
  const ofrecibles = (role: UserRole) => esRolSoloTym(role) ? projects.filter(p => p.tipo === 'tym') : projects;
  const setD = (r: AccessRequest, patch: Partial<{ role: UserRole; projectIds: string[] }>) => setDraft(x => {
    const siguiente = { ...d(r), ...patch };
    // Cambiar a un rol de solo-T&M descarta lo que ya no le corresponde: si no,
    // un Desarrollador T&M entraría con Fábrica marcada de la selección anterior.
    if (patch.role !== undefined) {
      const validos = new Set(ofrecibles(siguiente.role).map(p => p.id));
      siguiente.projectIds = siguiente.projectIds.filter(id => validos.has(id));
    }
    return { ...x, [r.id]: siguiente };
  });

  /** Marca la solicitud como resuelta, sin tocar la lista de usuarios. */
  function resolver(r: AccessRequest, status: 'approved' | 'rejected') {
    const next = reqs.map(x => x.id === r.id
      ? { ...x, status, resolvedAt: new Date().toISOString(), resolvedBy: user?.name ?? '' }
      : x);
    setReqs(next); adminStore.saveAccessRequests(next);
  }

  function approve(r: AccessRequest) {
    const cfg = d(r);
    const users = adminStore.getUsers();
    const yaExiste = users.find(u => u.email.toLowerCase() === r.email);

    // Si el usuario ya está creado, la solicitud solo le falta el sello. Antes esto
    // era un callejón sin salida: se negaba con un alert y la solicitud se quedaba
    // pendiente para siempre. Pasa cuando la creación del usuario se guardó pero el
    // cierre de la solicitud no.
    if (yaExiste) {
      if (!confirm(`${r.email} ya está en Usuarios como ${yaExiste.role} (${yaExiste.projectIds.join(', ') || 'sin proyectos'}).\n\n¿Cerrar la solicitud como aprobada? No se le cambia el rol ni los proyectos.`)) return;
      resolver(r, 'approved');
      return;
    }

    // A un rol de solo-T&M no se le exige proyecto al aprobarlo: entra con su
    // módulo y es su líder quien lo suma al frente desde Equipo del frente.
    if (!cfg.projectIds.length && cfg.role !== 'account_manager' && !esRolSoloTym(cfg.role)) {
      alert('Asigna al menos un proyecto.'); return;
    }
    const name = r.name || r.email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const ini = name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'US';
    const color = COLORS[users.length % COLORS.length];
    const id = 'u-' + r.email.split('@')[0].replace(/[^a-z0-9]/gi, '').toLowerCase();
    const newUser: AdminUser = { id: users.some(u => u.id === id) ? `${id}-${Date.now().toString(36)}` : id, name, email: r.email, role: cfg.role,
      projectIds: cfg.role === 'account_manager' ? projects.map(p => p.id) : cfg.projectIds, initials: ini, avatarColor: color, active: true,
      areaLabel: `${({ account_manager: 'Gerente de cuenta', pm: 'Project Manager', tech_lead: 'Líder técnico', developer: 'Desarrollador',
        tym_lead: 'Líder T&M', tym_developer: 'Desarrollador T&M' } as Record<string, string>)[cfg.role] ?? cfg.role} · ${
        cfg.projectIds.map(pid => projects.find(p => p.id === pid)?.name ?? pid).join(' · ')
        || (esRolSoloTym(cfg.role) ? 'pendiente de que su líder lo sume a un frente' : 'todos los proyectos')}` };
    adminStore.saveUsers([...users, newUser]);
    resolver(r, 'approved');
  }
  function reject(r: AccessRequest) {
    if (!confirm(`¿Rechazar la solicitud de ${r.email}?`)) return;
    resolver(r, 'rejected');
  }
  const fmt = (iso?: string) => iso ? new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <p style={{ margin: 0, fontSize: 11, color: '#64748b', flex: 1 }}>
          Autenticarse con Google no da acceso: solo entran los correos registrados aquí. Las personas del dominio que intentaron entrar aparecen abajo para que las apruebes con su rol y proyectos.
        </p>
        <button onClick={() => setReqs(adminStore.getAccessRequests())} style={{ fontSize: 10, padding: '5px 10px', background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 7, cursor: 'pointer' }}>Actualizar</button>
      </div>
      {pending.length === 0 && <div style={{ background: '#fff', border: '0.5px dashed #e2e8f0', borderRadius: 12, padding: 30, textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>No hay solicitudes pendientes.</div>}
      {pending.map(r => {
        const cfg = d(r);
        return (
          <div key={r.id} style={{ background: '#fff', border: '0.5px solid #fde68a', borderLeft: '4px solid #f59e0b', borderRadius: 12, padding: '12px 16px', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>{r.name || r.email}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{r.email} · vía {r.provider} · solicitó {fmt(r.requestedAt)}{(r.attempts ?? 1) > 1 ? ` · ${r.attempts} intentos (último ${fmt(r.lastAttemptAt)})` : ''}</div>
              </div>
              <select value={cfg.role} onChange={e => setD(r, { role: e.target.value as UserRole })} style={{ padding: '6px 8px', fontSize: 11, border: '0.5px solid #e2e8f0', borderRadius: 7, background: '#fff' }}>
                {rolesAsignables().map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                {esRolSoloTym(cfg.role) && !ofrecibles(cfg.role).length && (
                  <span style={{ fontSize: 10, color: '#64748b', fontStyle: 'italic' }}>
                    Su líder lo sumará a un frente T&amp;M
                  </span>
                )}
                {ofrecibles(cfg.role).map(p => { const on = cfg.projectIds.includes(p.id); return (
                  <button key={p.id} onClick={() => setD(r, { projectIds: on ? cfg.projectIds.filter(x => x !== p.id) : [...cfg.projectIds, p.id] })}
                    style={{ fontSize: 10, padding: '3px 9px', borderRadius: 10, cursor: 'pointer', border: `0.5px solid ${on ? p.color : '#e2e8f0'}`, background: on ? p.color : '#fff', color: on ? '#fff' : '#374151', fontWeight: on ? 600 : 500 }}>{p.name}</button>
                ); })}
              </div>
              <button onClick={() => approve(r)} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '7px 12px', background: '#15803d', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer' }}><Check size={12}/> Aprobar</button>
              <button onClick={() => reject(r)} style={{ fontSize: 11, padding: '7px 10px', background: '#fff', color: '#b91c1c', border: '0.5px solid #fecaca', borderRadius: 7, cursor: 'pointer' }}>Rechazar</button>
            </div>
          </div>
        );
      })}
      {resolved.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ margin: '0 0 6px', fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.06em' }}>Historial</p>
          {resolved.map(r => (
            <div key={r.id} style={{ display: 'flex', gap: 8, fontSize: 11, padding: '5px 0', borderTop: '0.5px solid #f1f5f9', color: '#64748b' }}>
              <span style={{ color: r.status === 'approved' ? '#15803d' : '#b91c1c', fontWeight: 700 }}>{r.status === 'approved' ? '✓ aprobada' : '✗ rechazada'}</span>
              <span style={{ color: '#111' }}>{r.email}</span><span>· {fmt(r.resolvedAt)} · {r.resolvedBy}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


// ─── Tab: Datos (respaldo) ────────────────────────────────────────────────────
// Exporta todo el estado (proyectos, equipo, planes, imputaciones…) a un JSON y lo
// vuelve a cargar. Sirve para llevar lo trabajado en local al servidor, o para
// restaurar el piloto. La escritura pasa por los permisos del servidor.

const BACKUP_KEYS = [
  'timia_admin_projects', 'timia_admin_users', 'timia_project_roles', 'timia_role_permissions', 'timia_custom_roles',
  'timia_ans_config', 'timia_bbva_ans_config', 'timia_holidays',
  'timia_plan_configs', 'timia_plan_startdates', 'timia_plan_pcts', 'timia_etapa_states',
  'timia_activity_done_dates', 'timia_activity_assignees', 'timia_activity_jiras', 'timia_plan_historial',
  'timia_plan_issues', 'timia_kanban_tasks', 'timia_bitacora', 'timia_circuitos',
  'timia_inv_stages', 'timia_inv_v2', 'timia_inv_transmision', 'timia_inv_datax', 'timia_datax_config',
  'timia_links', 'timia_imputaciones',
  'timia_tr_features', 'timia_tr_entries', 'timia_access_requests',
];

function TabDatos() {
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<{ name: string; data: Record<string, unknown> } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const count = (v: unknown) => Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 1);

  function exportar() {
    const out: Record<string, unknown> = { _exportedAt: new Date().toISOString(), _app: 'timia-hub' };
    BACKUP_KEYS.forEach(k => { try { const raw = localStorage.getItem(k); if (raw) out[k] = JSON.parse(raw); } catch {} });
    const blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `timia-hub-respaldo-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(a.href);
  }
  async function elegir(f: File) {
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object') throw new Error('Archivo inválido');
      setPreview({ name: f.name, data });
    } catch (e: any) { alert(`No se pudo leer el archivo: ${e?.message ?? e}`); }
  }
  function importar() {
    if (!preview) return;
    const keys = Object.keys(preview.data).filter(k => k.startsWith('timia_'));
    if (!confirm(`Se reemplazarán ${keys.length} colecciones con el contenido del archivo. ¿Continuar?`)) return;
    setBusy('Importando…');
    keys.forEach(k => persistSet(k, (preview.data as any)[k]));
    setTimeout(() => { setBusy(''); setPreview(null); alert('Respaldo importado. La página se recargará.'); window.location.reload(); }, 1200);
  }

  return (
    <div style={{ maxWidth: 820 }}>
      <p style={{ margin: '0 0 14px', fontSize: 11, color: '#64748b' }}>
        El respaldo incluye proyectos, equipo, permisos, planes, avances, alertas, tareas, inventario, links, imputaciones y TR.
        Úsalo para mover lo trabajado entre ambientes o para restaurar un estado anterior. El servidor sigue validando permisos al escribir.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#111', marginBottom: 4 }}>Exportar</div>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 10 }}>Descarga un archivo .json con todo el estado actual.</div>
          <button onClick={exportar} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 11, fontWeight: 600, background: '#111', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}>Descargar respaldo</button>
        </div>
        <div style={{ background: '#fff', border: '0.5px solid #fde68a', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#111', marginBottom: 4 }}>Importar</div>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 10 }}>Reemplaza las colecciones incluidas en el archivo. Exporta antes por si acaso.</div>
          <button onClick={() => fileRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 11, fontWeight: 600, background: '#fff', color: '#a16207', border: '0.5px solid #fde68a', borderRadius: 8, cursor: 'pointer' }}>Elegir archivo…</button>
          <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) elegir(f); e.target.value = ''; }}/>
        </div>
      </div>
      {preview && (
        <div style={{ marginTop: 12, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#111', marginBottom: 8 }}>{preview.name}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 4, marginBottom: 12 }}>
            {Object.keys(preview.data).filter(k => k.startsWith('timia_')).map(k => (
              <div key={k} style={{ fontSize: 10, color: '#374151', display: 'flex', gap: 6 }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{k.replace('timia_', '')}</span>
                <strong>{count((preview.data as any)[k])}</strong>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setPreview(null)} style={{ padding: '7px 12px', fontSize: 11, background: '#f1f5f9', border: 'none', borderRadius: 7, cursor: 'pointer' }}>Cancelar</button>
            <button onClick={importar} disabled={!!busy} style={{ padding: '7px 14px', fontSize: 11, fontWeight: 600, background: busy ? '#cbd5e1' : '#a16207', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer' }}>{busy || 'Importar respaldo'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
