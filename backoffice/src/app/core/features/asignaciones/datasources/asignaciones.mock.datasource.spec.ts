import { firstValueFrom } from 'rxjs';
import { AuthUser } from '@core/models/auth.model';
import { AuthTokenService } from '@core/services/auth-token.service';
import { PuertoDeAdopciones, conectarAdopciones, registrarAdopciones, reiniciarAsignaciones } from '@core/mocks/vigencias.mock';
import { AsignacionFormValue } from '../models/asignacion.vm';
import { AsignacionesMockDataSource } from './asignaciones.mock.datasource';

type ErrorSimulado = { status?: number; error?: { code?: number; message?: string } } | null;

const HOY = new Date();
const enDias = (n: number): Date => new Date(HOY.getFullYear(), HOY.getMonth(), HOY.getDate() + n);
const form = (extra: Partial<AsignacionFormValue> = {}): AsignacionFormValue => ({
  plantillaId: 'pt-9', organismoId: 'org-1', activa: true, vigenteDesde: enDias(0), vigenteHasta: null, ...extra,
});
const codigo = (pedido: Promise<unknown>): Promise<unknown> =>
  pedido.then(() => null, (e: unknown) => [(e as ErrorSimulado)?.status, (e as ErrorSimulado)?.error?.code]);

function dsCon(scope: AuthUser['scope'], organismoId: string | null = null): AsignacionesMockDataSource {
  return new AsignacionesMockDataSource({
    getCurrentUser: () => ({ scope, organismoId }) as AuthUser, getUserOrganismoId: () => organismoId,
  } as AuthTokenService);
}

/** Mismos códigos y status que `ProcedureTemplateAssignmentService` (backend `c47c980`). */
describe('AsignacionesMockDataSource', () => {
  let ds: AsignacionesMockDataSource;
  let puerto: jasmine.SpyObj<PuertoDeAdopciones>;

  const estados = async (de = ds): Promise<Record<string, string>> =>
    Object.fromEntries((await firstValueFrom(de.list())).map((a) => [a.id, a.estadoDeAdopcion]));

  beforeEach(() => {
    reiniciarAsignaciones();
    registrarAdopciones([{ id: 'op-1', asignacionId: 'asig-1', habilitada: true, desde: enDias(-1), hasta: null }]);
    puerto = jasmine.createSpyObj<PuertoDeAdopciones>('PuertoDeAdopciones', { adoptar: 'op-nueva', deshabilitarDe: true });
    conectarAdopciones(puerto);
    ds = dsCon('global');
  });
  afterEach(() => {
    reiniciarAsignaciones();
    registrarAdopciones([]);
  });

  it('con alcance global ve todas con su estado; la futura llega como PENDIENTE, igual que en el backend', async () => {
    expect(await estados()).toEqual({
      'asig-1': 'ADOPTADA', 'asig-2': 'PENDIENTE', 'asig-3': 'PENDIENTE', 'asig-4': 'VENCIDA', 'asig-5': 'REVOCADA', 'asig-6': 'PENDIENTE',
    });
  });

  it('con alcance de organismo, solo las propias vigentes; una ajena o futura no existe para él', async () => {
    const propio = dsCon('organismo', 'org-1');
    expect(Object.keys(await estados(propio))).toEqual(['asig-2', 'asig-3']);
    for (const id of ['asig-1', 'asig-6']) {
      expect(await codigo(firstValueFrom(propio.getById(id)))).withContext(id).toEqual([404, 4073]);
      expect(await codigo(firstValueFrom(propio.adoptar(id)))).withContext(id).toEqual([404, 4073]);
    }
  });

  it('con alcance de organismo no se asigna, edita ni revoca: 403 4029', async () => {
    const propio = dsCon('organismo', 'org-1');
    expect(await codigo(firstValueFrom(propio.create(form())))).toEqual([403, 4029]);
    expect(await codigo(firstValueFrom(propio.update('asig-2', form())))).toEqual([403, 4029]);
    expect(await codigo(firstValueFrom(propio.revocar('asig-2')))).toEqual([403, 4029]);
    expect(puerto.deshabilitarDe).not.toHaveBeenCalled();
  });

  it('filtra por plantilla y por organismo', async () => {
    const lista = await firstValueFrom(ds.list({ plantillaId: 'pt-3', organismoId: 'org-1' }));
    expect(lista.map((a) => a.id)).toEqual(['asig-2', 'asig-6']);
  });

  it('crea una pendiente; si se pisa con otra activa, 409 4080; si empieza donde termina la otra, no', async () => {
    const creada = await firstValueFrom(ds.create(form({ vigenteHasta: enDias(10) })));
    expect(creada.estadoDeAdopcion).toBe('PENDIENTE');
    expect(await codigo(firstValueFrom(ds.create(form({ vigenteDesde: enDias(5) }))))).toEqual([409, 4080]);
    expect(await codigo(firstValueFrom(ds.create(form({ vigenteDesde: enDias(10) }))))).toBeNull();
  });

  it('el fin tiene que ser posterior al inicio (400 4012), y se mira antes que si existe', async () => {
    const mala = form({ vigenteDesde: enDias(2), vigenteHasta: enDias(2) });
    expect(await codigo(firstValueFrom(ds.create(mala)))).toEqual([400, 4012]);
    expect(await codigo(firstValueFrom(ds.update('no-existe', mala)))).toEqual([400, 4012]);
    expect(await codigo(firstValueFrom(ds.update('no-existe', form())))).toEqual([404, 4073]);
  });

  it('revocar deshabilita el trámite; repetirlo no hace nada y no falla', async () => {
    await firstValueFrom(ds.revocar('asig-1'));
    expect((await estados())['asig-1']).toBe('REVOCADA');
    await firstValueFrom(ds.revocar('asig-1'));
    expect(puerto.deshabilitarDe).toHaveBeenCalledOnceWith('asig-1');
  });

  it('si una ficha publicada está inactiva, 409 4077 y la asignación sigue activa (DELETE y PUT con active: false)', async () => {
    puerto.deshabilitarDe.and.returnValue(false);
    const apagada = form({ plantillaId: 'pt-1', organismoId: 'org-2', activa: false });
    expect(await codigo(firstValueFrom(ds.revocar('asig-1')))).toEqual([409, 4077]);
    expect(await codigo(firstValueFrom(ds.update('asig-1', apagada)))).toEqual([409, 4077]);
    expect((await estados())['asig-1']).toBe('ADOPTADA');
  });

  it('reactivar una que se pisa con otra activa → 4080; guardarla inactiva con esas fechas, no', async () => {
    const futura = { plantillaId: 'pt-3', vigenteDesde: enDias(1) };
    expect(await codigo(firstValueFrom(ds.update('asig-5', form(futura))))).toEqual([409, 4080]);
    expect(await codigo(firstValueFrom(ds.update('asig-5', form({ ...futura, activa: false }))))).toBeNull();
  });

  it('adoptar crea el trámite con la asignación; ya adoptada → 4080; futura, vencida o revocada → 4073', async () => {
    expect(await firstValueFrom(dsCon('organismo', 'org-1').adoptar('asig-3'))).toBe('op-nueva');
    expect(puerto.adoptar).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'asig-3', plantillaId: 'pt-2', organismoId: 'org-1' }));
    expect(await codigo(firstValueFrom(ds.adoptar('asig-1')))).toEqual([409, 4080]);
    for (const id of ['asig-4', 'asig-5', 'asig-6']) {
      expect(await codigo(firstValueFrom(ds.adoptar(id)))).withContext(id).toEqual([404, 4073]);
    }
  });
});
