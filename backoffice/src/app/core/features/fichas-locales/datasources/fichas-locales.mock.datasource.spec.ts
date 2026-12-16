import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { avisarAdopcionDeshabilitada } from '@core/mocks/fichas-activas.mock';
import { registrarAdopciones } from '@core/mocks/vigencias.mock';
import { FichasLocalesMockDataSource } from './fichas-locales.mock.datasource';
import { FichaLocalFormValue } from '../models/ficha-local.vm';

const FORM: FichaLocalFormValue = {
  adopcionId: 'op-1',
  localidadId: 'loc-garupa',
  slug: 'obtener-licencia-de-conducir-garupa',
  url: '',
  requisitos: 'DNI',
  costos: '',
  activa: true,
};

/** Código de negocio de un error del mock (`{ error: { code } }`). */
async function codigoDeError(promesa: Promise<unknown>): Promise<number | null> {
  try {
    await promesa;
    return null;
  } catch (err) {
    return (err as { error?: { code?: number } }).error?.code ?? null;
  }
}

describe('FichasLocalesMockDataSource', () => {
  let ds: FichasLocalesMockDataSource;

  beforeEach(() => {
    registrarAdopciones([]);
    ds = new FichasLocalesMockDataSource();
  });
  afterEach(() => registrarAdopciones([]));

  it('con la adopción vencida no se crea ni se edita (4073) ni se publica (4077); rechazar sí se puede', async () => {
    const ayer = new Date(Date.now() - 86_400_000);
    registrarAdopciones([{ id: 'op-1', asignacionId: 'asig-1', habilitada: true, desde: new Date(2020, 0, 1), hasta: ayer }]);

    expect(await codigoDeError(firstValueFrom(ds.create(FORM)))).toBe(4073);
    expect(await codigoDeError(firstValueFrom(ds.update('fl-3', FORM)))).toBe(4073);
    expect(await codigoDeError(firstValueFrom(ds.transicion('fl-2', 'publish')))).toBe(4077);
    expect((await firstValueFrom(ds.getById('fl-2'))).estado).toBe('EN_REVISION');
    expect((await firstValueFrom(ds.rechazar('fl-2', 'Faltan datos'))).estado).toBe('RECHAZADO');
  });

  it('el alta queda en BORRADOR, versión 1, con el contenido completo', async () => {
    const creada = await firstValueFrom(ds.create(FORM));
    expect(creada.estado).toBe('BORRADOR');
    expect(creada.version).toBe(1);
    expect(creada.adopcionId).toBe('op-1');
    expect(creada.localidadId).toBe('loc-garupa');
    expect(creada.requisitos).toBe('DNI');
  });

  it('deshabilitar la adopción despublica sus fichas publicadas y deja intactas las demás', async () => {
    const adopcionId = 'op-cascada'; // propia: el aviso se repite a los mocks que se creen después
    const borrador = await firstValueFrom(ds.create({ ...FORM, adopcionId }));
    const publicada = await firstValueFrom(ds.create({ ...FORM, adopcionId, localidadId: 'loc-obera', slug: 'cascada-obera' }));
    await firstValueFrom(ds.transicion(publicada.id, 'submit-review'));
    await firstValueFrom(ds.transicion(publicada.id, 'publish'));

    avisarAdopcionDeshabilitada(adopcionId);

    const despues = await firstValueFrom(ds.getById(publicada.id));
    expect([despues.estado, despues.version]).toEqual(['DESPUBLICADO', 4]);
    expect(await firstValueFrom(ds.getById(borrador.id))).toEqual(borrador);
    expect((await firstValueFrom(ds.getById('fl-1'))).estado).toBe('PUBLICADO');
  });

  it('cada edición y cada transición suma una versión', async () => {
    const creada = await firstValueFrom(ds.create(FORM));
    const editada = await firstValueFrom(ds.update(creada.id, { ...FORM, costos: '$5' }));
    expect(editada.version).toBe(2);
    expect(editada.costos).toBe('$5');
    const enRevision = await firstValueFrom(ds.transicion(creada.id, 'submit-review'));
    expect(enRevision.estado).toBe('EN_REVISION');
    expect(enRevision.version).toBe(3);
    const publicada = await firstValueFrom(ds.transicion(creada.id, 'publish'));
    expect(publicada.estado).toBe('PUBLICADO');
    expect(publicada.version).toBe(4);
  });

  it('una transición inválida responde 4077 y no cambia nada', async () => {
    const creada = await firstValueFrom(ds.create(FORM));
    expect(await codigoDeError(firstValueFrom(ds.transicion(creada.id, 'publish')))).toBe(4077);
    const releida = await firstValueFrom(ds.getById(creada.id));
    expect(releida.estado).toBe('BORRADOR');
    expect(releida.version).toBe(1);
  });

  it('DESPUBLICADO es final: ni publicar ni reenviar', async () => {
    expect(await codigoDeError(firstValueFrom(ds.transicion('fl-4', 'publish')))).toBe(4077);
    expect(await codigoDeError(firstValueFrom(ds.transicion('fl-4', 'submit-review')))).toBe(4077);
  });

  it('una ficha inactiva no se publica (4077), aunque el estado lo permita', async () => {
    // fl-2: EN_REVISION.
    await firstValueFrom(ds.desactivar('fl-2'));
    expect(await codigoDeError(firstValueFrom(ds.transicion('fl-2', 'publish')))).toBe(4077);
  });

  it('desactivar una publicada la despublica y suma una versión', async () => {
    await firstValueFrom(ds.desactivar('fl-1'));
    const f = await firstValueFrom(ds.getById('fl-1'));
    expect(f.activa).toBeFalse();
    expect(f.estado).toBe('DESPUBLICADO');
    expect(f.version).toBe(4);
    const ultima = (await firstValueFrom(ds.getVersiones('fl-1'))).pop()!;
    expect([ultima.numero, ultima.estado, ultima.activa]).toEqual([4, 'DESPUBLICADO', false]);
  });

  describe('rechazo', () => {
    it('EN_REVISION → RECHAZADO con el motivo; editarla no cambia el estado y se reenvía', async () => {
      const rechazada = await firstValueFrom(ds.rechazar('fl-8', 'Faltan los costos.'));
      expect([rechazada.estado, rechazada.motivoRechazo, rechazada.version]).toEqual(['RECHAZADO', 'Faltan los costos.', 3]);
      const editada = await firstValueFrom(ds.update('fl-8', {
        ...FORM, adopcionId: 'op-3', localidadId: 'loc-lnalem', slug: 'obtener-carnet-sanitario-leandro-n-alem', costos: '$1',
      }));
      expect([editada.estado, editada.motivoRechazo]).toEqual(['RECHAZADO', 'Faltan los costos.']);
      const reenviada = await firstValueFrom(ds.transicion('fl-8', 'submit-review'));
      expect([reenviada.estado, reenviada.motivoRechazo]).toEqual(['EN_REVISION', null]);
    });

    it('sin motivo → 4012; desde otro estado → 4077; inexistente → 4073', async () => {
      expect(await codigoDeError(firstValueFrom(ds.rechazar('fl-8', '  ')))).toBe(4012);
      expect(await codigoDeError(firstValueFrom(ds.rechazar('fl-1', 'x')))).toBe(4077);
      expect(await codigoDeError(firstValueFrom(ds.rechazar('no-existe', 'x')))).toBe(4073);
    });
  });

  describe('historial', () => {
    it('cada semilla trae tantas versiones como dice, en orden, y la última es su estado actual', async () => {
      for (const f of await firstValueFrom(ds.list())) {
        const versiones = await firstValueFrom(ds.getVersiones(f.id));
        expect(versiones.map((v) => v.numero)).toEqual(Array.from({ length: f.version }, (_, i) => i + 1));
        const ultima = versiones[versiones.length - 1];
        expect([ultima.estado, ultima.activa]).toEqual([f.estado, f.activa]);
      }
    }, 10_000);

    it('crear, editar y cada transición suman una versión; una ficha inexistente da 4073', async () => {
      const { id } = await firstValueFrom(ds.create(FORM));
      await firstValueFrom(ds.update(id, { ...FORM, costos: '$5' }));
      await firstValueFrom(ds.transicion(id, 'submit-review'));
      await firstValueFrom(ds.rechazar(id, 'No'));
      const { fecha } = (await firstValueFrom(ds.getVersiones(id)))[3];
      expect(Math.abs(Date.now() - fecha!.getTime())).withContext('la versión se fecha ahora').toBeLessThan(60_000);
      expect((await firstValueFrom(ds.getVersiones(id))).map((v) => [v.numero, v.estado, v.motivoRechazo]))
        .toEqual([[1, 'BORRADOR', null], [2, 'BORRADOR', null], [3, 'EN_REVISION', null], [4, 'RECHAZADO', 'No']]);
      expect(await codigoDeError(firstValueFrom(ds.getVersiones('no-existe')))).toBe(4073);
    });
  });

  it('el PUT conserva el estado de publicación', async () => {
    // fl-8: op-3 + Leandro N. Alem, EN_REVISION.
    const editada = await firstValueFrom(ds.update('fl-8', {
      ...FORM, adopcionId: 'op-3', localidadId: 'loc-lnalem', slug: 'obtener-carnet-sanitario-leandro-n-alem', costos: '$1',
    }));
    expect(editada.estado).toBe('EN_REVISION');
    expect(editada.costos).toBe('$1');
  });

  it('ficha inexistente → 4073; obligatorios faltantes (adopción, localidad, slug) → 4012', async () => {
    expect(await codigoDeError(firstValueFrom(ds.getById('no-existe')))).toBe(4073);
    expect(await codigoDeError(firstValueFrom(ds.transicion('no-existe', 'publish')))).toBe(4073);
    expect(await codigoDeError(firstValueFrom(ds.create({ ...FORM, localidadId: '' })))).toBe(4012);
    expect(await codigoDeError(firstValueFrom(ds.create({ ...FORM, adopcionId: '' })))).toBe(4012);
    expect(await codigoDeError(firstValueFrom(ds.create({ ...FORM, slug: '¡¡¡' })))).toBe(4012);
    expect(await codigoDeError(firstValueFrom(ds.update('fl-3', { ...FORM, localidadId: '' })))).toBe(4012);
  });

  describe('filtro por adopción (?organismProcedureId=)', () => {
    it('devuelve solo las fichas de esa adopción, activas e inactivas', async () => {
      const deOp2 = await firstValueFrom(ds.list({ adopcionId: 'op-2' }));
      expect(deOp2.map((f) => f.id)).toEqual(['fl-4', 'fl-5', 'fl-6']);
      expect(deOp2.find((f) => f.id === 'fl-6')?.activa).toBeFalse();
    });

    it('una adopción sin fichas da lista vacía; sin filtro (o vacío) vienen todas', async () => {
      expect(await firstValueFrom(ds.list({ adopcionId: 'op-99' }))).toEqual([]);
      expect((await firstValueFrom(ds.list())).length).toBe(9);
      expect((await firstValueFrom(ds.list({}))).length).toBe(9);
    });

    it('lo recién creado aparece en el filtro de su adopción', async () => {
      const creada = await firstValueFrom(ds.create(FORM));
      const deOp1 = await firstValueFrom(ds.list({ adopcionId: 'op-1' }));
      expect(deOp1.map((f) => f.id)).toContain(creada.id);
    });
  });

  describe('unicidad: 409 4072, solo entre fichas activas', () => {
    it('otra ficha activa de la misma adopción y localidad; una desactivada libera el lugar', async () => {
      // fl-1: op-1 + Posadas, activa. fl-6: op-2 + Garupá, desactivada.
      expect(await codigoDeError(firstValueFrom(ds.create({ ...FORM, localidadId: 'loc-posadas' })))).toBe(4072);
      const enGarupa = await firstValueFrom(ds.create({ ...FORM, adopcionId: 'op-2' }));
      expect(enGarupa.localidadId).toBe('loc-garupa');
    });

    it('el slug es único en toda la provincia, también entre adopciones distintas', async () => {
      const slug = 'obtener-licencia-de-conducir-posadas'; // el de fl-1 (op-1)
      expect(await codigoDeError(firstValueFrom(ds.create({ ...FORM, adopcionId: 'op-3', slug })))).toBe(4072);
    });

    it('guardar como inactiva no choca; reactivarla después, sí', async () => {
      const repetida = { ...FORM, localidadId: 'loc-posadas', activa: false };
      const creada = await firstValueFrom(ds.create(repetida));
      expect(creada.activa).toBeFalse();
      expect(await codigoDeError(firstValueFrom(ds.update(creada.id, { ...repetida, activa: true })))).toBe(4072);
    });

    it('editar una ficha no choca consigo misma, pero sí con las demás', async () => {
      const fl3: FichaLocalFormValue = {
        ...FORM, localidadId: 'loc-eldorado', slug: 'obtener-licencia-de-conducir-eldorado',
      };
      const editada = await firstValueFrom(ds.update('fl-3', { ...fl3, costos: '$1' }));
      expect(editada.costos).toBe('$1');
      expect(await codigoDeError(firstValueFrom(ds.update('fl-3', { ...fl3, localidadId: 'loc-obera' })))).toBe(4072);
    });
  });
});

describe('FichasLocalesMockDataSource · semillas según la fuente de adopciones', () => {
  const overrides = environment.featureOverrides as Record<string, 'mock' | 'local' | 'prod' | undefined>;
  let original: 'mock' | 'local' | 'prod' | undefined;

  beforeEach(() => { original = overrides['adopciones']; });
  afterEach(() => { overrides['adopciones'] = original; });

  it('es una fuente simulada', () => {
    expect(new FichasLocalesMockDataSource().fuenteSimulada).toBeTrue();
  });

  it('con adopciones en mock (todo-mock) conserva las 9 semillas', async () => {
    overrides['adopciones'] = 'mock';
    const lista = await firstValueFrom(new FichasLocalesMockDataSource().list());
    expect(lista.map((f) => f.id)).toEqual(['fl-1', 'fl-2', 'fl-3', 'fl-4', 'fl-5', 'fl-6', 'fl-7', 'fl-8', 'fl-9']);
  });

  it('forzado con adopciones reales arranca vacío, y sigue permitiendo crear y leer lo creado', async () => {
    overrides['adopciones'] = 'prod';
    const ds = new FichasLocalesMockDataSource();
    expect(await firstValueFrom(ds.list())).toEqual([]);
    expect(await codigoDeError(firstValueFrom(ds.getById('fl-1')))).toBe(4073);

    const creada = await firstValueFrom(ds.create(FORM));
    expect((await firstValueFrom(ds.list())).map((f) => f.id)).toEqual([creada.id]);
  });
});
