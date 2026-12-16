import { parseLocalDateTime, toLocalDateTime } from '@core/utils/local-date-time.utils';
import { OrganismProcedureRequestDTO, OrganismProcedureResponseDTO } from '../models/adopcion.dto';
import { Adopcion, AdopcionFormValue } from '../models/adopcion.vm';

/** `OrganismProcedureResponseDTO` → adopción (sin nombres ni estado de vigencia: los pone el facade). */
export function toAdopcion(dto: OrganismProcedureResponseDTO): Adopcion {
  return {
    id: dto.id,
    asignacionId: dto.assignmentId,
    plantillaId: dto.procedureTemplateId,
    organismoId: dto.organismId,
    organismoTitularId: dto.ownerOrganismId ?? null,
    habilitada: dto.enabled,
    vigenteDesde: parseLocalDateTime(dto.effectiveFrom),
    vigenteHasta: dto.effectiveTo ? parseLocalDateTime(dto.effectiveTo) : null,
  };
}

/**
 * Form → request. Las fechas se mandan TAL CUAL, como `LocalDateTime` sin zona: decidir los bordes
 * del día (00:00:00 / 23:59:59) es de quien arma el form, para poder reenviar sin tocar las horas
 * originales de una vigencia que no se editó (el PUT es total). `enabled` y `ownerOrganismId` van
 * siempre.
 */
export function toOrganismProcedureRequest(form: AdopcionFormValue): OrganismProcedureRequestDTO {
  return {
    assignmentId: form.asignacionId,
    procedureTemplateId: form.plantillaId,
    organismId: form.organismoId,
    ownerOrganismId: form.organismoTitularId || null,
    enabled: form.habilitada,
    effectiveFrom: toLocalDateTime(form.vigenteDesde),
    effectiveTo: form.vigenteHasta ? toLocalDateTime(form.vigenteHasta) : null,
  };
}
