/**
 * Contrato real de `/api/organism-procedure` (backend `origin/dev` @ `c47c980`,
 * `OrganismProcedureRequestDTO` / `OrganismProcedureResponseDTO`). Ver PLAN_TRAMITES_API.md §1.3.
 *
 * Los UUID viajan como string. Las fechas son `LocalDateTime` SIN zona: el backend las serializa con
 * Jackson (`JavaTimeModule`, sin timestamps) como ISO local — `2026-10-13T00:00` cuando los segundos
 * son 0, `2026-10-13T23:59:59` o con fracción si la hay — y las acepta como `yyyy-MM-ddTHH:mm:ss`.
 */
export interface OrganismProcedureResponseDTO {
  id: string;
  /** Asignación de la plantilla al organismo de la que salió el trámite. Obligatoria (`NOT NULL`). */
  assignmentId: string;
  procedureTemplateId: string;
  organismId: string;
  ownerOrganismId: string | null;
  enabled: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/**
 * PUT, solo con alcance global (si no, 403 `4029`). Es reemplazo total: hay que reenviar plantilla, organismo y titular
 * aunque no cambien. El alta no va por acá: el organismo adopta una asignación.
 * - Exige una asignación vigente de esa plantilla a ese organismo → si no, 404 `4073`. Va siempre el
 *   `assignmentId` propio de la adopción: el backend usa ESA asignación y el trámite no cambia de una a otra. Sin él
 *   toma la activa con el inicio más reciente y recién después mira si rige: con una futura cargada da 404, y con una
 *   nueva vigente vincula el trámite a ella sin avisar (o da 500 si otro trámite habilitado ya la usa).
 * - `procedureTemplateId` tiene que ser una plantilla ACTIVA y `organismId`/`ownerOrganismId` organismos
 *   ACTIVOS; si no → 404 `4073`.
 * - `effectiveTo` (opcional) estrictamente posterior a `effectiveFrom` → si no, 400 `4012`.
 * - Con `enabled=true`, no puede solaparse con otra adopción habilitada de la misma plantilla en el
 *   mismo organismo → 409 `4080`.
 */
export interface OrganismProcedureRequestDTO {
  /** El backend lo acepta ausente; el front lo manda siempre (ver arriba). */
  assignmentId?: string;
  procedureTemplateId: string;
  organismId: string;
  ownerOrganismId: string | null;
  enabled: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}
