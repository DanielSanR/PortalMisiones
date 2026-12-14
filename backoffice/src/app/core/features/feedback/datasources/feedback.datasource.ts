import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { DecisionDeModeracion, FiltrosDeOpiniones, Opinion } from '../models/feedback.vm';

/** Fuente de datos del feedback ciudadano. Las opiniones se crean desde el portal: acá solo se leen y se moderan. */
export abstract class FeedbackDataSource {
  /** Las opiniones son de ejemplo, no las que envió la ciudadanía: la pantalla lo avisa. */
  abstract readonly fuenteSimulada: boolean;

  /** Todas las que cumplen los filtros (no pagina), de la más vieja a la más nueva. */
  abstract list(filtros: FiltrosDeOpiniones): Observable<Opinion[]>;

  /** Aprueba o rechaza, esté en el estado que esté: ninguna fuente rechaza una opinión ya moderada. */
  abstract moderar(id: string, decision: DecisionDeModeracion): Observable<Opinion>;
}

export const FEEDBACK_DS = new InjectionToken<FeedbackDataSource>('FEEDBACK_DS');
