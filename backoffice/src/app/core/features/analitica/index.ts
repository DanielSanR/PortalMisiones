/** Superficie pública del feature analítica (métricas del portal que se ven en el Inicio). */
export { AnaliticaFacade } from './facades/analitica.facade';
export type { BusquedaFrecuenteVM, MetricaVM, SatisfaccionVM, TramiteConsultadoVM } from './models/analitica.vm';
export { provideAnaliticaFeature } from './analitica.providers';
