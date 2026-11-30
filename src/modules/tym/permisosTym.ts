import { adminStore, type AdminUser } from '../../lib/adminStore';
import { canInProject } from '../../lib/permissions';
import { persist } from '../../lib/persist';

export type UsuarioPermisosTym = Pick<AdminUser, 'id' | 'role' | 'projectIds'>;

export type PermisoPropioTym =
  | 'tym.items.create_own'
  | 'tym.items.edit_own'
  | 'tym.items.delete_own'
  | 'tym.progress.update_own'
  | 'tym.status.update_own'
  | 'tym.incidents.manage_own'
  | 'tym.complete_own'
  | 'tym.documentation.own';

export type PermisoCualquieraTym =
  | 'tym.items.create_any'
  | 'tym.items.edit_any'
  | 'tym.items.delete_any'
  | 'tym.progress.update_any'
  | 'tym.status.update_any'
  | 'tym.incidents.manage_any'
  | 'tym.complete_any'
  | 'tym.documentation.any';

export const PARES_PERMISOS_TYM: ReadonlyArray<readonly [PermisoPropioTym, PermisoCualquieraTym]> = [
  ['tym.items.create_own', 'tym.items.create_any'],
  ['tym.items.edit_own', 'tym.items.edit_any'],
  ['tym.items.delete_own', 'tym.items.delete_any'],
  ['tym.progress.update_own', 'tym.progress.update_any'],
  ['tym.status.update_own', 'tym.status.update_any'],
  ['tym.incidents.manage_own', 'tym.incidents.manage_any'],
  ['tym.complete_own', 'tym.complete_any'],
  ['tym.documentation.own', 'tym.documentation.any'],
];

export const REQUISITOS_API_TYM: Readonly<Record<string, string[]>> = {
  'tym.items.create_own': ['plan.edit_progress', 'tasks.manage'],
  'tym.items.create_any': ['plan.edit_progress', 'tasks.manage'],
  'tym.items.edit_own': ['plan.edit_progress', 'tasks.manage'],
  'tym.items.edit_any': ['plan.edit_progress', 'tasks.manage'],
  'tym.items.delete_own': ['plan.edit_progress', 'tasks.manage'],
  'tym.items.delete_any': ['plan.edit_progress', 'tasks.manage'],
  'tym.progress.update_own': ['plan.edit_progress'],
  'tym.progress.update_any': ['plan.edit_progress'],
  'tym.status.update_own': ['plan.edit_progress', 'tasks.update_status'],
  'tym.status.update_any': ['plan.edit_progress', 'tasks.update_status'],
  'tym.incidents.manage_own': ['plan.edit_progress', 'tasks.update_status'],
  'tym.incidents.manage_any': ['plan.edit_progress', 'tasks.update_status'],
  'tym.complete_own': ['plan.edit_progress', 'tasks.update_status'],
  'tym.complete_any': ['plan.edit_progress', 'tasks.update_status'],
  'tym.assign': ['tasks.assign'],
  'tym.documentation.own': ['tasks.comment', 'tasks.link'],
  'tym.documentation.any': ['tasks.comment', 'tasks.link'],
};

function proyectoTym(projectId: string) {
  return adminStore.getProjects().find(p => p.id === projectId && p.active && p.tipo === 'tym');
}

export function puedeAccederTym(usuario: UsuarioPermisosTym | null | undefined, projectId: string): boolean {
  return !!usuario && !!proyectoTym(projectId) && canInProject(usuario, 'tym.access', projectId);
}

export function puedeTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  permiso: string,
): boolean {
  return puedeAccederTym(usuario, projectId) && canInProject(usuario, permiso, projectId);
}

export function puedeVerTrabajoTym(usuario: UsuarioPermisosTym | null | undefined, projectId: string): boolean {
  return puedeTym(usuario, projectId, 'tym.work.view_own')
    || puedeTym(usuario, projectId, 'tym.work.view_all');
}

export function consultaAmpliadaPorPermisoTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
): boolean {
  return puedeTym(usuario, projectId, 'tym.work.view_all');
}

export function puedeOperarTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  responsableId: string | undefined,
  permisoPropio: PermisoPropioTym,
  permisoCualquiera: PermisoCualquieraTym,
): boolean {
  if (!usuario || !puedeAccederTym(usuario, projectId)) return false;
  if (canInProject(usuario, permisoCualquiera, projectId)) return true;
  return responsableId === usuario.id && canInProject(usuario, permisoPropio, projectId);
}

export function puedeCrearParaTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  responsableId: string,
): boolean {
  return puedeOperarTym(
    usuario,
    projectId,
    responsableId,
    'tym.items.create_own',
    'tym.items.create_any',
  );
}

export function puedeAsignarTym(usuario: UsuarioPermisosTym | null | undefined, projectId: string): boolean {
  return puedeTym(usuario, projectId, 'tym.assign');
}

export function cumplePermisoApiTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  permisoGenerico: string,
): boolean {
  return persist.mode !== 'api' || (!!usuario && canInProject(usuario, permisoGenerico, projectId));
}

export function integrantesAsignablesTym(projectId: string): AdminUser[] {
  return adminStore.getUsers().filter(usuario =>
    usuario.active
    && usuario.projectIds.includes(projectId)
    && puedeAccederTym(usuario, projectId)
    && puedeTym(usuario, projectId, 'tym.work.participate'));
}

export function proyectosAccesiblesTym(usuario: UsuarioPermisosTym | null | undefined) {
  return adminStore.getProjects().filter(proyecto =>
    proyecto.active && proyecto.tipo === 'tym' && puedeAccederTym(usuario, proyecto.id));
}
