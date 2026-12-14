/** Datos de la entidad guardados por el evento, con las claves técnicas del backend. */
export type DatosAuditados = Record<string, unknown>;

/** Un evento de auditoría: quién hizo qué, sobre qué registro y con qué datos antes y después. */
export interface EventoDeAuditoriaVM {
  id: string;
  /** Código del backend (`PROCEDURE_TEMPLATE`…); puede llegar uno que el front no conoce. */
  tipo: string;
  entidadId: string;
  /** Código del backend (`CREATE`…); puede llegar uno que el front no conoce. */
  accion: string;
  /** `null`: la acción se hizo sin sesión iniciada. */
  actorId: string | null;
  antes: DatosAuditados | null;
  despues: DatosAuditados | null;
  /** Instante del evento; `null` si no llega o no se puede leer. */
  fecha: Date | null;
}

/** Filtros del listado. Los resuelve el servidor sobre todos los eventos, no sobre la página visible. */
export interface FiltrosDeAuditoria {
  tipo?: string;
  accion?: string;
  actorId?: string;
  /** Desde el comienzo de este día. */
  desde?: Date;
  /** Hasta el final de este día. */
  hasta?: Date;
}

export interface ConsultaDeAuditoria {
  filtros: FiltrosDeAuditoria;
  /** Desde 0. */
  pagina: number;
  tamano: number;
}

export interface PaginaDeAuditoriaVM {
  eventos: EventoDeAuditoriaVM[];
  /** Total de eventos que cumplen los filtros, en todas las páginas. */
  total: number;
}

/** Usuario que puede figurar como autor de un evento. El backend no informa su nombre: se identifica por email. */
export interface ActorVM {
  id: string;
  email: string;
}
