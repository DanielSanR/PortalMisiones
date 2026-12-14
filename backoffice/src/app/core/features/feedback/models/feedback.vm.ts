/** Estado de moderación. Los códigos son los del backend. */
export type EstadoDeOpinion = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Lo que puede decidir quien modera. */
export type DecisionDeModeracion = 'aprobar' | 'rechazar';

/** Opinión de la ciudadanía sobre una ficha publicada, tal como la entrega la fuente: sin nombres. */
export interface Opinion {
  id: string;
  fichaId: string;
  organismoId: string;
  esUtil: boolean;
  /** Texto escrito por la ciudadanía: se muestra siempre como texto, nunca como HTML. `null`: no dejó comentario. */
  comentario: string | null;
  estado: EstadoDeOpinion;
  /** Instante en que se envió; `null` si no llega o no se puede leer. */
  recibida: Date | null;
  /** Instante de la última moderación; `null` mientras está pendiente. */
  revisada: Date | null;
}

/** Opinión con los nombres que resuelve el facade. `null` = no se pudo resolver (sin permiso, o falló la lectura). */
export interface OpinionVM extends Opinion {
  tramiteTitulo: string | null;
  /** Distingue la ficha cuando el título no se puede resolver. */
  fichaSlug: string | null;
  localidadNombre: string | null;
  organismoNombre: string | null;
}

/** Filtros que resuelve el servidor. */
export interface FiltrosDeOpiniones {
  estado: EstadoDeOpinion;
  organismoId?: string;
  fichaId?: string;
}

/** Si se pudieron leer los nombres: `sin-permiso` = la sesión no puede y no se pidieron. */
export type EstadoDeNombres = 'ok' | 'sin-permiso' | 'error';

/** Con qué nombres cuenta la bandeja, y los organismos por los que se puede filtrar. */
export interface NombresDisponibles {
  fichas: EstadoDeNombres;
  organismos: EstadoDeNombres;
  /** Ordenados por nombre. Vacío si no se pudieron leer. */
  opcionesDeOrganismo: { id: string; nombre: string }[];
}
