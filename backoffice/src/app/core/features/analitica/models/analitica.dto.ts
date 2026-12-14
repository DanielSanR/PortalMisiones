/** Contrato de `GET /api/analytics/*` (backend `dev` @ `cd1c702`, `dto/analytics/*`). */

/** Una fila por plantilla y organismo: suma las fichas de todas las localidades. */
export interface TopProcedureMetricDTO {
  procedureId: string;
  title: string;
  organismId: string;
  organismName: string;
  views: number;
}

/** Agrupa por el texto tal como se escribió: "DNI" y "dni" son dos filas, y puede ser solo espacios. */
export interface FrequentSearchMetricDTO {
  searchTerm: string;
  searches: number;
}

/** Una fila por plantilla y organismo. Cuenta las opiniones en cualquier estado de moderación. */
export interface SatisfactionMetricDTO {
  procedureId: string;
  title: string;
  organismId: string;
  organismName: string;
  totalResponses: number;
  usefulResponses: number;
  notUsefulResponses: number;
  /** 0 a 100, sin redondear. */
  satisfactionRate: number;
}
