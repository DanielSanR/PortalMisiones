import { vigenciaEnPalabras } from './fecha.utils';

describe('vigenciaEnPalabras', () => {
  it('con fin dice los dos extremos; sin fin, lo dice', () => {
    expect(vigenciaEnPalabras(new Date(2026, 2, 1), new Date(2026, 11, 31, 23, 59, 59))).toBe('del 01/03/2026 al 31/12/2026');
    expect(vigenciaEnPalabras(new Date(2026, 2, 1), null)).toBe('desde el 01/03/2026, sin fecha de fin');
  });
});
