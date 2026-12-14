import { FrequentSearchMetricDTO, SatisfactionMetricDTO, TopProcedureMetricDTO } from '../models/analitica.dto';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

/** `from` es un día del servidor (UTC). Sin `to`: el período llega hasta ahora. */
export function toAnalyticsQuery({ desde, organismoId, limite }: ConsultaDeAnalitica): Record<string, string | number> {
  return {
    from: desde.toISOString().slice(0, 10),
    ...(organismoId ? { organismId: organismoId } : {}),
    limit: limite,
  };
}

export function toTramiteConsultadoVM(dto: TopProcedureMetricDTO): TramiteConsultadoVM {
  return {
    tramiteId: dto.procedureId,
    titulo: dto.title,
    organismoId: dto.organismId,
    organismoNombre: dto.organismName,
    consultas: dto.views,
  };
}

export function toBusquedaFrecuenteVM(dto: FrequentSearchMetricDTO): BusquedaFrecuenteVM {
  return { termino: dto.searchTerm, busquedas: dto.searches };
}

export function toSatisfaccionVM(dto: SatisfactionMetricDTO): SatisfaccionVM {
  return {
    tramiteId: dto.procedureId,
    titulo: dto.title,
    organismoId: dto.organismId,
    organismoNombre: dto.organismName,
    opiniones: dto.totalResponses,
    utiles: dto.usefulResponses,
    porcentajeUtil: dto.satisfactionRate,
  };
}
