import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

/**
 * Fuente de las métricas del portal que sí tienen endpoint. Es un feature aparte de `dashboard` (los datos de ejemplo del
 * Inicio) porque la fuente se elige por feature: así cada uno tiene su clave en `featureOverrides`.
 */
export abstract class AnaliticaDataSource {
  /** Los números son de ejemplo, no medidos: cada panel lo avisa. */
  abstract readonly fuenteSimulada: boolean;

  /** De más a menos consultas. */
  abstract tramitesMasConsultados(consulta: ConsultaDeAnalitica): Observable<TramiteConsultadoVM[]>;

  /** De más a menos búsquedas, hayan tenido resultados o no. */
  abstract busquedasFrecuentes(consulta: ConsultaDeAnalitica): Observable<BusquedaFrecuenteVM[]>;

  /** De más a menos opiniones (no por porcentaje). */
  abstract satisfaccion(consulta: ConsultaDeAnalitica): Observable<SatisfaccionVM[]>;
}

export const ANALITICA_DS = new InjectionToken<AnaliticaDataSource>('ANALITICA_DS');
