import { Injectable } from '@angular/core';
import { Observable, delay, map, of } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeNegocio } from '@core/mocks/mock-errors';
import { asignacionesVigentesDe } from '@core/mocks/vigencias.mock';
import { AuthTokenService } from '@core/services/auth-token.service';
import { canonicalizarSlug } from '@core/utils/slug.utils';
import { PlantillasDataSource } from './plantillas.datasource';
import { ProcedureTemplateRequestDTO, ProcedureTemplateResponseDTO } from '../models/plantilla.dto';
import { toPlantillaVM, toProcedureTemplateRequest } from '../mappers/plantillas.mapper';
import { PlantillaFormValue, PlantillaVM } from '../models/plantilla.vm';

const DELAY = 200;

/**
 * Semilla con la forma real del response. Los ids de los catálogos son los de sus mocks
 * (`mod-*`, `cat-*`, `tag-*`, `rec-*`, `lev-*`), así los nombres se resuelven también offline.
 */
const SEMILLA: ProcedureTemplateResponseDTO[] = [
  {
    id: 'pt-1',
    slugBase: 'obtener-licencia-de-conducir',
    titleBase: 'Obtener la licencia de conducir',
    shortDescription: 'Primera licencia de conducir para vehículos particulares.',
    longDescription: 'Trámite para obtener por primera vez la licencia nacional de conducir en la provincia.',
    modalityId: 'mod-1',
    mainCategoryId: 'cat-2',
    categoryIds: ['cat-1', 'cat-2'],
    tagIds: ['tag-1'],
    lifeEventIds: ['lev-3'],
    recipientIds: ['rec-1'],
    active: true,
  },
  {
    id: 'pt-2',
    slugBase: 'obtener-carnet-sanitario',
    titleBase: 'Obtener el carnet sanitario',
    shortDescription: 'Habilitación para manipular alimentos.',
    longDescription: null,
    modalityId: 'mod-3',
    mainCategoryId: 'cat-5',
    categoryIds: ['cat-4', 'cat-5'],
    tagIds: ['tag-4', 'tag-6'],
    lifeEventIds: ['lev-2'],
    recipientIds: ['rec-1', 'rec-2'],
    active: true,
  },
  {
    id: 'pt-3',
    slugBase: 'inscribirse-en-el-registro-de-emprendedores',
    titleBase: 'Inscribirse en el registro de emprendedores',
    shortDescription: null,
    longDescription: null,
    modalityId: 'mod-2',
    mainCategoryId: null,
    categoryIds: [],
    tagIds: [],
    lifeEventIds: ['lev-2'],
    recipientIds: ['rec-1'],
    active: true,
  },
];

/**
 * Implementación mock en memoria, fiel a las reglas de `ProcedureTemplateService`: listado solo de
 * activas, slug canonicalizado POR EL SERVIDOR y único (409 `4072`), plantilla inexistente (404 `4073`),
 * PUT total y DELETE lógico. Lee la sesión (`AuthTokenService`): con alcance de organismo solo se leen las asignadas. No puede validar que los ids de catálogo existan (no conoce otros datasources).
 *
 * `post` / `put` son el "servidor" simulado: reciben el request tal como viajaría y hacen lo que hace el
 * backend con él, sin confiar en que el front ya lo haya normalizado. `create` / `update` (el contrato del
 * datasource) solo arman el request y traducen la respuesta, igual que el datasource HTTP.
 */
@Injectable()
export class PlantillasMockDataSource extends PlantillasDataSource {
  private data: ProcedureTemplateResponseDTO[] = SEMILLA.map((dto) => ({ ...dto }));

  constructor(private auth: AuthTokenService) {
    super();
  }

  list(): Observable<PlantillaVM[]> {
    return of(this.visibles().filter((dto) => dto.active).map(toPlantillaVM)).pipe(delay(DELAY));
  }

  getById(id: string): Observable<PlantillaVM> {
    const dto = this.visibles().find((x) => x.id === id);
    return dto ? of(toPlantillaVM(dto)).pipe(delay(DELAY)) : this.noExiste();
  }

  create(form: PlantillaFormValue): Observable<PlantillaVM> {
    return this.post(toProcedureTemplateRequest(form)).pipe(map(toPlantillaVM));
  }

  update(id: string, form: PlantillaFormValue): Observable<PlantillaVM> {
    return this.put(id, toProcedureTemplateRequest(form)).pipe(map(toPlantillaVM));
  }

  /**
   * `POST /api/procedure-template` simulado (`ProcedureTemplateService.create`): canonicaliza el slug
   * recibido, exige que el canónico sea único y devuelve la plantilla con ESE slug, no con el enviado.
   */
  post(request: ProcedureTemplateRequestDTO): Observable<ProcedureTemplateResponseDTO> {
    const slugBase = canonicalizarSlug(request.slugBase);
    if (this.slugEnUso(slugBase, null)) return this.conflictoDeSlug();

    const nueva: ProcedureTemplateResponseDTO = { id: crypto.randomUUID(), ...request, slugBase };
    this.data = [...this.data, nueva];
    return of({ ...nueva }).pipe(delay(DELAY));
  }

  /** `PUT /api/procedure-template/{id}` simulado (`ProcedureTemplateService.update`): misma regla del slug. */
  put(id: string, request: ProcedureTemplateRequestDTO): Observable<ProcedureTemplateResponseDTO> {
    if (!this.data.some((x) => x.id === id)) return this.noExiste();

    const slugBase = canonicalizarSlug(request.slugBase);
    if (this.slugEnUso(slugBase, id)) return this.conflictoDeSlug();

    const actualizada: ProcedureTemplateResponseDTO = { id, ...request, slugBase };
    this.data = this.data.map((x) => (x.id === id ? actualizada : x));
    return of({ ...actualizada }).pipe(delay(DELAY));
  }

  desactivar(id: string): Observable<void> {
    if (!this.data.some((x) => x.id === id)) return this.noExiste();
    this.data = this.data.map((x) => (x.id === id ? { ...x, active: false } : x));
    return of(void 0).pipe(delay(DELAY));
  }

  /** Con alcance de organismo, solo las que tienen una asignación vigente a ese organismo (`c47c980`). */
  private visibles(): ProcedureTemplateResponseDTO[] {
    if (this.auth.getCurrentUser()?.scope !== 'organismo') return this.data;
    const asignadas = new Set(asignacionesVigentesDe(this.auth.getUserOrganismoId() ?? '').map((a) => a.plantillaId));
    return this.data.filter((dto) => asignadas.has(dto.id));
  }

  /** `uk_procedure_templates_slug_base`: el slug (ya canónico) es único entre TODAS (activas o no). */
  private slugEnUso(slugCanonico: string, exceptoId: string | null): boolean {
    return this.data.some((x) => x.id !== exceptoId && x.slugBase === slugCanonico);
  }

  private conflictoDeSlug(): Observable<never> {
    // 409 `4072`, como `ProcedureTemplateService.ensureUniqueSlug` (`586b670`); el status sale del código.
    return errorDeNegocio(API_CODES.ENTITY_CONFLICT, 'Ya existe una plantilla con ese slug');
  }

  private noExiste(): Observable<never> {
    return errorDeNegocio(API_CODES.ENTITY_NOT_FOUND, 'La plantilla no existe');
  }
}
