import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';
import { ResponseDTO } from '@core/models/api-response.model';
import { sinDialogoGlobal } from '@core/interceptors/http-error.interceptor';
import { FeedbackDataSource } from './feedback.datasource';
import { toFeedbackQuery, toOpinion } from '../mappers/feedback.mapper';
import { ProcedureFeedbackResponseDTO } from '../models/feedback.dto';
import { DecisionDeModeracion, FiltrosDeOpiniones, Opinion } from '../models/feedback.vm';

/** Segmento de la URL de cada decisión. Para el backend, "moderate" es aprobar. */
const RUTA_DE_DECISION: Record<DecisionDeModeracion, string> = { aprobar: 'moderate', rechazar: 'reject' };

/**
 * DataSource real del feedback ciudadano (`/api/procedure-feedback`, backend `dev` @ `cd1c702`). Los tres endpoints
 * exigen rol SUPERADMIN o ADMIN_BACKOFFICE **y** `MODERATE_FEEDBACK` (`MODERAR_FEEDBACK_ACCESS`).
 * - Moderar no lleva cuerpo y vale desde cualquier estado: una opinión aprobada se puede rechazar y al revés (la última
 *   decisión gana), y ninguna vuelve a pendiente. Con un id que no existe → 404 `4073`.
 * Los errores los muestra la pantalla (tabla y confirmación): van con `sinDialogoGlobal()`.
 */
@Injectable()
export class FeedbackHttpDataSource extends FeedbackDataSource {
  readonly fuenteSimulada = false;
  private readonly apiUrl = `${environment.apiBaseUrl}/api/procedure-feedback`;

  constructor(private http: HttpClient) {
    super();
  }

  list(filtros: FiltrosDeOpiniones): Observable<Opinion[]> {
    return this.http
      .get<ResponseDTO<ProcedureFeedbackResponseDTO[]>>(
        this.apiUrl, { ...sinDialogoGlobal(), params: { ...toFeedbackQuery(filtros) } },
      )
      .pipe(map((res) => (res.data ?? []).map(toOpinion)));
  }

  moderar(id: string, decision: DecisionDeModeracion): Observable<Opinion> {
    return this.http
      .post<ResponseDTO<ProcedureFeedbackResponseDTO>>(
        `${this.apiUrl}/${encodeURIComponent(id)}/${RUTA_DE_DECISION[decision]}`, null, sinDialogoGlobal(),
      )
      .pipe(map((res) => toOpinion(res.data)));
  }
}
