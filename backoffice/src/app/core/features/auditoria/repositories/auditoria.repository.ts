import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AUDITORIA_DS, AuditoriaDataSource } from '../datasources/auditoria.datasource';
import { ActorVM, ConsultaDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';

/** Repositorio de auditoría. Inyecta el DataSource vía token. */
@Injectable({ providedIn: 'root' })
export class AuditoriaRepository {
  constructor(@Inject(AUDITORIA_DS) private ds: AuditoriaDataSource) {}

  /** Capacidad de la fuente: ver `AuditoriaDataSource.fuenteSimulada`. */
  get fuenteSimulada(): boolean {
    return this.ds.fuenteSimulada;
  }

  buscar(consulta: ConsultaDeAuditoria): Observable<PaginaDeAuditoriaVM> {
    return this.ds.buscar(consulta);
  }

  listarActores(): Observable<ActorVM[]> {
    return this.ds.listarActores();
  }
}
