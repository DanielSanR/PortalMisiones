/** Superficie pública del feature asignaciones (asignación de plantillas a organismos, `ProcedureTemplateAssignment`). */
export { AsignacionesFacade } from './facades/asignaciones.facade';
export { AsignacionSolapadaError } from './domain/asignacion-solapada';
export { SinPermisoDeOrganismosError } from './domain/sin-permiso-de-organismos';
export type {
  AsignacionNueva, AsignacionOpcion, AsignacionOpciones, AsignacionVM, EstadoAsignacion,
} from './models/asignacion.vm';
export { provideAsignacionesFeature } from './asignaciones.providers';
