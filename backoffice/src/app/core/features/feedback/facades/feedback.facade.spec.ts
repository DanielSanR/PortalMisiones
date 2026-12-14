import { Observable, Subject, firstValueFrom, of, throwError } from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { AdopcionesRepository } from '@features/adopciones';
import { FichasLocalesRepository } from '@features/fichas-locales';
import { LocalidadesRepository } from '@features/localidades';
import { OrganismosRepository } from '@features/organismos';
import { PlantillasRepository } from '@features/plantillas';
import { OpinionYaModeradaError } from '../domain/opinion-errores';
import { Opinion, OpinionVM } from '../models/feedback.vm';
import { FeedbackRepository } from '../repositories/feedback.repository';
import { FeedbackFacade } from './feedback.facade';

const opinion = (id: string, cambios: Partial<Opinion> = {}): Opinion => ({
  id, fichaId: 'fl-1', organismoId: 'org-1', esUtil: true, comentario: null, estado: 'PENDING',
  recibida: new Date('2026-12-14T12:00:00Z'), revisada: null, ...cambios,
});
const TODO = ['READ_VARIANT', 'READ_ADOPTION', 'READ_PROCEDURE', 'READ_ORGANISM'];

describe('FeedbackFacade', () => {
  let feedback: jasmine.SpyObj<FeedbackRepository>;
  let fichas: jasmine.SpyObj<FichasLocalesRepository>;
  let adopciones: jasmine.SpyObj<AdopcionesRepository>;
  let plantillas: jasmine.SpyObj<PlantillasRepository>;
  let organismos: jasmine.SpyObj<OrganismosRepository>;
  let localidades: jasmine.SpyObj<LocalidadesRepository>;
  let facade: FeedbackFacade;

  const enPantalla = (): Promise<OpinionVM[]> => firstValueFrom(facade.opiniones$);
  const listado = <T>(...items: unknown[]): Observable<T[]> => of(items as T[]);

  function crear(permisos = TODO): void {
    feedback = jasmine.createSpyObj('FeedbackRepository', ['list', 'moderar']);
    fichas = jasmine.createSpyObj('FichasLocalesRepository', ['list']);
    adopciones = jasmine.createSpyObj('AdopcionesRepository', ['list']);
    plantillas = jasmine.createSpyObj('PlantillasRepository', ['list']);
    organismos = jasmine.createSpyObj('OrganismosRepository', ['list']);
    localidades = jasmine.createSpyObj('LocalidadesRepository', ['getLocalidades']);
    feedback.list.and.returnValue(of([opinion('a'), opinion('b')]));
    fichas.list.and.returnValue(listado({ id: 'fl-1', slug: 'carnet-posadas', adopcionId: 'op-1', localidadId: 'loc-1' }));
    adopciones.list.and.returnValue(listado({ id: 'op-1', plantillaId: 'pt-1' }));
    plantillas.list.and.returnValue(listado({ id: 'pt-1', titulo: 'Obtener el carnet' }));
    organismos.list.and.returnValue(listado({ id: 'org-2', nombre: 'Rentas' }, { id: 'org-1', nombre: 'IPS' }));
    localidades.getLocalidades.and.returnValue(listado({ id: 'loc-1', nombre: 'Posadas' }));
    const auth = { can: (permiso: string) => permisos.includes(permiso) } as AuthTokenService;
    facade = new FeedbackFacade(feedback, fichas, adopciones, plantillas, organismos, localidades, auth);
  }

  describe('cargar', () => {
    it('pone nombre a cada opinión con los catálogos, leídos una sola vez', async () => {
      crear();
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      await firstValueFrom(facade.cargar({ estado: 'APPROVED', organismoId: 'org-1' }));

      expect((await enPantalla())[0]).toEqual(jasmine.objectContaining({
        tramiteTitulo: 'Obtener el carnet', fichaSlug: 'carnet-posadas', localidadNombre: 'Posadas', organismoNombre: 'IPS',
      }));
      expect(await firstValueFrom(facade.nombres$)).toEqual({
        fichas: 'ok', organismos: 'ok', opcionesDeOrganismo: [{ id: 'org-1', nombre: 'IPS' }, { id: 'org-2', nombre: 'Rentas' }],
      });
      expect(feedback.list.calls.allArgs()).toEqual([[{ estado: 'PENDING' }], [{ estado: 'APPROVED', organismoId: 'org-1' }]]);
      for (const leer of [fichas.list, adopciones.list, plantillas.list, organismos.list, localidades.getLocalidades]) {
        expect(leer).toHaveBeenCalledTimes(1);
      }
    });

    it('los catálogos sin aviso propio se piden sin diálogo global: lo que falte lo cuenta la bandeja', async () => {
      crear();
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      expect(organismos.list).toHaveBeenCalledOnceWith({ avisaLaPantalla: true });
      expect(localidades.getLocalidades).toHaveBeenCalledOnceWith({ avisaLaPantalla: true });
    });

    it('al volver a entrar relee los nombres', async () => {
      crear();
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }, true));
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }, true));
      expect(fichas.list).toHaveBeenCalledTimes(2);
      expect(organismos.list).toHaveBeenCalledTimes(2);
    });

    it('sin permiso para fichas ni organismos no pide ninguno, y trae las opiniones igual', async () => {
      crear(['READ_ADOPTION', 'READ_PROCEDURE', 'MODERATE_FEEDBACK']);
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));

      for (const leer of [fichas.list, adopciones.list, plantillas.list, organismos.list, localidades.getLocalidades]) {
        expect(leer).not.toHaveBeenCalled();
      }
      const [primera] = await enPantalla();
      expect([primera.id, primera.tramiteTitulo, primera.fichaSlug, primera.organismoNombre]).toEqual(['a', null, null, null]);
      expect(await firstValueFrom(facade.nombres$)).toEqual({ fichas: 'sin-permiso', organismos: 'sin-permiso', opcionesDeOrganismo: [] });
    });

    it('un catálogo que falla no tumba la bandeja, se informa y se vuelve a pedir en la próxima carga', async () => {
      crear();
      plantillas.list.and.returnValue(throwError(() => new Error('500')));
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      expect((await firstValueFrom(facade.nombres$))?.fichas).toBe('error');
      expect((await enPantalla())[0]).toEqual(jasmine.objectContaining({ tramiteTitulo: null, fichaSlug: 'carnet-posadas', organismoNombre: 'IPS' }));

      plantillas.list.and.returnValue(listado({ id: 'pt-1', titulo: 'Obtener el carnet' }));
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      expect((await firstValueFrom(facade.nombres$))?.fichas).toBe('ok');
      expect((await enPantalla())[0].tramiteTitulo).toBe('Obtener el carnet');
      expect(organismos.list).toHaveBeenCalledTimes(1);
    });

    it('vacía la lista al empezar y una respuesta vieja que llega tarde no pisa a la nueva', async () => {
      crear();
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      const lenta$ = new Subject<Opinion[]>();
      feedback.list.and.returnValue(lenta$);
      facade.cargar({ estado: 'APPROVED' }).subscribe();
      expect(await enPantalla()).toEqual([]);

      feedback.list.and.returnValue(of([opinion('nueva', { estado: 'REJECTED' })]));
      await firstValueFrom(facade.cargar({ estado: 'REJECTED' }));
      lenta$.next([opinion('vieja', { estado: 'APPROVED' })]);
      lenta$.complete();
      expect((await enPantalla()).map((o) => o.id)).toEqual(['nueva']);
    });
  });

  describe('moderar', () => {
    beforeEach(async () => {
      crear();
      await firstValueFrom(facade.cargar({ estado: 'PENDING' }));
      feedback.list.calls.reset();
      feedback.moderar.and.returnValue(of(opinion('a', { estado: 'APPROVED' })));
    });

    it('relee solo las de esa ficha y ese estado, modera y la saca de la lista', async () => {
      await firstValueFrom(facade.moderar((await enPantalla())[0], 'aprobar'));
      expect(feedback.list).toHaveBeenCalledOnceWith({ estado: 'PENDING', fichaId: 'fl-1' });
      expect(feedback.moderar).toHaveBeenCalledOnceWith('a', 'aprobar');
      expect((await enPantalla()).map((o) => o.id)).toEqual(['b']);
    });

    it('si ya estaba moderada no escribe nada: falla con su error y la deja a la vista', async () => {
      feedback.list.and.returnValue(of([opinion('b')]));
      const err = await firstValueFrom(facade.moderar((await enPantalla())[0], 'rechazar')).then(() => null, (e: unknown) => e);
      expect(err).toBeInstanceOf(OpinionYaModeradaError);
      expect(feedback.moderar).not.toHaveBeenCalled();
      expect((await enPantalla()).map((o) => o.id)).toEqual(['a', 'b']);
    });

    it('si la llamada falla, la opinión sigue en la lista', async () => {
      feedback.moderar.and.returnValue(throwError(() => new Error('500')));
      await firstValueFrom(facade.moderar((await enPantalla())[0], 'aprobar')).catch(() => undefined);
      expect((await enPantalla()).length).toBe(2);
    });
  });
});
