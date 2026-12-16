import { Injectable } from '@angular/core';
import { Observable, delay, of } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeNegocio } from '@core/mocks/mock-errors';
import {
  AsignacionRegistrada, adopcionHabilitadaDe, guardarAsignacion, puertoDeAdopciones, rige, todasLasAsignaciones,
} from '@core/mocks/vigencias.mock';
import { AuthTokenService } from '@core/services/auth-token.service';
import { toLocalDateTime } from '@core/utils/local-date-time.utils';
import { AsignacionesDataSource } from './asignaciones.datasource';
import { AdoptionStatus, AsignacionesFiltro, ProcedureTemplateAssignmentResponseDTO } from '../models/asignacion.dto';
import { toAsignacion } from '../mappers/asignaciones.mapper';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';
import { seSolapan } from '../domain/asignacion-solapada';

const DELAY = 200;

/**
 * Implementación mock en memoria, fiel a `ProcedureTemplateAssignmentService` (`c47c980`). Las asignaciones viven en
 * `core/mocks/vigencias.mock.ts`, de donde también las leen los mocks de plantillas y de adopciones: asignar acá habilita a
 * adoptar, y revocar deshabilita el trámite y despublica sus fichas. No puede validar que la plantilla y el organismo
 * existan y estén activos (no conoce otros datasources).
 */
@Injectable()
export class AsignacionesMockDataSource extends AsignacionesDataSource {
  constructor(private auth: AuthTokenService) {
    super();
  }

  list(filtro: AsignacionesFiltro = {}): Observable<Asignacion[]> {
    return this.responder(this.visibles()
      .filter((a) => (!filtro.plantillaId || a.plantillaId === filtro.plantillaId)
        && (!filtro.organismoId || a.organismoId === filtro.organismoId))
      .map((a) => toAsignacion(aDTO(a))));
  }

  getById(id: string): Observable<Asignacion> {
    const asignacion = this.visibles().find((a) => a.id === id);
    return asignacion ? this.responder(toAsignacion(aDTO(asignacion))) : this.noExiste();
  }

  create(form: AsignacionFormValue): Observable<Asignacion> {
    const nueva = registrar(`asig-${crypto.randomUUID()}`, form);
    return this.rechazo(nueva) ?? this.guardar(nueva);
  }

  update(id: string, form: AsignacionFormValue): Observable<Asignacion> {
    const actual = todasLasAsignaciones().find((a) => a.id === id);
    const cambiada = registrar(id, form);
    const rechazo = this.rechazo(cambiada, !actual);
    if (rechazo) return rechazo;
    if (actual?.activa && !cambiada.activa && !puertoDeAdopciones().deshabilitarDe(id)) return this.transicionInvalida();
    return this.guardar(cambiada);
  }

  revocar(id: string): Observable<void> {
    if (!this.alcanceGlobal()) return this.sinPermiso();
    const actual = todasLasAsignaciones().find((a) => a.id === id);
    if (!actual) return this.noExiste();
    if (actual.activa) {
      if (!puertoDeAdopciones().deshabilitarDe(id)) return this.transicionInvalida();
      guardarAsignacion({ ...actual, activa: false });
    }
    return this.responder(void 0);
  }

  adoptar(id: string): Observable<string> {
    const asignacion = this.visibles().find((a) => a.id === id && a.activa && rige(a));
    if (!asignacion) return this.noExiste();
    if (adopcionHabilitadaDe(id)) return this.solapada();
    return this.responder(puertoDeAdopciones().adoptar(asignacion));
  }

  /** Mismo orden que el servicio: alcance, fechas, existencia y solapamiento. */
  private rechazo(asignacion: AsignacionRegistrada, inexistente = false): Observable<never> | null {
    if (!this.alcanceGlobal()) return this.sinPermiso();
    if (asignacion.hasta && asignacion.hasta <= asignacion.desde) {
      return errorDeNegocio(API_CODES.VALIDATION, 'Verifique los campos de los elementos enviados.');
    }
    if (inexistente) return this.noExiste();
    const pisa = asignacion.activa && todasLasAsignaciones().some((otra) => otra.id !== asignacion.id && otra.activa
      && otra.plantillaId === asignacion.plantillaId && otra.organismoId === asignacion.organismoId
      && seSolapan(
        { vigenteDesde: asignacion.desde, vigenteHasta: asignacion.hasta }, { vigenteDesde: otra.desde, vigenteHasta: otra.hasta },
      ));
    return pisa ? this.solapada() : null;
  }

  private guardar(asignacion: AsignacionRegistrada): Observable<Asignacion> {
    guardarAsignacion(asignacion);
    return this.responder(toAsignacion(aDTO(asignacion)));
  }

  private responder<T>(valor: T): Observable<T> {
    return of(valor).pipe(delay(DELAY));
  }

  private alcanceGlobal(): boolean {
    return this.auth.getCurrentUser()?.scope === 'global';
  }

  private visibles(): readonly AsignacionRegistrada[] {
    if (this.alcanceGlobal()) return todasLasAsignaciones();
    const propio = this.auth.getUserOrganismoId();
    return todasLasAsignaciones().filter((a) => a.organismoId === propio && a.activa && rige(a));
  }

  private solapada(): Observable<never> {
    return errorDeNegocio(
      API_CODES.ADOPTION_OVERLAP,
      'No se puede activar una adopción de plantilla porque se superpone en vigencia con otra adopción del mismo organismo.',
    );
  }

  private transicionInvalida(): Observable<never> {
    return errorDeNegocio(
      API_CODES.PUBLICATION_TRANSITION_INVALID,
      'La transición de publicación solicitada no es válida desde el estado actual.',
    );
  }

  private sinPermiso(): Observable<never> {
    return errorDeNegocio(API_CODES.NO_PERMISSION, 'El usuario no tiene permisos para realizar esta acción.');
  }

  private noExiste(): Observable<never> {
    return errorDeNegocio(API_CODES.ENTITY_NOT_FOUND, 'El objeto ProcedureTemplateAssignment con el identificador mock no existe.');
  }
}

function registrar(id: string, form: AsignacionFormValue): AsignacionRegistrada {
  return {
    id, plantillaId: form.plantillaId, organismoId: form.organismoId, activa: form.activa,
    desde: form.vigenteDesde, hasta: form.vigenteHasta,
  };
}

/** `ProcedureTemplateAssignmentService.status`. */
function estadoDe(asignacion: AsignacionRegistrada): AdoptionStatus {
  if (!asignacion.activa) return 'REVOCADA';
  if (asignacion.hasta && asignacion.hasta.getTime() <= Date.now()) return 'VENCIDA';
  return adopcionHabilitadaDe(asignacion.id) ? 'ADOPTADA' : 'PENDIENTE';
}

/** Con la forma real de la respuesta: pasa por el mismo mapper que el backend. */
function aDTO(a: AsignacionRegistrada): ProcedureTemplateAssignmentResponseDTO {
  return {
    id: a.id, procedureTemplateId: a.plantillaId, organismId: a.organismoId, active: a.activa,
    effectiveFrom: toLocalDateTime(a.desde), effectiveTo: a.hasta ? toLocalDateTime(a.hasta) : null,
    adoptionStatus: estadoDe(a),
  };
}
