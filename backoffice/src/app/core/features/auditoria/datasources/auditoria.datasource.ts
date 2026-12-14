import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { ActorVM, ConsultaDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';

/** Fuente de datos de auditoría. Solo lectura: los eventos los registra el backend. No hay consulta por id. */
export abstract class AuditoriaDataSource {
  /** Los eventos son de ejemplo, no los registrados de verdad: la pantalla lo avisa. */
  abstract readonly fuenteSimulada: boolean;

  /** Una página de eventos, del más nuevo al más viejo. */
  abstract buscar(consulta: ConsultaDeAuditoria): Observable<PaginaDeAuditoriaVM>;

  /**
   * Los usuarios que pueden figurar como autores, en un solo pedido. Sale de esta fuente y no del feature `usuarios`
   * porque los eventos los referencian por id: con auditoría en mock y usuarios en real no coincidiría ninguno.
   */
  abstract listarActores(): Observable<ActorVM[]>;
}

export const AUDITORIA_DS = new InjectionToken<AuditoriaDataSource>('AUDITORIA_DS');
