import { Injectable } from '@angular/core';
import { Observable, delay, of, throwError } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { AuditoriaDataSource } from './auditoria.datasource';
import { MOCK_ACTORES, MOCK_EVENTOS } from './auditoria.mock-data';
import { toActorVM, toAuditQuery, toPaginaVM } from '../mappers/auditoria.mapper';
import { ActorVM, ConsultaDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';

const DELAY = 200;
const TAMANO_MAXIMO = 50;

const igual = (a: string, b: string | undefined): boolean => !b || a.toLowerCase() === b.toLowerCase();

/**
 * Auditoría en memoria, con las reglas de `AuditService.search`: filtros sin distinguir mayúsculas, fechas
 * inclusivas, del más nuevo al más viejo, páginas desde 0 de hasta 50 eventos y 400 `4012` si el pedido no es válido.
 */
@Injectable()
export class AuditoriaMockDataSource extends AuditoriaDataSource {
  readonly fuenteSimulada = true;

  buscar(consulta: ConsultaDeAuditoria): Observable<PaginaDeAuditoriaVM> {
    const q = toAuditQuery(consulta);
    if (q.page < 0 || q.size < 1 || (q.from && q.to && q.from > q.to)) {
      // Sin `core/mocks/mock-errors`: este mock viaja a producción y lo arrastraría (`check:bundle`).
      return throwError(() => ({ status: 400, error: { code: API_CODES.VALIDATION, message: 'Error de validación' } }));
    }

    // Las fechas son ISO sin zona, del mismo reloj: se comparan como texto.
    const eventos = MOCK_EVENTOS
      .filter((e) => igual(e.entityType, q.entityType) && igual(e.action, q.action))
      .filter((e) => !q.actorUserId || e.actorUserId === q.actorUserId)
      .filter((e) => (!q.from || (e.createdAt ?? '') >= q.from) && (!q.to || (e.createdAt ?? '') <= q.to))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

    const size = Math.min(q.size, TAMANO_MAXIMO);
    const totalPages = Math.ceil(eventos.length / size);
    return of(toPaginaVM({
      content: eventos.slice(q.page * size, (q.page + 1) * size),
      pageNumber: q.page,
      pageSize: size,
      totalElements: eventos.length,
      totalPages,
      last: q.page >= totalPages - 1,
    })).pipe(delay(DELAY));
  }

  listarActores(): Observable<ActorVM[]> {
    return of(MOCK_ACTORES.map(toActorVM)).pipe(delay(DELAY));
  }
}
