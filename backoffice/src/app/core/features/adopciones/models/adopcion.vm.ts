import { CambiosDeVigencia } from '@core/utils/vigencia.utils';
import { EstadoVigencia } from '../domain/vigencia';

export type { EstadoVigencia } from '../domain/vigencia';

/**
 * Adopción tal como la devuelve la fuente (`OrganismProcedure`): solo ids, sin nombres y sin el
 * estado de vigencia (depende de la fecha actual). La consume el facade y, cross-feature, la fase 3
 * (fichas por localidad) vía `AdopcionesRepository`.
 */
export interface Adopcion {
  id: string;
  /** Asignación de la que salió el trámite: se reenvía tal cual al editar (una adopción no cambia de asignación). */
  asignacionId: string;
  plantillaId: string;
  organismoId: string;
  /** `ownerOrganismId`: organismo titular, opcional. Se conserva tal cual al editar (el PUT es total). */
  organismoTitularId: string | null;
  /** `false` = deshabilitada: el listado del backend ya no la devuelve (sí `GET /{id}`). */
  habilitada: boolean;
  /** Inicio de la vigencia (hora local, sin zona). */
  vigenteDesde: Date;
  /** Fin de la vigencia (hora local, sin zona); `null` = sin fin. */
  vigenteHasta: Date | null;
}

/** ViewModel de la adopción ("Trámite del organismo"), con nombres y vigencia ya resueltos. */
export interface AdopcionVM extends Adopcion {
  /** Título de la plantilla; `null` si no se pudo resolver (sin `READ_PROCEDURE` o sin una asignación vigente). */
  plantillaTitulo: string | null;
  /** Nombre del organismo; `null` sin `READ_ORGANISM` o si no se pudo resolver. */
  organismoNombre: string | null;
  /** Lo calcula el facade con la fecha actual: `vigenteDesde <= ahora < vigenteHasta`. */
  vigente: boolean;
  estadoVigencia: EstadoVigencia;
}

/** Lo que se cambia desde el detalle: solo lo tocado. `habilitada`, solo para volver a habilitar (apagarla es `deshabilitar`). */
export interface CambiosDeAdopcion extends CambiosDeVigencia {
  habilitada?: true;
}

/** Lo que se guarda (el PUT es total). Las fechas viajan tal cual (`LocalDateTime`): los bordes del día los decide el formulario. */
export interface AdopcionFormValue {
  /** La propia de la adopción, nunca otra. */
  asignacionId: string;
  plantillaId: string;
  organismoId: string;
  organismoTitularId: string | null;
  habilitada: boolean;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
}

/** Un organismo del filtro de la lista. */
export interface AdopcionOpcion {
  id: string;
  nombre: string;
}
