/**
 * Contrato de `/api/procedure-feedback` (backend `dev` @ `cd1c702`, `ProcedureFeedbackController` /
 * `ProcedureFeedbackService`). Las respuestas van dentro de `ResponseDTO`; el listado no pagina.
 */
export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ProcedureFeedbackResponseDTO {
  id: string;
  /** Ficha por localidad (`OrganismProcedureLocation`) sobre la que se opinó. Solo el id, sin nombre. */
  otlId: string;
  /** Organismo de esa ficha. Solo el id, sin nombre. */
  organismId: string;
  useful: boolean;
  /** Texto libre de la ciudadanía, hasta 2000 caracteres. Puede no venir, o traer solo espacios. */
  comment: string | null;
  moderationStatus: ModerationStatus;
  /** `LocalDateTime` sin zona: ver `core/utils/hora-del-servidor.utils.ts`. */
  submittedAt: string | null;
  /** Id de quien la moderó por última vez, sin nombre: no se muestra. */
  reviewedById: string | null;
  /** `LocalDateTime` sin zona. `null` mientras está pendiente. */
  reviewedAt: string | null;
}

/** Filtros del endpoint. Sin `status`, el backend devuelve solo las pendientes: se manda siempre. */
export interface ProcedureFeedbackQueryDTO {
  status: ModerationStatus;
  organismId?: string;
  otlId?: string;
}
