import { firstValueFrom } from 'rxjs';
import { ConsultaDeAnalitica } from '../models/analitica.vm';
import { AnaliticaMockDataSource } from './analitica.mock.datasource';

const TODOS: ConsultaDeAnalitica = { desde: new Date('2026-11-15T00:00:00Z'), organismoId: null, limite: 2 };

describe('AnaliticaMockDataSource', () => {
  const ds = new AnaliticaMockDataSource();

  it('avisa que sus números son de ejemplo', () => expect(ds.fuenteSimulada).toBeTrue());

  it('respeta el límite y ordena de mayor a menor, como el backend', async () => {
    const tramites = await firstValueFrom(ds.tramitesMasConsultados(TODOS));
    const busquedas = await firstValueFrom(ds.busquedasFrecuentes(TODOS));
    const opiniones = await firstValueFrom(ds.satisfaccion(TODOS));
    for (const [a, b, ...resto] of [tramites.map((t) => t.consultas), busquedas.map((x) => x.busquedas), opiniones.map((o) => o.opiniones)]) {
      expect(a).toBeGreaterThan(b);
      expect(resto).toEqual([]);
    }
  });

  it('sus organismos son claramente ficticios, aunque se pida uno real', async () => {
    const consulta = { ...TODOS, organismoId: 'o-real', limite: 5 };
    const filas = [...await firstValueFrom(ds.tramitesMasConsultados(consulta)), ...await firstValueFrom(ds.satisfaccion(consulta))];
    expect(filas.length).toBe(8);
    for (const fila of filas) {
      expect(fila.organismoNombre).toMatch(/^Organismo de ejemplo [A-D]$/);
      expect(fila.organismoId).not.toBe('o-real');
    }
  });
});
