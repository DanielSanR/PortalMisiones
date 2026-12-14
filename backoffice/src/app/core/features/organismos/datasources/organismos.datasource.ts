import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { OrganismoFormValue, OrganismoVM } from '../models/organismo.vm';

/** Fuente de datos de Organismos. TODO requiere SUPERADMIN (§5.2). */
export abstract class OrganismosDataSource {
  /**
   * `avisaLaPantalla`: si falla, quien la pide lo cuenta en su lugar y no se abre el diálogo global. Sin él se abre:
   * es el único aviso de las pantallas que la usan de apoyo y siguen sin ella.
   */
  abstract list(opciones?: { avisaLaPantalla: boolean }): Observable<OrganismoVM[]>;
  abstract getById(id: string): Observable<OrganismoVM>;
  abstract create(form: OrganismoFormValue): Observable<OrganismoVM>;
  abstract update(id: string, form: OrganismoFormValue): Observable<OrganismoVM>;
  abstract delete(id: string): Observable<void>;
}

export const ORGANISMOS_DS = new InjectionToken<OrganismosDataSource>('ORGANISMOS_DS');
