import { UserRole } from '../enums/user-role.enum';

/**
 * Regla de acceso declarativa, reutilizada por el nav y por `accessGuard` (misma evaluación).
 * - `permissions`: acciones que habilitan (any-of por defecto; `mode:'all'` = todas). Fuente primaria.
 * - `requireRoles`: escape para secciones sin permiso atómico (ej. Auditoría, Permisos) → exige rol.
 * - `anyOf`: además, debe cumplirse AL MENOS UNA de estas sub-reglas (alternativas, p. ej. "tiene
 *   `READ_ORGANISM` o es admin provincial"; ver `CREAR_ETIQUETA_ACCESS`). Vacío/ausente = sin condición.
 * - `organismoPropio`: exige que la sesión esté atada a un organismo conocido (`scope: "organismo"` de
 *   `/api/auth/me`). Pensado como alternativa de `anyOf`: "puede leer organismos O ya tiene el suyo".
 * - `alcanceGlobal`: exige que la sesión sea de alcance global (`scope: "global"`). Con el alcance desconocido NO se
 *   cumple: no se ofrece algo que el backend puede rechazar.
 * Sin regla (`undefined`) = accesible para cualquier usuario autenticado (ej. Dashboard/Home).
 */
export interface AccessRule {
  permissions?: string[];
  mode?: 'any' | 'all';
  requireRoles?: UserRole[];
  anyOf?: AccessRule[];
  organismoPropio?: boolean;
  alcanceGlobal?: boolean;
}
