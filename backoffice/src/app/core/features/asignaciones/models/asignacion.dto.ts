/**
 * Contrato real de `/api/procedure-template-assignment` (backend `c47c980`). Las fechas son `LocalDateTime` SIN zona
 * (`core/utils/local-date-time.utils.ts`).
 *
 * `adoptionStatus` gana en este orden: `REVOCADA` (inactiva), `VENCIDA` (pasó el fin, aunque siga adoptada), `ADOPTADA` (tiene
 * una adopción habilitada) y `PENDIENTE`, que también vale para una que todavía no empezó (no se puede adoptar: 404).
 */
export type AdoptionStatus = 'PENDIENTE' | 'ADOPTADA' | 'VENCIDA' | 'REVOCADA';

export interface ProcedureTemplateAssignmentResponseDTO {
  id: string;
  procedureTemplateId: string;
  organismId: string;
  active: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  adoptionStatus: AdoptionStatus;
}

/**
 * POST y PUT (reemplazo total: hay que reenviar plantilla, organismo y `active`). Orden de los rechazos: 403 `4029` sin alcance
 * global, 400 `4012` si el fin no es posterior al inicio, 404 `4073` si la asignación no existe o si la plantilla o el organismo
 * no están activos, y 409 `4080` si, estando activa, se pisa con otra activa de la misma plantilla y organismo.
 * - Cambiar las fechas no cambia las del trámite ya adoptado.
 * - `active: false` deshabilita el trámite adoptado, igual que el `DELETE`; volver a `true` no lo rehabilita.
 */
export interface ProcedureTemplateAssignmentRequestDTO {
  procedureTemplateId: string;
  organismId: string;
  active: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/** Filtros de `GET /api/procedure-template-assignment`. */
export interface AsignacionesFiltro {
  plantillaId?: string;
  organismoId?: string;
}

/** Lo que se usa de la respuesta de `POST /{id}/adopt` (un `OrganismProcedureResponseDTO`): a qué trámite ir. */
export interface AdopcionCreadaDTO {
  id: string;
}
