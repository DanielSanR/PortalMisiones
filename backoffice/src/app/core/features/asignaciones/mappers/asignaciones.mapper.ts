import { parseLocalDateTime, toLocalDateTime } from '@core/utils/local-date-time.utils';
import { ProcedureTemplateAssignmentRequestDTO, ProcedureTemplateAssignmentResponseDTO } from '../models/asignacion.dto';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';

/** Respuesta → asignación (sin nombres ni estado a mostrar: los pone el facade). */
export function toAsignacion(dto: ProcedureTemplateAssignmentResponseDTO): Asignacion {
  return {
    id: dto.id,
    plantillaId: dto.procedureTemplateId,
    organismoId: dto.organismId,
    activa: dto.active,
    vigenteDesde: parseLocalDateTime(dto.effectiveFrom),
    vigenteHasta: dto.effectiveTo ? parseLocalDateTime(dto.effectiveTo) : null,
    estadoDeAdopcion: dto.adoptionStatus,
  };
}

/** Form → request. Las fechas se mandan tal cual, como `LocalDateTime` sin zona. */
export function toAsignacionRequest(form: AsignacionFormValue): ProcedureTemplateAssignmentRequestDTO {
  return {
    procedureTemplateId: form.plantillaId,
    organismId: form.organismoId,
    active: form.activa,
    effectiveFrom: toLocalDateTime(form.vigenteDesde),
    effectiveTo: form.vigenteHasta ? toLocalDateTime(form.vigenteHasta) : null,
  };
}
