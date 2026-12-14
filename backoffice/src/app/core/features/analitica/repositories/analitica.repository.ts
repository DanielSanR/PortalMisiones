import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ANALITICA_DS, AnaliticaDataSource } from '../datasources/analitica.datasource';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

/** Repositorio de analítica. Inyecta el DataSource vía token. */
@Injectable({ providedIn: 'root' })
export class AnaliticaRepository {
  constructor(@Inject(ANALITICA_DS) private ds: AnaliticaDataSource) {}

  /** Capacidad de la fuente: ver `AnaliticaDataSource.fuenteSimulada`. */
  get fuenteSimulada(): boolean {
    return this.ds.fuenteSimulada;
  }

  tramitesMasConsultados(consulta: ConsultaDeAnalitica): Observable<TramiteConsultadoVM[]> {
    return this.ds.tramitesMasConsultados(consulta);
  }

  busquedasFrecuentes(consulta: ConsultaDeAnalitica): Observable<BusquedaFrecuenteVM[]> {
    return this.ds.busquedasFrecuentes(consulta);
  }

  satisfaccion(consulta: ConsultaDeAnalitica): Observable<SatisfaccionVM[]> {
    return this.ds.satisfaccion(consulta);
  }
}
