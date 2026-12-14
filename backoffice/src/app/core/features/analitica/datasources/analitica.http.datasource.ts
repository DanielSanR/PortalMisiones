import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';
import { ResponseDTO } from '@core/models/api-response.model';
import { sinDialogoGlobal } from '@core/interceptors/http-error.interceptor';
import { AnaliticaDataSource } from './analitica.datasource';
import { toAnalyticsQuery, toBusquedaFrecuenteVM, toSatisfaccionVM, toTramiteConsultadoVM } from '../mappers/analitica.mapper';
import { FrequentSearchMetricDTO, SatisfactionMetricDTO, TopProcedureMetricDTO } from '../models/analitica.dto';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

/**
 * DataSource real de `GET /api/analytics/*` (`VIEW_ANALYTICS`, backend `dev` @ `cd1c702`). Limitaciones del backend,
 * comprobadas en `e2e/tramos/06_inicio.py`:
 *  - Sin `e2e/backend-local/consultas-postgres.patch` responde 500 siempre: va en real solo en `environment.local.ts`.
 *  - `top-procedures` cuenta `metric_events`, donde nada escribe (las visitas van a `procedure_visit_logs`): vuelve vacío.
 *  - `frequent-searches` con `organismId` vuelve vacío: ninguna búsqueda queda asociada a un trámite.
 *  - No acota por organismo: con otro `organismId`, o sin él, entrega datos ajenos. El filtro del front no protege nada.
 * Cada panel muestra su error: van con `sinDialogoGlobal()`.
 */
@Injectable()
export class AnaliticaHttpDataSource extends AnaliticaDataSource {
  readonly fuenteSimulada = false;

  private readonly baseUrl = `${environment.apiBaseUrl}/api/analytics`;

  constructor(private http: HttpClient) {
    super();
  }

  tramitesMasConsultados(consulta: ConsultaDeAnalitica): Observable<TramiteConsultadoVM[]> {
    return this.leer<TopProcedureMetricDTO>('top-procedures', consulta).pipe(map((filas) => filas.map(toTramiteConsultadoVM)));
  }

  busquedasFrecuentes(consulta: ConsultaDeAnalitica): Observable<BusquedaFrecuenteVM[]> {
    return this.leer<FrequentSearchMetricDTO>('frequent-searches', consulta).pipe(map((filas) => filas.map(toBusquedaFrecuenteVM)));
  }

  satisfaccion(consulta: ConsultaDeAnalitica): Observable<SatisfaccionVM[]> {
    return this.leer<SatisfactionMetricDTO>('satisfaction', consulta).pipe(map((filas) => filas.map(toSatisfaccionVM)));
  }

  private leer<T>(metrica: string, consulta: ConsultaDeAnalitica): Observable<T[]> {
    return this.http
      .get<ResponseDTO<T[]>>(`${this.baseUrl}/${metrica}`, { ...sinDialogoGlobal(), params: toAnalyticsQuery(consulta) })
      .pipe(map((res) => res.data ?? []));
  }
}
