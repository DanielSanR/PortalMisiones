/** Qué se le pide a la fuente. Sin `organismoId`, todos los organismos. */
export interface ConsultaDeAnalitica {
  /** Comienzo del período (una medianoche del servidor). Termina en el momento de la consulta. */
  desde: Date;
  organismoId: string | null;
  limite: number;
}

/** Los trámites se cuentan por organismo: el mismo trámite en dos organismos son dos filas. */
interface FilaDeTramiteVM {
  tramiteId: string;
  titulo: string;
  organismoId: string;
  organismoNombre: string;
}

export interface TramiteConsultadoVM extends FilaDeTramiteVM {
  consultas: number;
}

export interface BusquedaFrecuenteVM {
  termino: string;
  busquedas: number;
}

export interface SatisfaccionVM extends FilaDeTramiteVM {
  opiniones: number;
  utiles: number;
  /** 0 a 100, sin redondear. */
  porcentajeUtil: number;
}

/** Lo que devolvió la fuente junto con lo que se le preguntó: sin eso el número no dice qué cuenta. */
export interface MetricaVM<T> {
  desde: Date;
  /** El organismo de la sesión, por el que se filtró; `null` = todos (siempre, si son de ejemplo). */
  organismo: string | null;
  filas: T[];
}
