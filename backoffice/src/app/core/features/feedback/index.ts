/** Superficie pública del feature feedback. */
export { FeedbackFacade } from './facades/feedback.facade';
export { OpinionYaModeradaError } from './domain/opinion-errores';
export type {
  DecisionDeModeracion, EstadoDeNombres, EstadoDeOpinion, FiltrosDeOpiniones, NombresDisponibles, OpinionVM,
} from './models/feedback.vm';
export { provideFeedbackFeature } from './feedback.providers';
