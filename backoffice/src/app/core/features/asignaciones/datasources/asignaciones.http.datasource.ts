import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';
import { ResponseDTO } from '@core/models/api-response.model';
import { sinDialogoGlobal } from '@core/interceptors/http-error.interceptor';
import { AsignacionesDataSource } from './asignaciones.datasource';
import { AdopcionCreadaDTO, AsignacionesFiltro, ProcedureTemplateAssignmentResponseDTO } from '../models/asignacion.dto';
import { toAsignacion, toAsignacionRequest } from '../mappers/asignaciones.mapper';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';

/**
 * Implementación HTTP real (permisos `*_ADOPTION`; asignar, editar y revocar exigen además rol SUPERADMIN o
 * ADMIN_BACKOFFICE). Nada abre el diálogo global de error: la lista, los diálogos y las confirmaciones cuentan su propio fallo.
 */
@Injectable()
export class AsignacionesHttpDataSource extends AsignacionesDataSource {
  private readonly apiUrl = `${environment.apiBaseUrl}/api/procedure-template-assignment`;

  constructor(private http: HttpClient) {
    super();
  }

  list(filtro: AsignacionesFiltro = {}): Observable<Asignacion[]> {
    let params = new HttpParams();
    if (filtro.plantillaId) params = params.set('procedureTemplateId', filtro.plantillaId);
    if (filtro.organismoId) params = params.set('organismId', filtro.organismoId);
    return this.http
      .get<ResponseDTO<ProcedureTemplateAssignmentResponseDTO[]>>(this.apiUrl, { params, ...sinDialogoGlobal() })
      .pipe(map((res) => (res.data ?? []).map(toAsignacion)));
  }

  getById(id: string): Observable<Asignacion> {
    return this.http
      .get<ResponseDTO<ProcedureTemplateAssignmentResponseDTO>>(this.url(id), sinDialogoGlobal())
      .pipe(map((res) => toAsignacion(res.data)));
  }

  create(form: AsignacionFormValue): Observable<Asignacion> {
    return this.http
      .post<ResponseDTO<ProcedureTemplateAssignmentResponseDTO>>(this.apiUrl, toAsignacionRequest(form), sinDialogoGlobal())
      .pipe(map((res) => toAsignacion(res.data)));
  }

  update(id: string, form: AsignacionFormValue): Observable<Asignacion> {
    return this.http
      .put<ResponseDTO<ProcedureTemplateAssignmentResponseDTO>>(this.url(id), toAsignacionRequest(form), sinDialogoGlobal())
      .pipe(map((res) => toAsignacion(res.data)));
  }

  revocar(id: string): Observable<void> {
    return this.http.delete<ResponseDTO<void>>(this.url(id), sinDialogoGlobal()).pipe(map(() => void 0));
  }

  adoptar(id: string): Observable<string> {
    return this.http
      .post<ResponseDTO<AdopcionCreadaDTO>>(`${this.url(id)}/adopt`, null, sinDialogoGlobal())
      .pipe(map((res) => res.data.id));
  }

  private url(id: string): string {
    return `${this.apiUrl}/${encodeURIComponent(id)}`;
  }
}
