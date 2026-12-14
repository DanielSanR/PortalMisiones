import { firstValueFrom } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { FiltrosDeAuditoria, PaginaDeAuditoriaVM } from '../models/auditoria.vm';
import { AuditoriaMockDataSource } from './auditoria.mock.datasource';

describe('AuditoriaMockDataSource (reglas de AuditService.search)', () => {
  const ds = new AuditoriaMockDataSource();
  const buscar = (filtros: FiltrosDeAuditoria = {}, pagina = 0, tamano = 50): Promise<PaginaDeAuditoriaVM> =>
    firstValueFrom(ds.buscar({ filtros, pagina, tamano }));

  it('se declara simulada', () => expect(ds.fuenteSimulada).toBeTrue());

  it('del más nuevo al más viejo, en páginas desde 0 que no se pisan', async () => {
    const { eventos, total } = await buscar();
    expect(eventos.length).toBe(total);
    const fechas = eventos.map((e) => e.fecha!.getTime());
    expect(fechas).toEqual([...fechas].sort((a, b) => b - a));
    const paginas = [await buscar({}, 0, 5), await buscar({}, 1, 5)];
    expect(paginas.flatMap((p) => p.eventos.map((e) => e.id))).toEqual(eventos.slice(0, 10).map((e) => e.id));
    expect(paginas[1].total).toBe(total);
  });

  it('combina los filtros, sin distinguir mayúsculas, y el total es el de lo filtrado', async () => {
    const { eventos, total } = await buscar({ tipo: 'user', accion: 'CREATE', actorId: 'usr-1' });
    expect(total).toBe(1);
    expect([eventos[0].tipo, eventos[0].accion, eventos[0].actorId]).toEqual(['USER', 'CREATE', 'usr-1']);
    expect((await buscar({ tipo: 'PERMISSION', accion: 'PUBLISH' })).total).toBe(0);
  });

  it('las fechas son días completos de quien mira, con los dos extremos incluidos', async () => {
    const dia = new Date(2026, 2, 13);
    const { eventos } = await buscar({ desde: dia, hasta: dia });
    expect(eventos.length).toBeGreaterThan(0);
    for (const { fecha } of eventos) expect(fecha!.toDateString()).toBe(dia.toDateString());
  });

  it('un rango invertido se rechaza como en el backend: 400 4012', async () => {
    await expectAsync(buscar({ desde: new Date(2026, 2, 14), hasta: new Date(2026, 2, 13) }))
      .toBeRejectedWith(jasmine.objectContaining({ status: 400, error: jasmine.objectContaining({ code: API_CODES.VALIDATION }) }));
  });
});
