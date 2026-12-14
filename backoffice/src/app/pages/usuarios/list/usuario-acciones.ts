import { UserRole } from '@core/enums/user-role.enum';

/**
 * Textos y reglas de las acciones de cuenta del menú de una fila de usuarios (activar, desactivar, eliminar,
 * cambiar contraseña). Funciones puras, al lado de la única pantalla que las usa (`usuarios-list`).
 */

/** Cuentas que el backend protege (PPDT-5.1, 403 `4029`). */
const ROLES_PRIVILEGIADOS: readonly UserRole[] = [UserRole.SUPERADMIN, UserRole.ADMIN_BACKOFFICE];

const esPrivilegiado = (rol: UserRole | null | undefined): boolean => !!rol && ROLES_PRIVILEGIADOS.includes(rol);

/**
 * ¿Se ofrece "Cambiar contraseña"? La de una cuenta privilegiada no se cambia desde el panel, opere quien opere
 * (`UserController.changeUserPassword`).
 */
export function ofreceCambioDePassword(rol: UserRole | null | undefined): boolean {
  return !esPrivilegiado(rol);
}

/**
 * ¿Se ofrecen cambiar el email, activar, desactivar y eliminar? Misma regla que `UserService.validateUserAccess`, que
 * mira el rol de quien opera además del permiso: un Super Administrador gestiona todas; un Administrador de Backoffice,
 * las que no son privilegiadas (tampoco la propia); un Administrador de Organismo, las de su organismo (las únicas que
 * lista); cualquier otro rol, ninguna. Si el rol cambió después de cargar la lista, el 403 se cuenta con texto propio
 * (`usuario-accion-error.ts`).
 */
export function ofreceGestionDeCuenta(operador: UserRole | null | undefined, rol: UserRole | null | undefined): boolean {
  switch (operador) {
    case UserRole.SUPERADMIN:
    case UserRole.ADMIN_ORGANIZATION: return true;
    case UserRole.ADMIN_BACKOFFICE: return !esPrivilegiado(rol);
    default: return false;
  }
}

/** Lo que dice la confirmación de activar o desactivar una cuenta, y el aviso al terminar. */
export interface ConfirmacionDeEstado {
  title: string;
  message: string;
  danger: boolean;
  confirmText: string;
  busyText: string;
  exito: string;
}

/** Confirmación de pasar la cuenta de `nombre` a `activo`: cuenta la consecuencia real (desactivar no borra). */
export function confirmacionDeEstado(nombre: string, activo: boolean): ConfirmacionDeEstado {
  return activo
    ? {
        title: '¿Activar la cuenta?',
        message: `${nombre} volverá a poder ingresar al backoffice con los permisos de su rol.`,
        danger: false,
        confirmText: 'Sí, activar',
        busyText: 'Activando…',
        exito: 'Cuenta activada',
      }
    : {
        title: '¿Desactivar la cuenta?',
        message: `${nombre} dejará de poder ingresar al backoffice. La cuenta se conserva y podés volver a activarla cuando quieras.`,
        danger: true,
        confirmText: 'Sí, desactivar',
        busyText: 'Desactivando…',
        exito: 'Cuenta desactivada',
      };
}

/** Mensaje de la confirmación de borrado definitivo: no hay vuelta atrás, y se ofrece la alternativa de desactivar. */
export function mensajeDeEliminar(nombre: string): string {
  return `Se borrará ${nombre} con todos sus datos y no se puede deshacer. Si solo querés quitarle el acceso, desactivá la cuenta.`;
}
