import { VigenciaInvertidaError, conCambiosDeVigencia, esVigenciaInvertida } from './vigencia.utils';

const GUARDADA = { vigenteDesde: new Date(2026, 0, 10, 8, 30), vigenteHasta: new Date(2026, 5, 30, 0, 0) };

describe('conCambiosDeVigencia', () => {
  it('lo que no se tocó queda como está guardado, con su hora; quitar el fin (null) es un cambio', () => {
    const hasta = new Date(2026, 11, 31, 23, 59, 59);
    expect(conCambiosDeVigencia(GUARDADA, {})).toEqual(GUARDADA);
    expect(conCambiosDeVigencia(GUARDADA, { vigenteHasta: hasta })).toEqual({ ...GUARDADA, vigenteHasta: hasta });
    expect(conCambiosDeVigencia(GUARDADA, { vigenteHasta: null }).vigenteHasta).toBeNull();
  });

  it('un fin a las 00:00 del mismo día que el inicio nuevo pasa al final de ese día', () => {
    const desde = new Date(2026, 5, 30);
    expect(conCambiosDeVigencia(GUARDADA, { vigenteDesde: desde })).toEqual({
      vigenteDesde: desde, vigenteHasta: new Date(2026, 5, 30, 23, 59, 59),
    });
  });

  it('si queda invertida no se manda: falla con la vigencia que hay ahora', () => {
    let error: unknown;
    try {
      conCambiosDeVigencia(GUARDADA, { vigenteDesde: new Date(2026, 6, 1) });
    } catch (e: unknown) {
      error = e;
    }
    expect(error).toBeInstanceOf(VigenciaInvertidaError);
    expect((error as VigenciaInvertidaError).guardada).toEqual(GUARDADA);
    expect(esVigenciaInvertida((error as VigenciaInvertidaError).error)).toBeTrue();
    expect(esVigenciaInvertida({ code: 4012 })).toBeFalse();
  });
});
