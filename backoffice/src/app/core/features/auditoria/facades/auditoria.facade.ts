import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AuditoriaRepository } from '../repositories/auditoria.repository';
import { ActorVM, ConsultaDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';

/**
 * Facade de Auditoría. No guarda estado: filtros y paginado los resuelve el servidor en cada consulta, y la página
 * vigente es de la pantalla que la pidió.
 */
@Injectable({ providedIn: 'root' })
export class AuditoriaFacade {
  constructor(private auditoria: AuditoriaRepository) {}

  /** Los eventos son de ejemplo (la fuente no es el backend): la pantalla lo avisa. */
  get fuenteSimulada(): boolean {
    return this.auditoria.fuenteSimulada;
  }

  buscar(consulta: ConsultaDeAuditoria): Observable<PaginaDeAuditoriaVM> {
    return this.auditoria.buscar(consulta);
  }

  /** Los posibles autores, ordenados por email (para el filtro y para ponerle nombre a cada `actorId`). */
  getActores(): Observable<ActorVM[]> {
    return this.auditoria.listarActores().pipe(
      map((actores) => [...actores].sort((a, b) => a.email.localeCompare(b.email, 'es-AR'))),
    );
  }
}
