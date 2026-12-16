import { Injectable } from '@angular/core';
import { Observable, delay, of } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { avisarAdopcionDeshabilitada, tieneFichaPublicadaInactiva } from '@core/mocks/fichas-activas.mock';
import { errorDeNegocio } from '@core/mocks/mock-errors';
import {
  AsignacionRegistrada, conectarAdopciones, diaRelativo, registrarAdopciones, resolverAsignacion,
} from '@core/mocks/vigencias.mock';
import { AuthTokenService } from '@core/services/auth-token.service';
import { parseLocalDateTime, toLocalDateTime } from '@core/utils/local-date-time.utils';
import { AdopcionesDataSource } from './adopciones.datasource';
import { OrganismProcedureRequestDTO, OrganismProcedureResponseDTO } from '../models/adopcion.dto';
import { toAdopcion, toOrganismProcedureRequest } from '../mappers/adopciones.mapper';
import { Adopcion, AdopcionFormValue } from '../models/adopcion.vm';

const DELAY = 200;

/** Día a `n` días de hoy, en el borde indicado, como `LocalDateTime`. */
const dia = (n: number, borde: 'inicio' | 'fin'): string => toLocalDateTime(diaRelativo(n, borde));

/**
 * Semilla con la forma real del response. Plantillas `pt-*` (mock de plantillas) y organismos `org-*`
 * (mock de organismos), para que los nombres se resuelvan offline. Hay una de cada estado de vigencia
 * y una deshabilitada, que el listado no devuelve (igual que el backend).
 */
function semilla(): OrganismProcedureResponseDTO[] {
  return [
    {
      // Vigente sin fin.
      id: 'op-1', assignmentId: 'asig-1', procedureTemplateId: 'pt-1', organismId: 'org-2', ownerOrganismId: null,
      enabled: true, effectiveFrom: dia(-120, 'inicio'), effectiveTo: null,
    },
    {
      // Vigente con fin.
      id: 'op-2', assignmentId: 'asig-2', procedureTemplateId: 'pt-3', organismId: 'org-1', ownerOrganismId: null,
      enabled: true, effectiveFrom: dia(-30, 'inicio'), effectiveTo: dia(300, 'fin'),
    },
    {
      // Programada.
      id: 'op-3', assignmentId: 'asig-3', procedureTemplateId: 'pt-2', organismId: 'org-1', ownerOrganismId: null,
      enabled: true, effectiveFrom: dia(45, 'inicio'), effectiveTo: dia(410, 'fin'),
    },
    {
      // Vencida.
      id: 'op-4', assignmentId: 'asig-4', procedureTemplateId: 'pt-1', organismId: 'org-3', ownerOrganismId: 'org-1',
      enabled: true, effectiveFrom: dia(-500, 'inicio'), effectiveTo: dia(-30, 'fin'),
    },
    {
      // Deshabilitada: no se lista; `GET /{id}` sí la devuelve.
      id: 'op-5', assignmentId: 'asig-5', procedureTemplateId: 'pt-2', organismId: 'org-3', ownerOrganismId: null,
      enabled: false, effectiveFrom: dia(-60, 'inicio'), effectiveTo: null,
    },
  ];
}

/**
 * Implementación mock en memoria, fiel a `OrganismProcedureService` (`c47c980`). Lee la sesión (`AuthTokenService`) porque el
 * endpoint responde según quién consulta: con alcance de organismo solo se ven las propias y escribir da 403 `4029`.
 * Listado solo de habilitadas, `4073` si no existe o si guardar no encuentra una asignación vigente, `4012` si el fin
 * no es posterior al inicio, `4080` si se solapa con otra habilitada de la misma plantilla y organismo, PUT total y DELETE lógico, que despublica las
 * fichas publicadas (`avisarAdopcionDeshabilitada`) o falla entero con `4077` si alguna está inactiva. No puede
 * validar que la plantilla y el organismo existan y estén activos (no conoce otros datasources).
 */
@Injectable()
export class AdopcionesMockDataSource extends AdopcionesDataSource {
  private data: OrganismProcedureResponseDTO[] = semilla();

  constructor(private auth: AuthTokenService) {
    super();
    this.avisarVigencias();
    conectarAdopciones({
      adoptar: (asignacion) => this.adoptar(asignacion),
      deshabilitarDe: (asignacionId) => this.deshabilitarDe(asignacionId),
    });
  }

  list(): Observable<Adopcion[]> {
    return of(this.visibles().filter((dto) => dto.enabled).map(toAdopcion)).pipe(delay(DELAY));
  }

  getById(id: string): Observable<Adopcion> {
    const dto = this.visibles().find((x) => x.id === id);
    return dto ? of(toAdopcion(dto)).pipe(delay(DELAY)) : this.noExiste();
  }

  update(id: string, form: AdopcionFormValue): Observable<Adopcion> {
    if (!this.alcanceGlobal()) return this.sinPermiso();
    if (!this.data.some((x) => x.id === id)) return this.noExiste();

    const request = toOrganismProcedureRequest(form);
    // Mismo orden que el servicio: fechas, asignación vigente y, al final, solapamiento.
    const fechas = this.validarFechas(request);
    if (fechas) return fechas;
    const asignacion = resolverAsignacion(request.procedureTemplateId, request.organismId, request.assignmentId);
    if (!asignacion) return this.noExiste('ProcedureTemplateAssignment');
    const solapada = this.validarSolapamiento(request, id);
    if (solapada) return solapada;
    // `uk_enabled_adoption_assignment`: una sola adopción habilitada por asignación. El backend no lo valida: revienta la base.
    if (request.enabled && this.data.some((x) => x.id !== id && x.enabled && x.assignmentId === asignacion.id)) {
      return errorDeNegocio(API_CODES.UNEXPECTED, 'Ocurrió un error inesperado. Contacte al administrador.', 500);
    }

    const actualizada: OrganismProcedureResponseDTO = { id, ...request, assignmentId: asignacion.id };
    this.data = this.data.map((x) => (x.id === id ? actualizada : x));
    this.avisarVigencias();
    return of(toAdopcion(actualizada)).pipe(delay(DELAY));
  }

  deshabilitar(id: string): Observable<void> {
    if (!this.alcanceGlobal()) return this.sinPermiso();
    if (!this.data.some((x) => x.id === id)) return this.noExiste();
    if (tieneFichaPublicadaInactiva(id)) {
      return errorDeNegocio(
        API_CODES.PUBLICATION_TRANSITION_INVALID,
        'La transición de publicación solicitada no es válida desde el estado actual.',
      );
    }
    this.apagar(id);
    return of(void 0).pipe(delay(DELAY));
  }

  /** `OrganismProcedureService.adopt`, ya validado por el mock de asignaciones: copia las fechas y nace habilitada. */
  private adoptar(asignacion: AsignacionRegistrada): string {
    const id = `op-${crypto.randomUUID()}`;
    this.data = [...this.data, {
      id, assignmentId: asignacion.id, procedureTemplateId: asignacion.plantillaId, organismId: asignacion.organismoId,
      ownerOrganismId: null, enabled: true,
      effectiveFrom: toLocalDateTime(asignacion.desde), effectiveTo: asignacion.hasta ? toLocalDateTime(asignacion.hasta) : null,
    }];
    this.avisarVigencias();
    return id;
  }

  /** `disableAdoptions`: la cascada de revocar una asignación. Todo o nada. */
  private deshabilitarDe(asignacionId: string): boolean {
    const suyas = this.data.filter((x) => x.assignmentId === asignacionId && x.enabled);
    if (suyas.some((x) => tieneFichaPublicadaInactiva(x.id))) return false;
    for (const { id } of suyas) this.apagar(id);
    return true;
  }

  private apagar(id: string): void {
    this.data = this.data.map((x) => (x.id === id ? { ...x, enabled: false } : x));
    this.avisarVigencias();
    avisarAdopcionDeshabilitada(id);
  }

  /** `validateDates`. */
  private validarFechas(request: OrganismProcedureRequestDTO): Observable<never> | null {
    if (!request.effectiveTo || parseLocalDateTime(request.effectiveTo) > parseLocalDateTime(request.effectiveFrom)) return null;
    return errorDeNegocio(API_CODES.VALIDATION, 'Verifique los campos de los elementos enviados.');
  }

  /** `ensureNoOverlap`: 409 `4080`, con el texto real de `messages.properties`. El status lo pone `errorDeNegocio`. */
  private validarSolapamiento(request: OrganismProcedureRequestDTO, exceptoId: string): Observable<never> | null {
    const desde = parseLocalDateTime(request.effectiveFrom).getTime();
    const hasta = request.effectiveTo ? parseLocalDateTime(request.effectiveTo).getTime() : null;
    if (!request.enabled || !this.seSolapa(request, desde, hasta, exceptoId)) return null;
    return errorDeNegocio(
      API_CODES.ADOPTION_OVERLAP,
      'No se puede activar una adopción de plantilla porque se superpone en vigencia con otra adopción del mismo organismo.',
    );
  }

  /**
   * Misma consulta que `findOverlappingEnabled`: otra habilitada, misma plantilla y organismo, y
   * `(hasta == null || otra.desde < hasta) && (otra.hasta == null || otra.hasta > desde)`.
   */
  private seSolapa(request: OrganismProcedureRequestDTO, desde: number, hasta: number | null, exceptoId: string): boolean {
    return this.data.some((x) => {
      if (x.id === exceptoId || !x.enabled) return false;
      if (x.procedureTemplateId !== request.procedureTemplateId || x.organismId !== request.organismId) return false;
      const otraDesde = parseLocalDateTime(x.effectiveFrom).getTime();
      const otraHasta = x.effectiveTo ? parseLocalDateTime(x.effectiveTo).getTime() : null;
      return (hasta === null || otraDesde < hasta) && (otraHasta === null || otraHasta > desde);
    });
  }

  private alcanceGlobal(): boolean {
    return this.auth.getCurrentUser()?.scope === 'global';
  }

  /** `OrganismScope`: todas con alcance global; si no, las del organismo de la sesión. */
  private visibles(): OrganismProcedureResponseDTO[] {
    if (this.alcanceGlobal()) return this.data;
    const propio = this.auth.getUserOrganismoId();
    return this.data.filter((x) => x.organismId === propio);
  }

  /** El mock de fichas responde según la vigencia de las adopciones: acá se le avisa. */
  private avisarVigencias(): void {
    registrarAdopciones(this.data.map((x) => ({
      id: x.id,
      asignacionId: x.assignmentId,
      habilitada: x.enabled,
      desde: parseLocalDateTime(x.effectiveFrom),
      hasta: x.effectiveTo ? parseLocalDateTime(x.effectiveTo) : null,
    })));
  }

  private sinPermiso(): Observable<never> {
    return errorDeNegocio(API_CODES.NO_PERMISSION, 'El usuario no tiene permisos para realizar esta acción.');
  }

  private noExiste(etiqueta = 'OrganismProcedure'): Observable<never> {
    return errorDeNegocio(API_CODES.ENTITY_NOT_FOUND, `El objeto ${etiqueta} con el identificador mock no existe.`);
  }
}
