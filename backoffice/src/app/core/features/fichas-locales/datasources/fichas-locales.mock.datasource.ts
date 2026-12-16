import { Injectable } from '@angular/core';
import { Observable, delay, map, of } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeNegocio } from '@core/mocks/mock-errors';
import { adopcionesDeshabilitadas$, registrarFichas } from '@core/mocks/fichas-activas.mock';
import { esAdopcionNoVigente } from '@core/mocks/vigencias.mock';
import { semillaAtadaAAdopciones } from '@core/config/data-source.config';
import { FichasLocalesDataSource } from './fichas-locales.datasource';
import {
  FichasLocalesFiltro, OrganismProcedureLocationRequestDTO, OrganismProcedureLocationResponseDTO, OtlVersionResponseDTO,
  PublicationStatus,
} from '../models/ficha-local.dto';
import { toFichaLocal, toOrganismProcedureLocationRequest, toVersionDeFicha } from '../mappers/fichas-locales.mapper';
import { EstadoFicha, FichaLocal, FichaLocalFormValue, VersionDeFicha } from '../models/ficha-local.vm';
import { DESTINO_DE_TRANSICION, TransicionBackend, transicionPermitida } from '../domain/workflow';

const DELAY = 200;

/** Texto real del `4012` (`messages.properties`). */
const TEXTO_4012 = 'Verifique los campos de los elementos enviados.';
/** Texto real del `4077` (`messages.properties`). */
const TEXTO_4077 = 'La transición de publicación solicitada no es válida desde el estado actual.';

/** Lo que guarda el mock: el response real, tal cual. */
type FilaMock = OrganismProcedureLocationResponseDTO;

/**
 * Semilla atada a las adopciones mock (`op-*`, feature adopciones) y a las localidades mock (`loc-*`),
 * para que los nombres se resuelvan offline. Hay de los cinco estados, una desactivada y una
 * publicada de una adopción vencida (R-5: el backend no cascadea la vigencia).
 */
function semilla(): FilaMock[] {
  const ficha = (
    id: string, adopcion: string, localidad: string, slug: string, estado: EstadoFicha, version: number,
    extra: Partial<FilaMock> = {},
  ): FilaMock => ({
    id,
    organismProcedureId: adopcion,
    locationId: localidad,
    slug,
    url: null,
    requirements: null,
    costs: null,
    publicationStatus: estado,
    active: true,
    currentVersionNumber: version,
    ...extra,
  });
  return [
    ficha('fl-1', 'op-1', 'loc-posadas', 'obtener-licencia-de-conducir-posadas', 'PUBLICADO', 3, {
      url: 'https://www.posadas.gob.ar/licencias',
      requirements: 'DNI vigente.\nCertificado de grupo sanguíneo.\nLibre deuda de infracciones.',
      costs: 'Licencia nueva: $25.000.\nRenovación: $18.000.',
    }),
    ficha('fl-2', 'op-1', 'loc-obera', 'obtener-licencia-de-conducir-obera', 'EN_REVISION', 2, {
      requirements: 'DNI vigente.\nCertificado de domicilio en Oberá.',
      costs: 'Licencia nueva: $22.000.',
    }),
    ficha('fl-3', 'op-1', 'loc-eldorado', 'obtener-licencia-de-conducir-eldorado', 'BORRADOR', 1),
    ficha('fl-4', 'op-2', 'loc-posadas', 'inscribirse-en-el-registro-de-emprendedores-posadas', 'DESPUBLICADO', 4, {
      url: 'https://www.ips.gob.ar/emprendedores',
      requirements: 'CUIT.\nConstancia de inscripción en Rentas.',
      costs: 'Sin costo.',
    }),
    ficha('fl-5', 'op-2', 'loc-iguazu', 'inscribirse-en-el-registro-de-emprendedores-puerto-iguazu', 'PUBLICADO', 2, {
      requirements: 'CUIT.',
      costs: 'Sin costo.',
    }),
    ficha('fl-6', 'op-2', 'loc-garupa', 'inscribirse-en-el-registro-de-emprendedores-garupa', 'DESPUBLICADO', 2, {
      active: false,
    }),
    ficha('fl-7', 'op-4', 'loc-apostoles', 'obtener-licencia-de-conducir-apostoles', 'PUBLICADO', 5, {
      requirements: 'DNI vigente.',
      costs: '$20.000.',
    }),
    ficha('fl-8', 'op-3', 'loc-lnalem', 'obtener-carnet-sanitario-leandro-n-alem', 'EN_REVISION', 2, {
      requirements: 'DNI.\nLibreta sanitaria anterior, si tiene.',
    }),
    ficha('fl-9', 'op-3', 'loc-obera', 'obtener-carnet-sanitario-obera', 'RECHAZADO', 3, {
      requirements: 'DNI.',
      rejectionReason: 'Faltan los costos y el horario de atención.',
    }),
  ];
}

/** Camino del workflow hasta cada estado: con él se arma el historial de las semillas. */
const CAMINO: Record<EstadoFicha, readonly EstadoFicha[]> = {
  BORRADOR: ['BORRADOR'],
  EN_REVISION: ['BORRADOR', 'EN_REVISION'],
  RECHAZADO: ['BORRADOR', 'EN_REVISION', 'RECHAZADO'],
  PUBLICADO: ['BORRADOR', 'EN_REVISION', 'PUBLICADO'],
  DESPUBLICADO: ['BORRADOR', 'EN_REVISION', 'PUBLICADO', 'DESPUBLICADO'],
};

/** Historial verosímil de una semilla: termina en su estado actual y tiene tantas versiones como ella dice. */
function historialDe(fila: FilaMock): OtlVersionResponseDTO[] {
  const camino = CAMINO[fila.publicationStatus];
  const total = fila.currentVersionNumber;
  return Array.from({ length: total }, (_, i) => {
    const estado = camino[Math.max(0, camino.length - total + i)];
    const ultima = i === total - 1;
    const fecha = new Date(2026, 10, 2 + i, 9, 30);
    return versionDe({ ...fila, publicationStatus: estado, active: ultima ? fila.active : true }, i + 1, fecha);
  });
}

function versionDe(fila: FilaMock, numero: number, fecha: Date): OtlVersionResponseDTO {
  return {
    id: `${fila.id}-v${numero}`,
    versionNumber: numero,
    slug: fila.slug,
    url: fila.url,
    requirements: fila.requirements,
    costs: fila.costs,
    publicationStatus: fila.publicationStatus,
    rejectionReason: fila.rejectionReason ?? null,
    active: fila.active,
    createdById: null,
    createdAt: fecha.toISOString().slice(0, -1), // UTC sin zona, como el backend
  };
}

/**
 * Implementación mock en memoria, fiel a `OrganismProcedureLocationService` de `dev` (`cd1c702`) con
 * alcance global:
 * - `list` admite el mismo filtro por adopción que `?organismProcedureId=` (activas e inactivas).
 * - POST siempre en `BORRADOR`, versión 1; PUT (el estado se conserva), transición, rechazo y `DELETE` suman una
 *   versión al historial, que copia el motivo del último rechazo (igual que el backend).
 * - Transiciones inválidas, publicar o despublicar una ficha inactiva, y publicar con la adopción no vigente → 409 `4077`.
 *   Rechazar sin motivo → 400 `4012`.
 * - Ficha inexistente → 404 `4073`; `organismProcedureId`, `locationId`, `slug` o `active` faltantes → 400 `4012`.
 * - Unicidad entre fichas ACTIVAS, y solo si la que se guarda queda activa: `(adopción, localidad)` y slug en toda la
 *   provincia → 409 `4072`.
 * - Crear o editar con la adopción no vigente → 404 `4073` (`OrganismProcedure`). La vigencia la publica el mock de
 *   adopciones (`vigencias.mock`); de una que no conoce no se sabe nada y no se la rechaza.
 * No puede validar que la localidad exista (no conoce otros datasources).
 */
@Injectable()
export class FichasLocalesMockDataSource extends FichasLocalesDataSource {
  readonly fuenteSimulada = true;
  /** Si alguien fuerza este mock con adopciones reales, las semillas (`op-*`, `loc-*`) no existen: arranca vacío. */
  private data: FilaMock[] = semillaAtadaAAdopciones(semilla);
  private readonly historial = new Map(this.data.map((fila) => [fila.id, historialDe(fila)]));

  constructor() {
    super();
    this.avisarActividad();
    // Sin baja: este mock es un singleton que vive lo mismo que la app.
    adopcionesDeshabilitadas$.subscribe((adopcionId) => this.despublicarDeAdopcion(adopcionId));
  }

  list(filtro?: FichasLocalesFiltro): Observable<FichaLocal[]> {
    const filas = filtro?.adopcionId
      ? this.data.filter((fila) => fila.organismProcedureId === filtro.adopcionId)
      : this.data;
    return of(filas.map((fila) => toFichaLocal({ ...fila }))).pipe(delay(DELAY));
  }

  getById(id: string): Observable<FichaLocal> {
    const fila = this.data.find((x) => x.id === id);
    return fila ? of(toFichaLocal({ ...fila })).pipe(delay(DELAY)) : this.errorInexistente(id);
  }

  create(form: FichaLocalFormValue): Observable<FichaLocal> {
    const request = toOrganismProcedureLocationRequest(form);
    if (!this.completo(request)) return this.errorDeValidacion();
    if (esAdopcionNoVigente(request.organismProcedureId)) return this.errorInexistente(request.organismProcedureId, 'OrganismProcedure');
    const duplicado = this.duplicado(request, null);
    if (duplicado) return this.errorDuplicado(duplicado);
    const nueva: FilaMock = {
      id: crypto.randomUUID(),
      ...this.contenido(request),
      publicationStatus: 'BORRADOR',
      rejectionReason: null,
      currentVersionNumber: 0,
    };
    this.data = [...this.data, nueva];
    return this.guardarVersion(nueva, {});
  }

  update(id: string, form: FichaLocalFormValue): Observable<FichaLocal> {
    const existente = this.data.find((x) => x.id === id);
    const request = toOrganismProcedureLocationRequest(form);
    // Igual que el backend: primero valida el DTO (`@Valid`), después busca la ficha.
    if (!this.completo(request)) return this.errorDeValidacion();
    if (!existente) return this.errorInexistente(id);
    if (esAdopcionNoVigente(request.organismProcedureId)) return this.errorInexistente(request.organismProcedureId, 'OrganismProcedure');
    const duplicado = this.duplicado(request, id);
    if (duplicado) return this.errorDuplicado(duplicado);
    // Igual que el backend: el PUT edita el contenido y conserva el estado vigente.
    return this.guardarVersion(existente, this.contenido(request));
  }

  transicion(id: string, transicion: TransicionBackend): Observable<FichaLocal> {
    const existente = this.data.find((x) => x.id === id);
    const destino = DESTINO_DE_TRANSICION[transicion];
    if (!existente) return this.errorInexistente(id);
    const exigeActiva = destino === 'PUBLICADO' || destino === 'DESPUBLICADO';
    if (!transicionPermitida(existente.publicationStatus, destino) || (exigeActiva && !existente.active)) {
      return this.errorDeTransicion();
    }
    if (destino === 'PUBLICADO' && esAdopcionNoVigente(existente.organismProcedureId ?? '')) return this.errorDeTransicion();
    return this.guardarVersion(existente, { publicationStatus: destino });
  }

  rechazar(id: string, motivo: string): Observable<FichaLocal> {
    if (!motivo.trim()) return this.errorDeValidacion();
    const existente = this.data.find((x) => x.id === id);
    if (!existente) return this.errorInexistente(id);
    if (!transicionPermitida(existente.publicationStatus, 'RECHAZADO')) return this.errorDeTransicion();
    return this.guardarVersion(existente, { publicationStatus: 'RECHAZADO', rejectionReason: motivo });
  }

  getVersiones(id: string): Observable<VersionDeFicha[]> {
    const versiones = this.historial.get(id);
    return versiones ? of(versiones.map(toVersionDeFicha)).pipe(delay(DELAY)) : this.errorInexistente(id);
  }

  desactivar(id: string): Observable<void> {
    const existente = this.data.find((x) => x.id === id);
    if (!existente) return this.errorInexistente(id);
    const estado: PublicationStatus = existente.publicationStatus === 'PUBLICADO' ? 'DESPUBLICADO' : existente.publicationStatus;
    return this.guardarVersion(existente, { active: false, publicationStatus: estado }).pipe(map(() => void 0));
  }

  /** `disablePublishedForAdoption`: deshabilitar la adopción despublica sus fichas publicadas; las demás no cambian. */
  private despublicarDeAdopcion(adopcionId: string): void {
    this.data
      .filter((fila) => fila.organismProcedureId === adopcionId && fila.publicationStatus === 'PUBLICADO')
      .forEach((fila) => this.guardarVersion(fila, { publicationStatus: 'DESPUBLICADO' }));
  }

  /** Los slugs del mock no existen en el backend: no hay dirección pública a la que llevar. */
  urlPublica(): string | null {
    return null;
  }

  private contenido(request: OrganismProcedureLocationRequestDTO): Omit<FilaMock, 'id' | 'publicationStatus' | 'rejectionReason' | 'currentVersionNumber'> {
    return {
      organismProcedureId: request.organismProcedureId,
      locationId: request.locationId,
      slug: request.slug,
      url: request.url,
      requirements: request.requirements,
      costs: request.costs,
      active: request.active,
    };
  }

  /** `@NotNull`/`@NotBlank` del DTO: si falta alguno, el backend responde 400 `4012`. */
  private completo(request: OrganismProcedureLocationRequestDTO): boolean {
    return !!request.organismProcedureId && !!request.locationId && !!request.slug.trim() && typeof request.active === 'boolean';
  }

  /**
   * `ensureActiveUniqueness`: el identificador de lo que choca (`adopción:localidad`, o el slug), o `null`. Una ficha
   * desactivada no ocupa su lugar, y guardar una inactiva no se valida.
   */
  private duplicado(request: OrganismProcedureLocationRequestDTO, exceptoId: string | null): string | null {
    if (!request.active) return null;
    const otras = this.data.filter((x) => x.active && x.id !== exceptoId);
    if (otras.some((x) => x.organismProcedureId === request.organismProcedureId && x.locationId === request.locationId)) {
      return `${request.organismProcedureId}:${request.locationId}`;
    }
    return otras.some((x) => x.slug === request.slug) ? request.slug : null;
  }

  /** Todo cambio pasa por acá: aplica los cambios, sube la versión y la suma al historial. */
  private guardarVersion(fila: FilaMock, cambios: Partial<FilaMock>): Observable<FichaLocal> {
    const nueva: FilaMock = { ...fila, ...cambios, currentVersionNumber: fila.currentVersionNumber + 1 };
    this.data = this.data.map((x) => (x.id === nueva.id ? nueva : x));
    this.historial.set(nueva.id, [
      ...(this.historial.get(nueva.id) ?? []), versionDe(nueva, nueva.currentVersionNumber, new Date()),
    ]);
    this.avisarActividad();
    return of(toFichaLocal({ ...nueva })).pipe(delay(DELAY));
  }

  /** Los mocks de puntos de atención y de adopciones responden según el estado de las fichas: acá se les avisa. */
  private avisarActividad(): void {
    registrarFichas(this.data.map((fila) => ({
      id: fila.id,
      activa: fila.active,
      adopcionId: fila.organismProcedureId,
      publicada: fila.publicationStatus === 'PUBLICADO',
    })));
  }

  private errorDeValidacion(): Observable<never> {
    return errorDeNegocio(API_CODES.VALIDATION, TEXTO_4012, 400);
  }

  private errorDuplicado(identificador: string): Observable<never> {
    return errorDeNegocio(API_CODES.ENTITY_CONFLICT, `El objeto OrganismProcedureLocation con el identificador ${identificador} existe.`);
  }

  private errorDeTransicion(): Observable<never> {
    return errorDeNegocio(API_CODES.PUBLICATION_TRANSITION_INVALID, TEXTO_4077);
  }

  private errorInexistente(id: string, etiqueta = 'OrganismProcedureLocation'): Observable<never> {
    return errorDeNegocio(API_CODES.ENTITY_NOT_FOUND, `El objeto ${etiqueta} con el identificador ${id} no existe.`, 404);
  }
}
