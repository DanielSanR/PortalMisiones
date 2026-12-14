import { firstValueFrom } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { FeedbackMockDataSource } from './feedback.mock.datasource';

describe('FeedbackMockDataSource', () => {
  let ds: FeedbackMockDataSource;
  const ids = async (filtros: Parameters<FeedbackMockDataSource['list']>[0]): Promise<string[]> =>
    (await firstValueFrom(ds.list(filtros))).map((o) => o.id);

  beforeEach(() => { ds = new FeedbackMockDataSource(); });

  it('lista un estado por vez, de la más vieja a la más nueva, y filtra por organismo y por ficha', async () => {
    expect(await ids({ estado: 'PENDING' })).toEqual(['fb-1', 'fb-2', 'fb-3', 'fb-4', 'fb-5', 'fb-6', 'fb-7']);
    expect(await ids({ estado: 'PENDING', organismoId: 'org-1' })).toEqual(['fb-3', 'fb-4']);
    expect(await ids({ estado: 'APPROVED', fichaId: 'fl-1' })).toEqual(['fb-8']);
    expect(await ids({ estado: 'REJECTED', fichaId: 'fl-1' })).toEqual([]);
  });

  it('moderar la pasa al otro estado, y se puede cambiar la decisión', async () => {
    const aprobada = await firstValueFrom(ds.moderar('fb-1', 'aprobar'));
    expect(aprobada.estado).toBe('APPROVED');
    expect(Math.abs(Date.now() - aprobada.revisada!.getTime())).toBeLessThan(5_000);
    expect(await ids({ estado: 'PENDING' })).not.toContain('fb-1');

    await firstValueFrom(ds.moderar('fb-1', 'rechazar'));
    expect(await ids({ estado: 'APPROVED' })).not.toContain('fb-1');
    expect(await ids({ estado: 'REJECTED' })).toContain('fb-1');
  });

  it('un id que no existe falla con 4073, como el backend', async () => {
    const err = await firstValueFrom(ds.moderar('fb-99', 'aprobar')).then(() => null, (e: unknown) => e);
    expect((err as { error: { code: number } }).error.code).toBe(API_CODES.ENTITY_NOT_FOUND);
  });
});
