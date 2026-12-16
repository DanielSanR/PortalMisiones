import { Params } from '@angular/router';

/** Ruta de "Asignaciones" (`pages.module.ts`), para navegar sin repetir strings. */
export const RUTA_LISTA_ASIGNACIONES = '/dashboard/tramites/asignaciones';

/** Query params con los que la lista abre acotada, para los enlaces desde otras pantallas. */
export const PARAM_ASIGNACION = 'asignacion';
export const PARAM_PLANTILLA = 'plantilla';

export const soloLaAsignacion = (id: string): Params => ({ [PARAM_ASIGNACION]: id });
export const soloDeLaPlantilla = (plantillaId: string): Params => ({ [PARAM_PLANTILLA]: plantillaId });
