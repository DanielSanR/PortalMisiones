import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ASIGNACIONES_DS, AsignacionesDataSource } from '../datasources/asignaciones.datasource';
import { AsignacionesFiltro } from '../models/asignacion.dto';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';

/** Repositorio de asignaciones. Inyecta el DataSource vía token. */
@Injectable({ providedIn: 'root' })
export class AsignacionesRepository {
  constructor(@Inject(ASIGNACIONES_DS) private ds: AsignacionesDataSource) {}

  list(filtro?: AsignacionesFiltro): Observable<Asignacion[]> {
    return this.ds.list(filtro);
  }

  getById(id: string): Observable<Asignacion> {
    return this.ds.getById(id);
  }

  create(form: AsignacionFormValue): Observable<Asignacion> {
    return this.ds.create(form);
  }

  update(id: string, form: AsignacionFormValue): Observable<Asignacion> {
    return this.ds.update(id, form);
  }

  revocar(id: string): Observable<void> {
    return this.ds.revocar(id);
  }

  adoptar(id: string): Observable<string> {
    return this.ds.adoptar(id);
  }
}
