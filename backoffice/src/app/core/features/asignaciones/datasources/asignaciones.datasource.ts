import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { AsignacionesFiltro } from '../models/asignacion.dto';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';

/** Fuente de las asignaciones de plantillas (`/api/procedure-template-assignment`) real o mock, según `featureOverrides`. */
export abstract class AsignacionesDataSource {
  /** Con alcance global, todas (también revocadas y vencidas); si no, solo las vigentes del organismo de la sesión. */
  abstract list(filtro?: AsignacionesFiltro): Observable<Asignacion[]>;
  /** Fuera de lo que la sesión puede ver → 404 `4073`. */
  abstract getById(id: string): Observable<Asignacion>;
  abstract create(form: AsignacionFormValue): Observable<Asignacion>;
  /** Reemplazo total. */
  abstract update(id: string, form: AsignacionFormValue): Observable<Asignacion>;
  /**
   * `DELETE`: la desactiva, deshabilita el trámite adoptado y despublica sus fichas. Si una publicada está inactiva, 409
   * `4077` y no cambia nada.
   */
  abstract revocar(id: string): Observable<void>;
  /**
   * Crea el trámite del organismo con las mismas fechas y devuelve su id. 409 `4080` si ya está adoptada; 404 `4073` si no
   * rige hoy.
   */
  abstract adoptar(id: string): Observable<string>;
}

export const ASIGNACIONES_DS = new InjectionToken<AsignacionesDataSource>('ASIGNACIONES_DS');
