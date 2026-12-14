import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';
import { ResponseDTO } from '@core/models/api-response.model';
import { sinDialogoGlobal } from '@core/interceptors/http-error.interceptor';
import { AuditoriaDataSource } from './auditoria.datasource';
import { toActorVM, toAuditQuery, toPaginaVM } from '../mappers/auditoria.mapper';
import { ActorResponseDTO, AuditEventResponseDTO, PaginationResponseDTO } from '../models/auditoria.dto';
import { ActorVM, ConsultaDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';

/**
 * DataSource real de auditoría (backend `dev` @ `cd1c702`):
 *  - `buscar` → `GET /api/audit` (`hasRole('SUPERADMIN')`). `from` posterior a `to` → 400 `4012`.
 *    ⚠️ Sin `e2e/backend-local/consultas-postgres.patch` responde 500 siempre: por eso va en real solo en
 *    `environment.local.ts`.
 *  - `listarActores` → `GET /api/user` (`READ_USER`, que SUPERADMIN tiene). ⚠️ G-13: un usuario sin asignación de rol
 *    vigente hace fallar la lista entera con 403 `4029`; la pantalla sigue, sin los emails.
 * Los errores los muestra la pantalla (tabla y aviso): van con `sinDialogoGlobal()`.
 */
@Injectable()
export class AuditoriaHttpDataSource extends AuditoriaDataSource {
  readonly fuenteSimulada = false;

  private readonly auditUrl = `${environment.apiBaseUrl}/api/audit`;
  private readonly userUrl = `${environment.apiBaseUrl}/api/user`;

  constructor(private http: HttpClient) {
    super();
  }

  buscar(consulta: ConsultaDeAuditoria): Observable<PaginaDeAuditoriaVM> {
    return this.http
      .get<ResponseDTO<PaginationResponseDTO<AuditEventResponseDTO>>>(
        this.auditUrl, { ...sinDialogoGlobal(), params: { ...toAuditQuery(consulta) } },
      )
      .pipe(map((res) => toPaginaVM(res.data)));
  }

  listarActores(): Observable<ActorVM[]> {
    return this.http
      .get<ResponseDTO<ActorResponseDTO[]>>(this.userUrl, sinDialogoGlobal())
      .pipe(map((res) => (res.data ?? []).map(toActorVM)));
  }
}
