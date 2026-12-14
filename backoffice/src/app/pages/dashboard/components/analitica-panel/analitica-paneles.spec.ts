import { PANELES_DE_ANALITICA, filasDeBusquedas, filasDeSatisfaccion, filasDeTramites } from './analitica-paneles';

const TRAMITE = { tramiteId: 't-1', titulo: 'Obtener el carnet', organismoId: 'o-1', organismoNombre: 'IPS' };

describe('paneles de analítica', () => {
  it('trámites: valor con su unidad y barra relativa al más consultado', () => {
    const filas = filasDeTramites([{ ...TRAMITE, consultas: 8420 }, { ...TRAMITE, organismoId: 'o-2', organismoNombre: 'Salud', consultas: 1 }]);
    expect(filas[0]).toEqual({ id: 't-1-o-1', titulo: 'Obtener el carnet', detalle: 'IPS', valor: '8.420 consultas', barra: 100 });
    expect(filas[1].id).withContext('el mismo trámite en otro organismo es otra fila').toBe('t-1-o-2');
    expect(filas[1].valor).toBe('1 consulta');
    expect(filas[1].barra).toBeCloseTo(0.012, 3);
  });

  it('búsquedas: entre comillas y tal como se escribieron; los espacios solos se nombran', () => {
    const filas = filasDeBusquedas([{ termino: ' DNI', busquedas: 4 }, { termino: '  ', busquedas: 1 }]);
    expect(filas.map((f) => [f.titulo, f.valor, f.barra])).toEqual([
      ['« DNI»', '4 búsquedas', 100],
      ['Solo espacios en blanco', '1 búsqueda', 25],
    ]);
  });

  it('satisfacción: el porcentaje siempre va con la cantidad de opiniones, y la barra es sobre 100', () => {
    const [fila] = filasDeSatisfaccion([{ ...TRAMITE, opiniones: 3, utiles: 2, porcentajeUtil: 200 / 3 }]);
    expect(fila.valor).toBe('66,7 % útil');
    expect(fila.detalle).toBe('IPS · 2 útiles de 3 opiniones');
    expect(fila.barra).toBeCloseTo(66.67, 2);
  });

  it('las búsquedas de un organismo no se explican como las de todo el portal', () => {
    const busquedas = PANELES_DE_ANALITICA.find((p) => p.titulo === 'Búsquedas frecuentes')!;
    expect(busquedas.explicacion('IPS')).toContain('tu organismo');
    expect(busquedas.explicacion(null)).not.toContain('tu organismo');
    expect(busquedas.vacio('IPS')).not.toEqual(busquedas.vacio(null));
  });
});
