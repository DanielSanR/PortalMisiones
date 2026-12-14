import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { DepartamentoVM, LocalidadVM } from '../models/localidad.vm';

/**
 * Fuente de datos de Geografía (departamentos + localidades). Solo lectura.
 * Backend real: `GET /api/department`, `GET /api/location` (públicos, §5.1).
 */
export abstract class LocalidadesDataSource {
  abstract getDepartamentos(): Observable<DepartamentoVM[]>;
  /**
   * `avisaLaPantalla`: si falla, quien la pide lo cuenta en su lugar y no se abre el diálogo global. Sin él se abre:
   * es el único aviso de las pantallas que la usan de apoyo y siguen sin ella.
   */
  abstract getLocalidades(opciones?: { avisaLaPantalla: boolean }): Observable<LocalidadVM[]>;
}

export const LOCALIDADES_DS = new InjectionToken<LocalidadesDataSource>('LOCALIDADES_DS');
