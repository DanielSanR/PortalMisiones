import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { OrganismoDeSesion } from '@core/models/auth.model';
import { PlantillaVM, PlantillasRepository } from '@features/plantillas';
import { OrganismoVM, OrganismosRepository } from '@features/organismos';
import { AdopcionesRepository } from '../repositories/adopciones.repository';
import { Adopcion, AdopcionFormValue } from '../models/adopcion.vm';
import { AdopcionesFacade } from './adopciones.facade';

const IPS: OrganismoDeSesion = { id: 'org-1', nombre: 'Instituto de Previsión Social', sigla: 'IPS' };
const ADOPCION: Adopcion = {
  id: 'a-1', asignacionId: 'as-1', plantillaId: 'pt-1', organismoId: 'org-1', organismoTitularId: null, habilitada: true,
  vigenteDesde: new Date(2026, 0, 1), vigenteHasta: null,
};

/** Organismo de la sesión (`/api/auth/me`, backend `586b670`, G-2) en "Trámites del organismo". */
describe('AdopcionesFacade — organismo de la sesión', () => {
  let organismos: jasmine.SpyObj<OrganismosRepository>;
  let plantillas: jasmine.SpyObj<PlantillasRepository>;
  let adopciones: jasmine.SpyObj<AdopcionesRepository>;

  function crear(sesion: { organismo: OrganismoDeSesion | null; permisos: string[] }): AdopcionesFacade {
    organismos = jasmine.createSpyObj<OrganismosRepository>('OrganismosRepository', ['list']);
    organismos.list.and.returnValue(of([]));
    plantillas = jasmine.createSpyObj<PlantillasRepository>('PlantillasRepository', ['list', 'getById']);
    plantillas.list.and.returnValue(of([
      { id: 'pt-1', titulo: 'Obtener el carnet', activa: true },
      { id: 'pt-2', titulo: 'Desactivada', activa: false },
    ] as PlantillaVM[]));
    plantillas.getById.and.callFake((id: string) => of({ id, titulo: 'Obtener el carnet', activa: true } as PlantillaVM));
    adopciones = jasmine.createSpyObj<AdopcionesRepository>('AdopcionesRepository', ['list', 'getById', 'update']);
    adopciones.update.and.callFake((id: string, form: AdopcionFormValue) => of({ ...form, id }));
    adopciones.getById.and.returnValue(of(ADOPCION));
    adopciones.list.and.returnValue(of([ADOPCION]));

    TestBed.configureTestingModule({
      providers: [
        { provide: AdopcionesRepository, useValue: adopciones },
        { provide: PlantillasRepository, useValue: plantillas },
        { provide: OrganismosRepository, useValue: organismos },
        {
          provide: AuthTokenService,
          useValue: {
            getCurrentUser$: () => of(null),
            can: (permiso: string) => sesion.permisos.includes(permiso),
            getUserOrganismo: () => sesion.organismo,
            getUserOrganismoId: () => sesion.organismo?.id ?? null,
          },
        },
      ],
    });
    return TestBed.inject(AdopcionesFacade);
  }

  describe('título de una plantilla que la sesión no puede leer (asignación vencida o revocada)', () => {
    const sinAsignar = (): AdopcionesFacade => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE'] });
      plantillas.list.and.returnValue(of([]));
      return facade;
    };

    it('el trámite se lista igual, sin título y sin error, y el 404 no se vuelve a pedir', async () => {
      const facade = sinAsignar();
      plantillas.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { code: 4073 } })));

      const [fila] = await firstValueFrom(facade.loadAdopciones());
      expect([fila.id, fila.plantillaTitulo]).toEqual(['a-1', null]);
      await firstValueFrom(facade.loadAdopciones());
      expect(plantillas.getById).toHaveBeenCalledOnceWith('pt-1');
    });

    it('si después vuelve a estar asignada, el título aparece al recargar', async () => {
      const facade = sinAsignar();
      plantillas.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await firstValueFrom(facade.loadAdopciones());

      plantillas.list.and.returnValue(of([{ id: 'pt-1', titulo: 'Obtener el carnet', activa: true }] as PlantillaVM[]));
      expect((await firstValueFrom(facade.loadAdopciones()))[0].plantillaTitulo).toBe('Obtener el carnet');
    });

    it('el detalle lo vuelve a leer: si renovaron la asignación, aparece sin recargar la app', async () => {
      const facade = sinAsignar();
      plantillas.getById.and.returnValues(
        throwError(() => new HttpErrorResponse({ status: 404 })), of({ id: 'pt-1', titulo: 'Obtener el carnet' } as PlantillaVM),
      );
      expect((await firstValueFrom(facade.loadAdopciones()))[0].plantillaTitulo).toBeNull();
      expect((await firstValueFrom(facade.getDetalle('a-1'))).plantillaTitulo).toBe('Obtener el carnet');
    });

    it('si dejó de poder leerla con la app abierta, el detalle no sigue mostrando el título del listado', async () => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE'] });
      expect((await firstValueFrom(facade.loadAdopciones()))[0].plantillaTitulo).toBe('Obtener el carnet');
      plantillas.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      expect((await firstValueFrom(facade.getDetalle('a-1'))).plantillaTitulo).toBeNull();
    });

    it('un fallo que no es 404 se reintenta en el próximo uso', async () => {
      const facade = sinAsignar();
      plantillas.getById.and.returnValues(
        throwError(() => new HttpErrorResponse({ status: 500 })), of({ id: 'pt-1', titulo: 'Desactivada' } as PlantillaVM),
      );
      expect((await firstValueFrom(facade.loadAdopciones()))[0].plantillaTitulo).toBeNull();
      expect((await firstValueFrom(facade.loadAdopciones()))[0].plantillaTitulo).toBe('Desactivada');
    });
  });

  describe('guardar', () => {
    it('cambia solo lo tocado sobre lo que hay guardado ahora: no pisa la otra fecha ni vuelve a habilitar', async () => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE'] });
      const ahora = { ...ADOPCION, habilitada: false, vigenteDesde: new Date(2026, 2, 1) };
      adopciones.getById.and.returnValue(of(ahora));
      const vigenteHasta = new Date(2026, 11, 31, 23, 59, 59);
      await firstValueFrom(facade.update('a-1', { vigenteHasta }));
      expect(adopciones.update).toHaveBeenCalledOnceWith('a-1', {
        asignacionId: 'as-1', plantillaId: 'pt-1', organismoId: 'org-1', organismoTitularId: null, habilitada: false,
        vigenteDesde: ahora.vigenteDesde, vigenteHasta,
      });
    });

    it('rehabilitar reenvía la vigencia guardada', async () => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE'] });
      adopciones.getById.and.returnValue(of({ ...ADOPCION, habilitada: false }));
      await firstValueFrom(facade.update('a-1', { habilitada: true }));
      expect(adopciones.update.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({
        habilitada: true, vigenteDesde: ADOPCION.vigenteDesde, vigenteHasta: null,
      }));
    });
  });

  describe('nombre del organismo en el listado', () => {
    it('sin READ_ORGANISM, el organismo propio se nombra con la sesión en vez de quedar "no disponible"', async () => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE'] });

      const [fila] = await firstValueFrom(facade.loadAdopciones());

      expect(organismos.list).not.toHaveBeenCalled();
      expect(fila.organismoNombre).toBe('Instituto de Previsión Social (IPS)');
      expect(fila.plantillaTitulo).toBe('Obtener el carnet');
    });

    it('con READ_ORGANISM también: el organismo propio lleva la etiqueta de la sesión, no el nombre del catálogo', async () => {
      const facade = crear({ organismo: IPS, permisos: ['READ_PROCEDURE', 'READ_ORGANISM'] });
      organismos.list.and.returnValue(of([{ id: 'org-1', nombre: 'IPS (catálogo)' }, { id: 'org-2', nombre: 'Rentas' }] as OrganismoVM[]));

      const [fila] = await firstValueFrom(facade.loadAdopciones());

      expect(fila.organismoNombre).toBe('Instituto de Previsión Social (IPS)');
    });

    it('sin organismo en la sesión ni READ_ORGANISM, el nombre sigue sin resolverse (como antes)', async () => {
      const facade = crear({ organismo: null, permisos: ['READ_PROCEDURE'] });

      const [fila] = await firstValueFrom(facade.loadAdopciones());

      expect(fila.organismoNombre).toBeNull();
    });
  });
});
