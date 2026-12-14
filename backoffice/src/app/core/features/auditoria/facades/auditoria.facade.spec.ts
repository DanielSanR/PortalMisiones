import { firstValueFrom, of } from 'rxjs';
import { AuditoriaRepository } from '../repositories/auditoria.repository';
import { AuditoriaFacade } from './auditoria.facade';

describe('AuditoriaFacade', () => {
  it('entrega los actores ordenados por email', async () => {
    const actores = [{ id: '2', email: 'zoe@x.ar' }, { id: '1', email: 'ana@x.ar' }];
    const repo = jasmine.createSpyObj<AuditoriaRepository>('AuditoriaRepository', { listarActores: of(actores) });
    expect((await firstValueFrom(new AuditoriaFacade(repo).getActores())).map((a) => a.email)).toEqual(['ana@x.ar', 'zoe@x.ar']);
    expect(actores[0].id).withContext('no reordena la lista de la fuente').toBe('2');
  });
});
