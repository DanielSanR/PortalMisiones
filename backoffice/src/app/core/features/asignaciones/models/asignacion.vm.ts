import { Vigencia } from '@core/utils/vigencia.utils';
import { AdoptionStatus } from './asignacion.dto';

/** Permiso que un organismo tiene de ofrecer una plantilla durante un período, tal como la devuelve la fuente: solo ids. */
export interface Asignacion {
  id: string;
  plantillaId: string;
  organismoId: string;
  /** `false` = revocada. Solo la ve una cuenta de alcance global. */
  activa: boolean;
  vigenteDesde: Date;
  /** `null` = sin fin. */
  vigenteHasta: Date | null;
  /** Estado que informa el backend. Para mostrar se usa `AsignacionVM.estado`, que distingue las programadas. */
  estadoDeAdopcion: AdoptionStatus;
}

/**
 * Estado que se muestra. `programada`: todavía no empezó, así que no se puede adoptar (el backend la informa como pendiente).
 * `vencida` gana aunque el trámite siga adoptado.
 */
export type EstadoAsignacion = 'pendiente' | 'programada' | 'adoptada' | 'vencida' | 'revocada';

export interface AsignacionVM extends Asignacion {
  estado: EstadoAsignacion;
  /** `null` si no se pudo resolver (sin `READ_PROCEDURE`, o el organismo ya no la tiene vigente). */
  plantillaTitulo: string | null;
  /** `false`: desactivada, así que el backend no la deja adoptar. `null` si no se pudo saber. */
  plantillaActiva: boolean | null;
  /** `null` sin `READ_ORGANISM` o si no se pudo resolver. */
  organismoNombre: string | null;
  /** Es del organismo de la sesión: la persona adopta para el suyo, no en nombre de otro. */
  esDelOrganismoPropio: boolean;
  /** Trámite del organismo habilitado que salió de esta asignación; `null` si no hay (o no se pudo leer). */
  tramiteId: string | null;
}

/** Valor del alta. Las fechas viajan tal cual: los bordes del día los decide el formulario (`rangoDeVigencia`). */
export interface AsignacionNueva extends Vigencia {
  plantillaId: string;
  organismoId: string;
}

/** Lo que se guarda (el PUT es total). */
export interface AsignacionFormValue extends AsignacionNueva {
  activa: boolean;
}

export interface AsignacionOpcion {
  id: string;
  nombre: string;
}

/** Opciones del diálogo "Asignar plantilla": solo plantillas y organismos activos (el backend rechaza el resto). */
export interface AsignacionOpciones {
  plantillas: AsignacionOpcion[];
  organismos: AsignacionOpcion[];
}
