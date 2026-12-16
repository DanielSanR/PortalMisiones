/**
 * Para asignar hay que elegir un organismo y la sesión no puede leerlos (`READ_ORGANISM`, que hoy ADMIN_BACKOFFICE no tiene). No
 * se llega a pedir el catálogo: reintentar no sirve.
 */
export class SinPermisoDeOrganismosError extends Error {
  constructor() {
    super('Sin permiso para ver los organismos');
  }
}
