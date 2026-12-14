/** Superficie pública del feature auditoría. */
export { AuditoriaFacade } from './facades/auditoria.facade';
export type {
  ActorVM,
  ConsultaDeAuditoria,
  DatosAuditados,
  EventoDeAuditoriaVM,
  FiltrosDeAuditoria,
  PaginaDeAuditoriaVM,
} from './models/auditoria.vm';
export { provideAuditoriaFeature } from './auditoria.providers';
