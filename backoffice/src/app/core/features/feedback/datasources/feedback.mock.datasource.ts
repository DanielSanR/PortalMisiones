import { Injectable } from '@angular/core';
import { Observable, delay, of } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeNegocio } from '@core/mocks/mock-errors';
import { FeedbackDataSource } from './feedback.datasource';
import { MOCK_OPINIONES } from './feedback.mock-data';
import { toFeedbackQuery, toOpinion } from '../mappers/feedback.mapper';
import { DecisionDeModeracion, FiltrosDeOpiniones, Opinion } from '../models/feedback.vm';

const DELAY = 200;

/**
 * Feedback en memoria, con las reglas de `ProcedureFeedbackService`: filtros por estado, organismo y ficha, de la más
 * vieja a la más nueva; se modera desde cualquier estado y un id que no existe da 404 `4073`.
 */
@Injectable()
export class FeedbackMockDataSource extends FeedbackDataSource {
  readonly fuenteSimulada = true;
  private data = [...MOCK_OPINIONES];

  list(filtros: FiltrosDeOpiniones): Observable<Opinion[]> {
    const q = toFeedbackQuery(filtros);
    const opiniones = this.data
      .filter((o) => o.moderationStatus === q.status)
      .filter((o) => (!q.organismId || o.organismId === q.organismId) && (!q.otlId || o.otlId === q.otlId))
      .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
    return of(opiniones.map(toOpinion)).pipe(delay(DELAY));
  }

  moderar(id: string, decision: DecisionDeModeracion): Observable<Opinion> {
    const actual = this.data.find((o) => o.id === id);
    if (!actual) return errorDeNegocio(API_CODES.ENTITY_NOT_FOUND, `El objeto Feedback con el identificador ${id} no existe.`);
    const moderada = {
      ...actual,
      moderationStatus: decision === 'aprobar' ? 'APPROVED' as const : 'REJECTED' as const,
      reviewedById: 'usr-1',
      reviewedAt: new Date().toISOString().slice(0, -1), // UTC sin zona, como el backend
    };
    this.data = this.data.map((o) => (o.id === id ? moderada : o));
    return of(toOpinion(moderada)).pipe(delay(DELAY));
  }
}
