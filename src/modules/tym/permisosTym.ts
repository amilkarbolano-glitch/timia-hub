import { adminStore, type AdminUser } from '../../lib/adminStore';
import { canInProject, hasPermission } from '../../lib/permissions';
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

/**
 * Los únicos permisos T&M que siguen existiendo, acordado con Omar por correo
 * el 1 de diciembre de 2026. Cualquier otro id 'tym.*' que llegue aquí dejó de
 * ser un permiso: lo puede hacer cualquiera que tenga acceso al módulo.
 */
export const PERMISOS_TYM_VIGENTES: ReadonlySet<string> = new Set([
  'tym.access', 'tym.assign', 'tym.work.view_all', 'tym.items.delete_any',
  // Estos dos tienen que estar aquí sí o sí: lo que no figure en esta lista
  // se le concede a cualquiera que tenga acceso al módulo, así que omitirlos
  // le daría al desarrollador T&M el alta de proyectos y el reparto de equipo.
  'tym.projects.create', 'tym.team.assign', 'tym.roles.manage',
]);

function proyectoTym(projectId: string) {
  return adminStore.getProjects().find(p => p.id === projectId && p.active && p.tipo === 'tym');
}

export function puedeAccederTym(usuario: UsuarioPermisosTym | null | undefined, projectId: string): boolean {
  const proyecto = proyectoTym(projectId);
  if (!usuario || !proyecto) return false;
  // Quien monta el frente pertenece a él por definición. Sin esto, el líder
  // creaba el proyecto y la pantalla siguiente lo echaba: canInProject exige
  // figurar en projectIds, y a un proyecto recién creado todavía no pertenece
  // nadie. El servidor aplica la misma excepción con createdBy.
  if (proyecto.createdBy && proyecto.createdBy === usuario.id) {
    return hasPermission(usuario.role, 'tym.access');
  }
  return canInProject(usuario, 'tym.access', projectId);
}

export function puedeTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  permiso: string,
): boolean {
  if (!puedeAccederTym(usuario, projectId)) return false;
  // Ver el Kanban, el histórico, el dashboard, generar el reporte o configurar
  // el seguimiento dejaron de ser permisos: basta con estar dentro del módulo.
  if (permiso.startsWith('tym.') && !PERMISOS_TYM_VIGENTES.has(permiso)) return true;
  // Misma excepción que en puedeAccederTym: canInProject exige figurar en
  // projectIds, y al frente que uno acaba de montar todavía no pertenece nadie.
  // Sin esto el creador entraba al proyecto pero no podía crear ni una tarea.
  const proyecto = proyectoTym(projectId);
  if (proyecto?.createdBy && proyecto.createdBy === usuario!.id) {
    return hasPermission(usuario!.role, permiso);
  }
  return canInProject(usuario, permiso, projectId);
}

export function puedeVerTrabajoTym(usuario: UsuarioPermisosTym | null | undefined, projectId: string): boolean {
  // Quien entra al módulo ve su propio trabajo; tym.work.view_all es lo que
  // además le deja ver el de los demás (consultaAmpliadaPorPermisoTym).
  return puedeAccederTym(usuario, projectId);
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
  _permisoPropio: PermisoPropioTym,
  permisoCualquiera: PermisoCualquieraTym,
): boolean {
  if (!usuario || !puedeAccederTym(usuario, projectId)) return false;
  // Crear, editar, avanzar, cambiar estado, gestionar incidencias, finalizar y
  // documentar ya no se controlan: quien entra al módulo puede hacerlo, propio
  // o ajeno. Lo único que sobrevive es borrar lo de otra persona.
  if (permisoCualquiera !== 'tym.items.delete_any') return true;
  if (responsableId === usuario.id) return true;
  return canInProject(usuario, 'tym.items.delete_any', projectId);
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

/**
 * ¿La API va a aceptar esta escritura? Sirve para no ofrecer en pantalla algo
 * que el servidor rechazaría.
 *
 * Dentro de un frente T&M la respuesta ya no depende de los permisos clásicos:
 * el tablero y la estructura de un proyecto de tipo T&M se escriben con
 * tym.access (TYM_SHARED_KEYS, en el servidor). Preguntar por tasks.comment o
 * tasks.update_status ahí dejaba a un líder T&M sin comentar, sin adjuntar
 * enlaces y sin mover estados, porque esos permisos son de la otra capa y no
 * los tiene ni debe tenerlos.
 */
export function cumplePermisoApiTym(
  usuario: UsuarioPermisosTym | null | undefined,
  projectId: string,
  permisoGenerico: string,
): boolean {
  if (persist.mode !== 'api') return true;
  if (!usuario) return false;
  if (proyectoTym(projectId)) return puedeAccederTym(usuario, projectId);
  return canInProject(usuario, permisoGenerico, projectId);
}

export function integrantesAsignablesTym(projectId: string): AdminUser[] {
  return adminStore.getUsers().filter(usuario =>
    usuario.active
    && usuario.projectIds.includes(projectId)
    && puedeAccederTym(usuario, projectId));
}

export function proyectosAccesiblesTym(usuario: UsuarioPermisosTym | null | undefined) {
  return adminStore.getProjects().filter(proyecto =>
    proyecto.active && proyecto.tipo === 'tym' && puedeAccederTym(usuario, proyecto.id));
}
