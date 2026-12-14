import { humanizarCodigo } from './humanizar-codigo.utils';

describe('humanizarCodigo', () => {
  it('deja legible un código en mayúsculas, en camelCase o con guiones', () => {
    expect(humanizarCodigo('SOME_NEW_TYPE')).toBe('Some new type');
    expect(humanizarCodigo('someNewField')).toBe('Some new field');
    expect(humanizarCodigo('some-new-type')).toBe('Some new type');
  });

  it('sin código muestra el respaldo, propio o el que le pidan', () => {
    expect(humanizarCodigo('')).toBe('Sin dato');
    expect(humanizarCodigo('_', 'Sin estado')).toBe('Sin estado');
  });
});
