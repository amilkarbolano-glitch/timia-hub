import React, { createContext, useContext, useState, useEffect } from 'react';
import { persist, apiMe, apiLoginDemo, apiLoginGoogle, apiLoginFirebase, apiLogout, loadStateFromApi, apiAuthConfig, limpiarCacheLocal, detenerSondeo, apiOtpPedir, apiOtpVerificar } from '../lib/persist';
import { signInWithGoogleFirebase, signOutFirebase } from '../lib/firebaseAuth';

// ─── Tipos ────────────────────────────────────────────────────────────────────

// pm: Rodolfo Pereda → vista ejecutiva total, acceso admin y estimaciones
// tech_lead: Juan Pablo/Diego/David → multi-proyecto de su área, marca etapas
// developer: Sergio/Fabrizio/Ana → ejecuta sus tareas asignadas
// Roles (4 niveles): account_manager (gerente de cuenta) · pm · tech_lead (líder/referente técnico) · developer
/**
 * `platform_admin` administra la herramienta (usuarios, accesos, permisos, configuración)
 * sin rango operativo: dentro de cada proyecto vale el rol que se le asigne allí.
 * `account_manager` es lo contrario — rol de negocio, ve y puede todo en todos lados.
 */
export type UserRole = 'platform_admin' | 'account_manager' | 'pm' | 'tech_lead' | 'developer'
  | 'tym_lead' | 'tym_developer';
/** Roles antiguos → nuevos (datos guardados en navegadores/DB viejos) */
export const LEGACY_ROLE_MAP: Record<string, UserRole> = { project_lead: 'tech_lead', tech_ref: 'tech_lead' };
export const BUILTIN_ROLES = ['platform_admin','account_manager','pm','tech_lead','developer',
  'tym_lead','tym_developer'] as const;
/** Los roles que solo existen para el módulo T&M: no ven nada más de la plataforma. */
export const ROLES_SOLO_TYM = ['tym_lead','tym_developer'] as const;
export const esRolSoloTym = (r: string | undefined | null): boolean =>
  (ROLES_SOLO_TYM as readonly string[]).includes(String(r ?? ''));

/** Ids de los roles creados desde la app. Se lee directo del storage para no
 *  importar lib/permissions desde aquí (permissions ya importa UserRole de este archivo). */
function customRoleIds(): string[] {
  try {
    const raw = localStorage.getItem('timia_custom_roles');
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((r: any) => r?.id).map((r: any) => String(r.id)) : [];
  } catch { return []; }
}

/** Rol válido. Acepta los de fábrica y los personalizados que existan.
 *  Un rol desconocido (p. ej. uno que se borró) cae a developer, el de menos permisos. */
export function normalizeRole(r: string | undefined | null): UserRole {
  const x = String(LEGACY_ROLE_MAP[r ?? ''] ?? r ?? '');
  if ((BUILTIN_ROLES as readonly string[]).includes(x)) return x as UserRole;
  return customRoleIds().includes(x) ? (x as UserRole) : 'developer';
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  initials: string;
  role: UserRole;
  avatarColor: string;
  projectIds: string[];   // proyectos a los que tiene acceso
  areaLabel?: string;     // etiqueta descriptiva del área/equipo
}

// ─── Permisos por rol ─────────────────────────────────────────────────────────

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  // Solo administración; lo operativo sale del rol que tenga en cada proyecto.
  platform_admin: [
    'view_all_projects', 'view_audit', 's_audit', 'u_roles', 'create_projects', 'view_admin',
  ],
  account_manager: [
    'view_all_projects', 'view_analytics', 'view_bank_status', 'view_audit', 'view_team_overview', 'view_standards',
    's_audit', 'u_roles', 'create_projects', 'view_estimaciones', 'edit_estimaciones', 'view_admin',
    'view_bitacora', 'write_bitacora', 'view_circuitos', 'edit_circuitos', 'view_plan_trabajo', 'mark_etapas',
    'generate_standup', 'export_pptx',
  ],
  pm: [
    'view_all_projects', 'view_analytics', 'view_bank_status',
    'view_audit', 'view_team_overview', 'view_standards',
    's_audit', 'u_roles', 'create_projects',
    'view_estimaciones', 'edit_estimaciones', 'view_admin',
    'view_bitacora', 'write_bitacora',
    'view_circuitos', 'edit_circuitos',
    'view_plan_trabajo', 'mark_etapas',
    'generate_standup', 'export_pptx',
  ],
  tech_lead: [
    'view_all_projects', 'view_bank_status',
    'view_audit', 'manage_tasks', 'assign_tasks',
    'view_inventory', 'view_bitacora', 'write_bitacora',
    'view_standards', 'view_controlm', 'assign_tech_ref',
    'view_circuitos',
    'view_plan_trabajo', 'mark_etapas',
    // Estimaciones: tech_lead crea/edita los planes, el PM los aprueba y genera
    'view_estimaciones', 'edit_estimaciones',
    // Admin: el líder ve y gestiona solo los proyectos que tiene asignados
    'view_admin',
  ],
  developer: [
    'view_my_tasks', 'update_task_status', 'comment_tasks',
    'view_inventory', 'view_bitacora', 'write_bitacora',
    'add_inv_row',  // puede agregar objetos al inventario pero NO configurar columnas ni borrar
  ],
  // Los roles de solo-T&M no tienen ningún permiso del módulo antiguo: lo suyo
  // vive en tym.* (ver lib/permissions.ts), y esta tabla solo guarda los ids
  // viejos que quedan en algunos componentes.
  tym_lead: [],
  tym_developer: [],
};

// Permisos: la matriz vigente vive en src/lib/permissions.ts (espejo del servidor) y
// admite los nombres antiguos (ROLE_PERMISSIONS de arriba se conserva como referencia).
import { hasPermission, canInProject as _canInProject, effectiveRole as _effectiveRole } from '../lib/permissions';
export function canAccess(role: UserRole, permission: string): boolean {
  return hasPermission(role, permission);
}
/** Permiso evaluado con el rol que el usuario tiene EN ese proyecto (rol base u override). */
export const canInProject = _canInProject;
export const effectiveRole = _effectiveRole;

// Vista inicial según rol
export const ROLE_LANDING: Record<UserRole, string> = {
  platform_admin: 'admin',
  account_manager: 'analytics',
  pm:           'analytics',
  tech_lead:    'plan-trabajo',
  developer:    'dashboard',
  // Los roles de solo-T&M aterrizan en su módulo: es lo único que ven.
  tym_lead:      'dashboard-tym',
  tym_developer: 'dashboard-tym',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  platform_admin: 'Administrador de la plataforma',
  account_manager: 'Gerente de cuenta',
  pm:           'Project Manager',
  tech_lead:    'Líder / Referente técnico',
  developer:    'Desarrollador',
  tym_lead:      'Líder T&M',
  tym_developer: 'Desarrollador T&M',
};

// ─── Proyectos del sistema ─────────────────────────────────────────────────────

export interface ProjectRef { id: string; name: string; area: string; color: string; client?: string; sda?: string }
// Lista viva de proyectos: se llena desde `timia_admin_projects` (API/db.json) y se
// refresca con refreshProjects(). Sin datos → arranca con el piloto.
const PILOT_PROJECTS: ProjectRef[] = [
  { id: 'MIGBD', name: 'Migración BD a ADA', area: 'Juan Pablo Arévalo', color: '#0e7490', client: 'BBVA Colombia', sda: 'SDATOOL-54364' },
];
export const PROJECTS: ProjectRef[] = [];
export function refreshProjects(): ProjectRef[] {
  let list: ProjectRef[] = PILOT_PROJECTS;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('timia_admin_projects') : null;
    const arr = raw ? JSON.parse(raw) : null;
    if (Array.isArray(arr) && arr.length) list = arr.filter((p: any) => p && p.id && p.active !== false).map((p: any) => ({ id: p.id, name: p.name ?? p.id, area: p.area ?? '', color: p.color ?? '#64748b', client: p.client, sda: p.sda }));
  } catch {}
  PROJECTS.splice(0, PROJECTS.length, ...list);
  return PROJECTS;
}
refreshProjects();

// ─── Equipo real Timia ────────────────────────────────────────────────────────
// En producción: reemplazar login() por token de Cloudflare Access / Google OAuth

/**
 * Cuentas de ejemplo para trabajar sin API (desarrollo offline).
 *
 * Aquí vivían tres personas reales del equipo, con nombre, correo, rol y
 * proyecto. Como este módulo se compila en el bundle, esos datos viajaban a
 * cualquiera que abriera la URL, y el login sin API los ofrecía como un
 * selector sin contraseña: bastaba con que el arranque no alcanzara a hablar
 * con el servidor para poder entrar con la identidad de otro. Son identidades
 * genéricas a propósito: nadie debe poder deducir de este archivo quién
 * trabaja aquí, ni suplantarlo si alguna vez se vuelve a caer en modo local.
 */
export const MOCK_ACCOUNTS: AuthUser[] = [
  {
    id: 'demo-lider', name: 'Líder de ejemplo', email: 'lider@ejemplo.local',
    initials: 'LE', role: 'tech_lead', avatarColor: '#7c3aed', projectIds: ['MIGBD'],
    areaLabel: 'Líder técnico · Proyecto de ejemplo',
  },
  {
    id: 'demo-cuenta', name: 'Gerente de ejemplo', email: 'cuenta@ejemplo.local',
    initials: 'GE', role: 'account_manager', avatarColor: '#dc2626', projectIds: ['MIGBD'],
    areaLabel: 'Gerente de cuenta · Proyecto de ejemplo',
  },
  {
    id: 'demo-pm', name: 'PM de ejemplo', email: 'pm@ejemplo.local',
    initials: 'PE', role: 'pm', avatarColor: '#7c3aed', projectIds: ['MIGBD'],
    areaLabel: 'Project Manager · Proyecto de ejemplo',
  },
];


// ─── Contexto ─────────────────────────────────────────────────────────────────

interface AuthContextType {
  user: AuthUser | null;
  /** Login local (modo sin API): guarda la cuenta en el navegador */
  login: (user: AuthUser) => void;
  /** Login demo contra la API (cuenta del panel, sin contraseña) */
  loginDemo: (userId: string) => Promise<{ error?: string }>;
  /** Login con Google (ID token del botón de Google) contra la API */
  loginWithGoogle: (credential: string) => Promise<{ error?: string }>;
  /** Login con Google vía Firebase Authentication (popup) contra la API */
  loginWithFirebase: () => Promise<{ error?: string; pending?: boolean }>;
  /** Pide que manden un código de un solo uso al correo. */
  pedirCodigo: (email: string) => Promise<{ error?: string }>;
  /** Canjea ese código por una sesión. */
  entrarConCodigo: (email: string, code: string) => Promise<{ error?: string }>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  loginWithGoogle: async () => ({ error: 'no disponible' }),
  loginWithFirebase: async () => ({ error: 'no disponible' }),
  pedirCodigo: async () => ({ error: 'no disponible' }),
  entrarConCodigo: async () => ({ error: 'no disponible' }),
  loginDemo: async () => ({ error: 'no disponible' }),
  user: null, login: () => {}, logout: () => {}, isLoading: true,
});

const STORAGE_KEY = 'timia_hub_user';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (persist.mode === 'api') {
        // Sesión en cookie httpOnly: la API dice quién soy (el estado ya se cargó en seedFromRemote)
        const me = await apiMe();
        if (me) setUser({ ...(me as AuthUser), role: normalizeRole(me.role) });
        setIsLoading(false);
        return;
      }
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed: AuthUser = JSON.parse(stored);
          // Validate that the stored user ID still exists in current accounts
          // (prevents stale sessions when user accounts are renamed/removed)
          const isValid = MOCK_ACCOUNTS.some(a => a.id === parsed.id);
          if (isValid) {
            // Refresh with current account data (picks up name/email/role changes)
            const current = MOCK_ACCOUNTS.find(a => a.id === parsed.id)!;
            setUser(current);
          } else {
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch {}
      setIsLoading(false);
    })();
  }, []);

  // Si la sesión de la API caduca mientras se trabaja, volver al login
  useEffect(() => persist.onChange(() => { if (persist.sessionLost) { persist.resetSession(); setUser(null); } }), []);

  const login = (u: AuthUser) => {
    setUser(u);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(u)); } catch {}
  };

  const afterApiLogin = async (u: AuthUser) => {
    await loadStateFromApi();            // estado compartido → localStorage (caché de lectura)
    refreshProjects();
    setUser(u);
  };
  const loginDemo = async (userId: string) => {
    const r = await apiLoginDemo(userId);
    if (r.user) { await afterApiLogin({ ...(r.user as AuthUser), role: normalizeRole(r.user.role) }); return {}; }
    return { error: r.error };
  };
  const loginWithFirebase = async () => {
    const cfg = apiAuthConfig()?.firebase ?? window.TIMIA_FIREBASE;
    if (!cfg) return { error: 'Firebase no está configurado' };
    try {
      const hd = apiAuthConfig()?.allowedDomains?.length === 1 ? apiAuthConfig()!.allowedDomains[0] : undefined;
      const { idToken } = await signInWithGoogleFirebase(cfg, hd);
      const r = await apiLoginFirebase(idToken);
      if (r.user) { await afterApiLogin({ ...(r.user as AuthUser), role: normalizeRole(r.user.role) }); return {}; }
      await signOutFirebase();
      return { error: r.error, pending: r.pending };
    } catch (e: any) {
      const code = String(e?.code ?? '');
      if (code.includes('popup-closed') || code.includes('cancelled')) return { error: 'Se cerró la ventana de Google antes de terminar.' };
      if (code.includes('unauthorized-domain')) return { error: 'Este dominio no está autorizado en Firebase (Authentication › Settings › Authorized domains).' };
      return { error: e?.message ?? 'No se pudo iniciar sesión con Google' };
    }
  };
  // ── Entrar con un código enviado al correo ────────────────────────────────
  // El correo de Timia vive en otro equipo, así que un enlace no sirve:
  // iniciaría sesión allí. Un código se lee allí y se teclea aquí.
  const pedirCodigo = async (email: string) => {
    try { await apiOtpPedir(email.trim().toLowerCase()); return {}; }
    catch (e: any) { return { error: e?.message ?? 'No se pudo enviar el código' }; }
  };
  const entrarConCodigo = async (email: string, code: string) => {
    try {
      const u = await apiOtpVerificar(email.trim().toLowerCase(), code.trim());
      if (!u) return { error: 'Código incorrecto o vencido' };
      await afterApiLogin({ ...(u as AuthUser), role: normalizeRole(u.role) });
      return {};
    } catch (e: any) { return { error: e?.message ?? 'Código incorrecto o vencido' }; }
  };

  const loginWithGoogle = async (credential: string) => {
    const r = await apiLoginGoogle(credential);
    if (r.user) { await afterApiLogin({ ...(r.user as AuthUser), role: normalizeRole(r.user.role) }); return {}; }
    return { error: r.error };
  };

  const logout = () => {
    setUser(null);
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    // La caché del estado compartido se va con la sesión: hasta ahora la base
    // entera seguía en el navegador después de cerrar.
    limpiarCacheLocal();
    // Sin sesión no hay nada que sincronizar: el sondeo se apaga al salir.
    detenerSondeo();
    if (persist.mode === 'api') { apiLogout(); signOutFirebase(); }
  };

  return (
    <AuthContext.Provider value={{ user, login, loginDemo, loginWithGoogle, loginWithFirebase, pedirCodigo, entrarConCodigo, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
