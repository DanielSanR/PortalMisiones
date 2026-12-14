import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { FEEDBACK_DS, FeedbackDataSource } from '../datasources/feedback.datasource';
import { DecisionDeModeracion, FiltrosDeOpiniones, Opinion } from '../models/feedback.vm';

/** Repositorio del feedback ciudadano. Inyecta el DataSource vía token. */
@Injectable({ providedIn: 'root' })
export class FeedbackRepository {
  constructor(@Inject(FEEDBACK_DS) private ds: FeedbackDataSource) {}

  /** Capacidad de la fuente: ver `FeedbackDataSource.fuenteSimulada`. */
  get fuenteSimulada(): boolean {
    return this.ds.fuenteSimulada;
  }

  list(filtros: FiltrosDeOpiniones): Observable<Opinion[]> {
    return this.ds.list(filtros);
  }

  moderar(id: string, decision: DecisionDeModeracion): Observable<Opinion> {
    return this.ds.moderar(id, decision);
  }
}
