/**
 * Contrato de `GET /api/audit` (backend `dev` @ `cd1c702`, `AuditController` / `AuditService`). La respuesta es un
 * `ResponseDTO<PaginationResponseDTO<AuditEventResponseDTO>>`.
 */
export interface AuditEventResponseDTO {
  id: string;
  /** `PROCEDURE_TEMPLATE`, `ORGANISM_PROCEDURE_LOCATION`, `USER`, `USER_ROLE_ASSIGNMENT`, `ROLE` o `PERMISSION`. Texto libre. */
  entityType: string;
  entityId: string;
  /** `CREATE`, `UPDATE`, `DELETE`, `PUBLISH`, `UNPUBLISH`, `REJECT`, `ASSIGN` o `STATUS_CHANGE`. Texto libre. */
  action: string;
  /** Id del usuario, sin nombre ni email. `null`: la acción se hizo sin sesión (el registro público). */
  actorUserId: string | null;
  /** Objeto JSON serializado en un string. `null` en un alta. */
  oldData: string | null;
  /** Objeto JSON serializado en un string. `null` en un borrado definitivo. */
  newData: string | null;
  /** `LocalDateTime` sin zona: ver `core/utils/hora-del-servidor.utils.ts`. */
  createdAt: string | null;
}

/** `utils/PaginationResponse` del backend. `pageNumber` desde 0; `pageSize` es el tamaño aplicado (máximo 50). */
export interface PaginationResponseDTO<T> {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

/** Filtros del endpoint, tal como viajan en la query. `from` y `to` son `LocalDateTime` inclusivos. */
export interface AuditQueryDTO {
  page: number;
  size: number;
  entityType?: string;
  actorUserId?: string;
  action?: string;
  from?: string;
  to?: string;
}

/** Lo único que Auditoría usa de `GET /api/user`. */
export interface ActorResponseDTO {
  id: string;
  email: string;
}
