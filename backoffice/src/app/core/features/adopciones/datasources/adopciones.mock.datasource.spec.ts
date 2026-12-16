import { firstValueFrom } from 'rxjs';
import { AuthUser } from '@core/models/auth.model';
import { AuthTokenService } from '@core/services/auth-token.service';
import { adopcionesDeshabilitadas$, registrarFichas } from '@core/mocks/fichas-activas.mock';
import { adopcionHabilitadaDe, esAdopcionNoVigente, puertoDeAdopciones, registrarAdopciones } from '@core/mocks/vigencias.mock';
import { AdopcionFormValue } from '../models/adopcion.vm';
import { AdopcionesMockDataSource } from './adopciones.mock.datasource';

type ErrorSimulado = { status?: number; error?: { code?: number; message?: string } } | null;

const HOY = new Date();
const enDias = (n: number): Date => new Date(HOY.getFullYear(), HOY.getMonth(), HOY.getDate() + n);

/** `op-1` de la semilla: `pt-1` en `org-2`, vigente y sin fin, con su asignación vigente. */
const form = (extra: Partial<AdopcionFormValue> = {}): AdopcionFormValue => ({
  asignacionId: 'asig-1', plantillaId: 'pt-1', organismoId: 'org-2', organismoTitularId: null, habilitada: true,
  vigenteDesde: enDias(0), vigenteHasta: null,
  ...extra,
});

const rechazo = (pedido: Promise<unknown>): Promise<ErrorSimulado> => pedido.then(() => null, (e: unknown) => e as ErrorSimulado);
const codigo = (err: ErrorSimulado): [number | undefined, number | undefined] => [err?.status, err?.error?.code];

function dsCon(scope: AuthUser['scope'], organismoId: string | null = null): AdopcionesMockDataSource {
  return new AdopcionesMockDataSource({
    getCurrentUser: () => ({ scope, organismoId }) as AuthUser, getUserOrganismoId: () => organismoId,
  } as AuthTokenService);
}

/** Mismos códigos Y status HTTP que `OrganismProcedureService` (backend `c47c980`). */
describe('AdopcionesMockDataSource', () => {
  let ds: AdopcionesMockDataSource;

  beforeEach(() => { ds = dsCon('global'); });
  afterEach(() => {
    registrarFichas([]);
    registrarAdopciones([]);
  });

  it('editar hacia un período que pisa otra adopción habilitada → 409 con código 4080', async () => {
    // `op-2` pasa a ser la misma plantilla y organismo que `op-1`.
    expect(codigo(await rechazo(firstValueFrom(ds.update('op-2', form()))))).toEqual([409, 4080]);
  });

  it('fin que no es posterior al inicio → 400 con código 4012', async () => {
    const err = await rechazo(firstValueFrom(ds.update('op-1', form({ vigenteDesde: enDias(10), vigenteHasta: enDias(5) }))));
    expect(codigo(err)).toEqual([400, 4012]);
  });

  it('con la asignación vencida o revocada no se puede guardar → 404 4073 que nombra la asignación', async () => {
    for (const [id, plantillaId, asignacionId] of [['op-4', 'pt-1', 'asig-4'], ['op-5', 'pt-2', 'asig-5']]) {
      const err = await rechazo(firstValueFrom(ds.update(id, form({ asignacionId, plantillaId, organismoId: 'org-3' }))));
      expect(codigo(err)).withContext(id).toEqual([404, 4073]);
      expect(err?.error?.message).withContext(id).toContain('ProcedureTemplateAssignment');
    }
  });

  it('guardar conserva la asignación propia aunque haya otra futura de la misma plantilla y organismo', async () => {
    const guardada = await firstValueFrom(ds.update('op-2', form({ asignacionId: 'asig-2', plantillaId: 'pt-3', organismoId: 'org-1' })));
    expect(guardada.asignacionId).toBe('asig-2');
  });

  it('una asignación que ya usa otro trámite habilitado → 500 con código 5000 (índice único, sin validación previa)', async () => {
    // Fechas que no se pisan con `op-1`: pasa el control de solapamiento y lo frena la base.
    await firstValueFrom(ds.update('op-1', form({ vigenteHasta: enDias(5) })));
    const err = await rechazo(firstValueFrom(ds.update('op-2', form({ vigenteDesde: enDias(10) }))));
    expect(codigo(err)).toEqual([500, 5000]);
  });

  it('adopción inexistente → 404 con código 4073', async () => {
    expect(codigo(await rechazo(firstValueFrom(ds.getById('no-existe'))))).toEqual([404, 4073]);
  });

  describe('alcance de la sesión', () => {
    it('con alcance de organismo solo ve las suyas; con alcance global, todas las habilitadas', async () => {
      expect((await firstValueFrom(ds.list())).map((a) => a.id)).toEqual(['op-1', 'op-2', 'op-3', 'op-4']);
      const propio = dsCon('organismo', 'org-1');
      expect((await firstValueFrom(propio.list())).map((a) => a.id)).toEqual(['op-2', 'op-3']);
      expect((await firstValueFrom(propio.getById('op-2'))).id).toBe('op-2');
      expect(codigo(await rechazo(firstValueFrom(propio.getById('op-1'))))).toEqual([404, 4073]);
    });

    it('con alcance de organismo editar y deshabilitar dan 403 4029 y no cambian nada, aun en lo propio', async () => {
      const propio = dsCon('organismo', 'org-2');
      expect(codigo(await rechazo(firstValueFrom(propio.update('op-1', form({ habilitada: false })))))).toEqual([403, 4029]);
      expect(codigo(await rechazo(firstValueFrom(propio.deshabilitar('op-1'))))).toEqual([403, 4029]);
      expect((await firstValueFrom(propio.getById('op-1'))).habilitada).toBeTrue();
    });
  });

  describe('deshabilitar y sus fichas', () => {
    it('con una ficha publicada pero inactiva → 409 con código 4077 y no cambia nada', async () => {
      registrarFichas([{ id: 'f', activa: false, adopcionId: 'op-3', publicada: true }]);

      expect(codigo(await rechazo(firstValueFrom(ds.deshabilitar('op-3'))))).toEqual([409, 4077]);
      expect((await firstValueFrom(ds.getById('op-3'))).habilitada).toBeTrue();
    });

    it('la baja avisa para que se despubliquen; el PUT que la apaga no', async () => {
      // Con `op-3`, que no tiene fichas publicadas en la semilla: el aviso se repite a los mocks que se creen después.
      const deOp3 = { asignacionId: 'asig-3', plantillaId: 'pt-2', organismoId: 'org-1' };
      const bajas: string[] = [];
      const suscripcion = adopcionesDeshabilitadas$.subscribe((x) => bajas.push(x));
      bajas.length = 0;

      await firstValueFrom(ds.update('op-3', form({ ...deOp3, habilitada: false })));
      expect(bajas).toEqual([]);
      await firstValueFrom(ds.deshabilitar('op-3'));
      expect(bajas).toEqual(['op-3']);
      suscripcion.unsubscribe();
    });
  });

  describe('lo que le pide el mock de asignaciones', () => {
    it('adoptar crea el trámite habilitado con las fechas de la asignación, y queda a la vista', async () => {
      const id = puertoDeAdopciones().adoptar({
        id: 'asig-9', plantillaId: 'pt-9', organismoId: 'org-1', activa: true, desde: enDias(-1), hasta: enDias(30),
      });
      const creada = await firstValueFrom(ds.getById(id));
      expect([creada.asignacionId, creada.plantillaId, creada.organismoId, creada.habilitada]).toEqual(['asig-9', 'pt-9', 'org-1', true]);
      expect([creada.vigenteDesde, creada.vigenteHasta]).toEqual([enDias(-1), enDias(30)]);
      expect(adopcionHabilitadaDe('asig-9')?.id).toBe(id);
    });

    it('deshabilitar las de una asignación avisa para despublicar; con una ficha publicada inactiva no cambia nada', async () => {
      const bajas: string[] = [];
      const suscripcion = adopcionesDeshabilitadas$.subscribe((x) => bajas.push(x));
      bajas.length = 0;
      registrarFichas([{ id: 'f', activa: false, adopcionId: 'op-3', publicada: true }]);
      expect(puertoDeAdopciones().deshabilitarDe('asig-3')).toBeFalse();
      expect(bajas).toEqual([]);

      registrarFichas([]);
      expect(puertoDeAdopciones().deshabilitarDe('asig-3')).toBeTrue();
      expect(bajas).toEqual(['op-3']);
      expect((await firstValueFrom(ds.getById('op-3'))).habilitada).toBeFalse();
      expect(adopcionHabilitadaDe('asig-3')).toBeNull();
      suscripcion.unsubscribe();
    });
  });

  it('publica la vigencia de sus adopciones para el mock de fichas, también tras un cambio', async () => {
    expect(['op-1', 'op-3', 'op-4', 'op-5', 'desconocida'].map(esAdopcionNoVigente)).toEqual([false, true, true, true, false]);
    await firstValueFrom(ds.update('op-1', form({ vigenteDesde: enDias(-5), vigenteHasta: enDias(-1) })));
    expect(esAdopcionNoVigente('op-1')).toBeTrue();
  });
});
