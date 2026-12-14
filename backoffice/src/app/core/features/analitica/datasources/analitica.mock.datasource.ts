import { Injectable } from '@angular/core';
import { Observable, delay, of } from 'rxjs';
import { AnaliticaDataSource } from './analitica.datasource';
import { MOCK_BUSQUEDAS, MOCK_SATISFACCION, MOCK_TRAMITES_CONSULTADOS } from './analitica.mock-data';
import { toBusquedaFrecuenteVM, toSatisfaccionVM, toTramiteConsultadoVM } from '../mappers/analitica.mapper';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

const DELAY = 200;

/**
 * Métricas de ejemplo. Viaja a producción mientras el backend no responda: no importar `core/mocks/mock-errors`
 * (`check:bundle`). Organismos ficticios y sin filtrar: un número inventado no se le atribuye a ningún organismo real.
 */
@Injectable()
export class AnaliticaMockDataSource extends AnaliticaDataSource {
  readonly fuenteSimulada = true;

  tramitesMasConsultados(consulta: ConsultaDeAnalitica): Observable<TramiteConsultadoVM[]> {
    return this.responder(MOCK_TRAMITES_CONSULTADOS.map(toTramiteConsultadoVM), consulta);
  }

  busquedasFrecuentes(consulta: ConsultaDeAnalitica): Observable<BusquedaFrecuenteVM[]> {
    return this.responder(MOCK_BUSQUEDAS.map(toBusquedaFrecuenteVM), consulta);
  }

  satisfaccion(consulta: ConsultaDeAnalitica): Observable<SatisfaccionVM[]> {
    return this.responder(MOCK_SATISFACCION.map(toSatisfaccionVM), consulta);
  }

  private responder<T>(filas: T[], { limite }: ConsultaDeAnalitica): Observable<T[]> {
    return of(filas.slice(0, limite)).pipe(delay(DELAY));
  }
}
