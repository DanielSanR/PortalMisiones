import { ROLE_TO_SPANISH, UserRole } from '../enums/user-role.enum';
import { PERMISSION_PREREQUISITES } from '../constants/policy-overrides.constants';
import { AccessRule } from '../models/access-rule.model';
import { AuthUser } from '../models/auth.model';
import { humanizarCodigo } from './humanizar-codigo.utils';
import { organismoDeSesion } from './session.utils';

/** Lo mínimo de la sesión para evaluar autorización. */
export interface AuthzContext {
  permissions: string[];
  roles: UserRole[];
  /**
   * La sesión está atada a un organismo conocido (`scope: "organismo"` de `/api/auth/me`, G-2). Habilita
   * las reglas con `organismoPropio`. Ausente = `false` (backend anterior: todo como antes).
   */
  organismoPropio?: boolean;
  /** La sesión es de alcance global (`scope: "global"`). Ausente o desconocido = `false`. */
  alcanceGlobal?: boolean;
}

/** Contexto de autorización de una sesión. Única forma de armarlo: nav, guards, directiva y `can*` coinciden. */
export function authzContextDe(user: AuthUser | null | undefined): AuthzContext {
  return {
    permissions: user?.permissions ?? [],
    roles: user?.roles ?? [],
    organismoPropio: organismoDeSesion(user) !== null,
    alcanceGlobal: user?.scope === 'global',
  };
}

/**
 * ¿Puede ejecutar la acción? Debe tener el permiso Y —si la UI declara prerrequisitos— los permisos y
 * alguno de los roles que la pantalla necesita. Es la única función que conoce
 * `PERMISSION_PREREQUISITES`; nav, guards y botones la consumen (directa o vía `evaluateAccess`),
 * garantizando consistencia entre las 3 capas.
 */
export function canPerform(ctx: AuthzContext, permission: string): boolean {
  if (!ctx.permissions.includes(permission)) return false;
  const pre = PERMISSION_PREREQUISITES[permission];
  if (!pre) return true;
  const permisosOk = (pre.permissions ?? []).every((p) => ctx.permissions.includes(p));
  const rolesOk = !pre.roles?.length || pre.roles.some((r) => ctx.roles.includes(r));
  const alternativasOk = !pre.anyOf?.length || pre.anyOf.some((alt) => evaluateAccess(ctx, alt));
  return permisosOk && rolesOk && alternativasOk;
}

/** Evalúa una `AccessRule` (permiso primario + escape por rol + alternativas `anyOf`). Sin regla = permitido. */
export function evaluateAccess(ctx: AuthzContext, rule: AccessRule | undefined): boolean {
  if (!rule) return true;
  const perms = rule.permissions ?? [];
  const permOk =
    perms.length === 0
      ? true
      : rule.mode === 'all'
        ? perms.every((p) => canPerform(ctx, p))
        : perms.some((p) => canPerform(ctx, p));
  const roleOk = !rule.requireRoles?.length || rule.requireRoles.some((r) => ctx.roles.includes(r));
  const organismoOk = !rule.organismoPropio || ctx.organismoPropio === true;
  const alcanceOk = !rule.alcanceGlobal || ctx.alcanceGlobal === true;
  const alternativasOk = !rule.anyOf?.length || rule.anyOf.some((alt) => evaluateAccess(ctx, alt));
  return permOk && roleOk && organismoOk && alcanceOk && alternativasOk;
}

/**
 * Etiqueta de rol para display: rol canónico traducido, rol custom "prettified", o "Sin rol asignado".
 * La autorización NO depende de esto (es solo presentación).
 */
export function resolveRoleLabel(roleCodes: string[], role: UserRole | null): string {
  if (role) return ROLE_TO_SPANISH[role];
  return humanizarCodigo(roleCodes[0] ?? '', 'Sin rol asignado');
}
