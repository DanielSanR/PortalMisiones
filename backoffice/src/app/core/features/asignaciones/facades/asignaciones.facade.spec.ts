import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom, of, throwError } from 'rxjs';
import { AuthUser } from '@core/models/auth.model';
import { AuthTokenService } from '@core/services/auth-token.service';
import { Adopcion, AdopcionesRepository } from '@features/adopciones';
import { OrganismoVM, OrganismosRepository } from '@features/organismos';
import { PlantillaVM, PlantillasRepository } from '@features/plantillas';
import { VigenciaInvertidaError } from '@core/utils/vigencia.utils';
import { AsignacionSolapadaError } from '../domain/asignacion-solapada';
import { SinPermisoDeOrganismosError } from '../domain/sin-permiso-de-organismos';
import { Asignacion, AsignacionFormValue } from '../models/asignacion.vm';
import { AsignacionesRepository } from '../repositories/asignaciones.repository';
import { AsignacionesFacade } from './asignaciones.facade';

const FECHAS = { vigenteDesde: new Date(2020, 0, 1), vigenteHasta: null };
const PENDIENTE: Asignacion = {
  id: 'as-1', plantillaId: 'p-1', organismoId: 'o-1', activa: true, estadoDeAdopcion: 'PENDIENTE', ...FECHAS,
};
const ADOPTADA: Asignacion = { ...PENDIENTE, id: 'as-2', organismoId: 'o-2', estadoDeAdopcion: 'ADOPTADA' };
const rechazo = (status: number, code: number): HttpErrorResponse => new HttpErrorResponse({ status, error: { code } });
const fallo = (pedido: Promise<unknown>): Promise<unknown> => pedido.then(() => null, (e: unknown) => e);

describe('AsignacionesFacade', () => {
  let facade: AsignacionesFacade;
  let repo: jasmine.SpyObj<AsignacionesRepository>;
  let adopciones: jasmine.SpyObj<AdopcionesRepository>;
  let organismos: jasmine.SpyObj<OrganismosRepository>;
  let plantillas: jasmine.SpyObj<PlantillasRepository>;
  let permisos: string[];
  let usuario$: BehaviorSubject<AuthUser | null>;

  const filas = () => firstValueFrom(facade.asignaciones$);
  const cargar = (...lista: Asignacion[]) => {
    repo.list.and.returnValue(of(lista));
    return firstValueFrom(facade.loadAsignaciones());
  };

  beforeEach(() => {
    permisos = ['READ_PROCEDURE', 'READ_ORGANISM'];
    usuario$ = new BehaviorSubject<AuthUser | null>({ id: 'u-1', scope: 'global' } as AuthUser);
    repo = jasmine.createSpyObj<AsignacionesRepository>('repo', ['list', 'getById', 'create', 'update', 'revocar', 'adoptar']);
    adopciones = jasmine.createSpyObj<AdopcionesRepository>('adopciones', ['list']);
    adopciones.list.and.returnValue(of([{ id: 'op-2', asignacionId: 'as-2' }] as Adopcion[]));
    organismos = jasmine.createSpyObj<OrganismosRepository>('organismos', ['list']);
    organismos.list.and.returnValue(of([
      { id: 'o-2', nombre: 'Rentas', activo: true }, { id: 'o-1', nombre: 'IPS', activo: true }, { id: 'o-3', nombre: 'Cerrado', activo: false },
    ] as OrganismoVM[]));
    plantillas = jasmine.createSpyObj<PlantillasRepository>('plantillas', ['list', 'getById']);
    plantillas.list.and.returnValue(of([
      { id: 'p-1', titulo: 'Obtener el carnet', activa: true }, { id: 'p-2', titulo: 'Vieja', activa: false },
    ] as PlantillaVM[]));
    plantillas.getById.and.callFake((id: string) => of({ id, titulo: 'Obtener el carnet', activa: true } as PlantillaVM));
    TestBed.configureTestingModule({
      providers: [
        { provide: AsignacionesRepository, useValue: repo },
        { provide: AdopcionesRepository, useValue: adopciones },
        { provide: PlantillasRepository, useValue: plantillas },
        { provide: OrganismosRepository, useValue: organismos },
        {
          provide: AuthTokenService,
          useValue: {
            getCurrentUser$: () => usuario$, can: (p: string) => permisos.includes(p),
            getUserOrganismo: () => null, getUserOrganismoId: () => usuario$.value?.organismoId ?? null,
          },
        },
      ],
    });
    facade = TestBed.inject(AsignacionesFacade);
  });

  it('lista con nombres, estado y el trámite que salió de cada una', async () => {
    const futura = { ...PENDIENTE, id: 'as-3', vigenteDesde: new Date(Date.now() + 86_400_000) };
    const lista = await cargar(PENDIENTE, ADOPTADA, futura);
    expect(lista.map((a) => [a.plantillaTitulo, a.organismoNombre, a.estado, a.tramiteId])).toEqual([
      ['Obtener el carnet', 'IPS', 'pendiente', null], ['Obtener el carnet', 'Rentas', 'adoptada', 'op-2'],
      ['Obtener el carnet', 'IPS', 'programada', null],
    ]);
  });

  it('sin READ_ORGANISM no pide el catálogo y el nombre queda sin resolver, sin error', async () => {
    permisos = ['READ_PROCEDURE'];
    expect((await cargar(PENDIENTE))[0].organismoNombre).toBeNull();
    expect(organismos.list).not.toHaveBeenCalled();
  });

  it('si no se pueden leer los trámites, se pierde el enlace y no la lista', async () => {
    adopciones.list.and.returnValue(throwError(() => rechazo(500, 5000)));
    expect((await cargar(ADOPTADA)).map((a) => [a.estado, a.tramiteId])).toEqual([['adoptada', null]]);
  });

  it('"puede elegir organismo" sigue a la sesión: se habilita cuando llega el permiso', () => {
    permisos = ['READ_PROCEDURE'];
    const vistos: boolean[] = [];
    const suscripcion = facade.puedeElegirOrganismo$.subscribe((v) => vistos.push(v));
    permisos = ['READ_PROCEDURE', 'READ_ORGANISM'];
    usuario$.next({ ...usuario$.value! });
    expect(vistos).toEqual([false, true]);
    suscripcion.unsubscribe();
  });

  it('al cambiar de cuenta vacía la lista', async () => {
    await cargar(PENDIENTE);
    expect((await filas()).length).toBe(1);
    usuario$.next({ id: 'u-2', scope: 'organismo', organismoId: 'o-1' } as AuthUser);
    expect(await filas()).toEqual([]);
  });

  it('las opciones del alta son solo lo activo, por nombre', async () => {
    expect(await firstValueFrom(facade.getOpciones())).toEqual({
      plantillas: [{ id: 'p-1', nombre: 'Obtener el carnet' }], organismos: [{ id: 'o-1', nombre: 'IPS' }, { id: 'o-2', nombre: 'Rentas' }],
    });
  });

  it('sin permiso para ver los organismos no pide nada y lo dice con un error propio', async () => {
    permisos = ['READ_PROCEDURE'];
    expect(await fallo(firstValueFrom(facade.getOpciones()))).toBeInstanceOf(SinPermisoDeOrganismosError);
    expect([organismos.list.calls.count(), plantillas.list.calls.count()]).toEqual([0, 0]);
  });

  it('un organismo creado después de abrir la lista se nombra al asignarle; uno que sigue sin aparecer se busca una sola vez', async () => {
    await cargar(PENDIENTE);
    repo.create.and.returnValue(of({ ...PENDIENTE, id: 'as-9', organismoId: 'o-9' }));
    const asignar = () => firstValueFrom(facade.asignar({ plantillaId: 'p-1', organismoId: 'o-9', ...FECHAS }));
    organismos.list.calls.reset();
    expect((await asignar()).organismoNombre).toBeNull();
    expect((await asignar()).organismoNombre).toBeNull();
    expect(organismos.list).toHaveBeenCalledTimes(1);

    organismos.list.and.returnValue(of([{ id: 'o-8', nombre: 'Nuevo', activo: true }] as OrganismoVM[]));
    repo.create.and.returnValue(of({ ...PENDIENTE, id: 'as-8', organismoId: 'o-8' }));
    expect((await asignar()).organismoNombre).toBe('Nuevo');
  });

  it('dice si la plantilla está activa; si la lectura falla, no lo sabe', async () => {
    plantillas.getById.and.callFake((id: string) => (id === 'p-3'
      ? of({ id, titulo: 'Desactivada', activa: false } as PlantillaVM)
      : throwError(() => rechazo(500, 5000))));
    const lista = await cargar(PENDIENTE, { ...PENDIENTE, id: 'as-3', plantillaId: 'p-3' }, { ...PENDIENTE, id: 'as-4', plantillaId: 'p-4' });
    expect(lista.map((a) => a.plantillaActiva)).toEqual([true, false, null]);
  });

  it('asignar la crea activa y la suma a la lista', async () => {
    await cargar();
    repo.create.and.returnValue(of(PENDIENTE));
    await firstValueFrom(facade.asignar({ plantillaId: 'p-1', organismoId: 'o-1', ...FECHAS }));
    expect(repo.create).toHaveBeenCalledOnceWith({ plantillaId: 'p-1', organismoId: 'o-1', activa: true, ...FECHAS });
    expect((await filas()).map((a) => a.id)).toEqual(['as-1']);
  });

  it('cambiar la vigencia relee antes: si otra persona la revocó, no la reactiva', async () => {
    await cargar(PENDIENTE);
    repo.getById.and.returnValue(of({ ...PENDIENTE, activa: false }));
    repo.update.and.callFake((id: string, form: AsignacionFormValue) => of({ ...form, id, estadoDeAdopcion: 'REVOCADA' as const }));
    const hasta = new Date(2030, 0, 1);
    await firstValueFrom(facade.cambiarVigencia('as-1', { vigenteHasta: hasta }));
    expect(repo.update).toHaveBeenCalledOnceWith('as-1', jasmine.objectContaining({ activa: false, vigenteHasta: hasta }));
    expect((await filas())[0].estado).toBe('revocada');
  });

  it('cambiar una fecha no pisa la otra, que otra persona acaba de cambiar', async () => {
    await cargar(PENDIENTE);
    const vigenteHasta = new Date(2029, 5, 30, 23, 59, 59);
    repo.getById.and.returnValue(of({ ...PENDIENTE, vigenteHasta }));
    repo.update.and.returnValue(of(PENDIENTE));
    const vigenteDesde = new Date(2021, 0, 1);
    await firstValueFrom(facade.cambiarVigencia('as-1', { vigenteDesde }));
    expect(repo.update).toHaveBeenCalledOnceWith('as-1', jasmine.objectContaining({ vigenteDesde, vigenteHasta }));
  });

  it('si con la fecha que cambió otra persona queda invertida, no guarda y la fila muestra las actuales', async () => {
    await cargar(PENDIENTE);
    const actual = { vigenteDesde: new Date(2020, 0, 1), vigenteHasta: new Date(2022, 0, 1) };
    repo.getById.and.returnValue(of({ ...PENDIENTE, ...actual }));
    const error = await fallo(firstValueFrom(facade.cambiarVigencia('as-1', { vigenteDesde: new Date(2023, 0, 1) })));
    expect(error).toBeInstanceOf(VigenciaInvertidaError);
    expect(repo.update).not.toHaveBeenCalled();
    expect((await filas())[0].vigenteHasta).toEqual(actual.vigenteHasta);
  });

  it('reactivar manda activa con las fechas que tenga ahora', async () => {
    const actual = { ...PENDIENTE, activa: false, vigenteDesde: new Date(2021, 0, 1) };
    repo.getById.and.returnValue(of(actual));
    repo.update.and.returnValue(of({ ...actual, activa: true }));
    await firstValueFrom(facade.reactivar('as-1'));
    expect(repo.update).toHaveBeenCalledOnceWith('as-1', {
      plantillaId: 'p-1', organismoId: 'o-1', activa: true, vigenteDesde: new Date(2021, 0, 1), vigenteHasta: null,
    });
  });

  it('revocar deja la fila revocada y sin trámite; adoptar, adoptada y con el suyo', async () => {
    await cargar(PENDIENTE, ADOPTADA);
    repo.revocar.and.returnValue(of(undefined));
    repo.adoptar.and.returnValue(of('op-1'));
    await firstValueFrom(facade.revocar('as-2'));
    expect(await firstValueFrom(facade.adoptar('as-1'))).toBe('op-1');
    expect((await filas()).map((a) => [a.id, a.estado, a.activa, a.tramiteId])).toEqual([
      ['as-1', 'adoptada', true, 'op-1'], ['as-2', 'revocada', false, null],
    ]);
  });

  describe('un 4080 al guardar', () => {
    const guardar = (): Promise<unknown> => fallo(firstValueFrom(facade.asignar({ plantillaId: 'p-1', organismoId: 'o-1', ...FECHAS })));

    it('dice con cuál se pisa: la activa que comparte período', async () => {
      repo.create.and.returnValue(throwError(() => rechazo(409, 4080)));
      const anterior = { ...PENDIENTE, id: 'vieja', vigenteDesde: new Date(2010, 0, 1), vigenteHasta: new Date(2011, 0, 1) };
      const culpable = { ...PENDIENTE, id: 'culpable', vigenteDesde: new Date(2022, 0, 1) };
      repo.list.and.returnValue(of([anterior, { ...PENDIENTE, id: 'revocada', activa: false }, culpable]));
      const error = await guardar() as AsignacionSolapadaError;
      expect(error).toBeInstanceOf(AsignacionSolapadaError);
      expect(error.solapada.vigenteDesde).toEqual(culpable.vigenteDesde);
      expect(repo.list).toHaveBeenCalledOnceWith({ plantillaId: 'p-1', organismoId: 'o-1' });
    });

    it('al editar no se señala a sí misma', async () => {
      repo.getById.and.returnValue(of(PENDIENTE));
      repo.update.and.returnValue(throwError(() => rechazo(409, 4080)));
      const culpable = { ...PENDIENTE, id: 'culpable', vigenteDesde: new Date(2022, 0, 1) };
      repo.list.and.returnValue(of([PENDIENTE, culpable]));
      const error = await fallo(firstValueFrom(facade.cambiarVigencia('as-1', FECHAS))) as AsignacionSolapadaError;
      expect(error.solapada.vigenteDesde).toEqual(culpable.vigenteDesde);
    });

    it('si no se puede saber cuál, sigue el rechazo original; otro código ni se busca', async () => {
      const original = rechazo(409, 4080);
      repo.create.and.returnValue(throwError(() => original));
      repo.list.and.returnValue(throwError(() => rechazo(500, 5000)));
      expect(await guardar()).toBe(original);

      repo.list.calls.reset();
      repo.create.and.returnValue(throwError(() => rechazo(400, 4012)));
      await guardar();
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('releer tras un rechazo', () => {
    it('trae cómo quedó la fila', async () => {
      await cargar(PENDIENTE);
      adopciones.list.and.returnValue(of([{ id: 'op-1', asignacionId: 'as-1' }] as Adopcion[]));
      repo.getById.and.returnValue(of({ ...PENDIENTE, estadoDeAdopcion: 'ADOPTADA' }));
      await firstValueFrom(facade.releer('as-1'));
      expect((await filas()).map((a) => [a.estado, a.tramiteId])).toEqual([['adoptada', 'op-1']]);
    });

    it('si desactivaron la plantilla, la fila se entera', async () => {
      await cargar(PENDIENTE);
      expect((await filas())[0].plantillaActiva).toBeTrue();
      repo.getById.and.returnValue(of(PENDIENTE));
      plantillas.getById.and.returnValue(of({ id: 'p-1', titulo: 'Obtener el carnet', activa: false } as PlantillaVM));
      await firstValueFrom(facade.releer('as-1'));
      expect((await filas())[0].plantillaActiva).toBeFalse();
    });

    it('si la sesión ya no la ve, sale de la lista; si la lectura falla por otra cosa, queda', async () => {
      await cargar(PENDIENTE);
      repo.getById.and.returnValue(throwError(() => rechazo(500, 5000)));
      await firstValueFrom(facade.releer('as-1'));
      expect((await filas()).length).toBe(1);
      repo.getById.and.returnValue(throwError(() => rechazo(404, 4073)));
      await firstValueFrom(facade.releer('as-1'));
      expect(await filas()).toEqual([]);
    });
  });
});
