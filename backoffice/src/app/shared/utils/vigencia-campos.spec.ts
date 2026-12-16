import { FormControl, FormGroup } from '@angular/forms';
import { cambiosDeVigencia, camposDeVigencia, motivoDeHasta, rangoDeVigencia, vigenciaInicial } from './vigencia-campos';

const ORIGINAL = { vigenteDesde: new Date(2026, 0, 1, 10, 30), vigenteHasta: new Date(2027, 0, 1, 0, 0) };

describe('vigencia de una adopción (funciones puras)', () => {
  it('"hasta" el mismo día que "desde" es válido; un día antes, no', () => {
    expect(motivoDeHasta(new Date(2026, 9, 13), new Date(2026, 9, 13))).toBeNull();
    expect(motivoDeHasta(new Date(2026, 9, 12), new Date(2026, 9, 13))).toBe('No puede ser anterior a la fecha de inicio');
  });

  it('"desde" es obligatoria; "hasta", no (y sin alguna de las dos no hay nada que comparar)', () => {
    const [desde, hasta] = camposDeVigencia();
    expect(desde.validations?.required).toBeTrue();
    expect(hasta.validations?.required).toBeUndefined();
    expect(hasta.opcional).toBeTrue();
    expect(motivoDeHasta(null, new Date(2026, 9, 13))).toBeNull();
    expect(motivoDeHasta('', new Date(2026, 9, 13))).toBeNull();
    expect(motivoDeHasta(new Date(2026, 9, 13), null)).toBeNull();
  });

  it('la vigencia elegida va a los bordes del día', () => {
    expect(rangoDeVigencia({ vigenteDesde: new Date(2026, 9, 13, 15), vigenteHasta: new Date(2026, 11, 31) })).toEqual({
      vigenteDesde: new Date(2026, 9, 13, 0, 0, 0), vigenteHasta: new Date(2026, 11, 31, 23, 59, 59),
    });
    expect(rangoDeVigencia({ vigenteDesde: new Date(2026, 9, 13), vigenteHasta: '' }).vigenteHasta).toBeNull();
  });

  describe('en una edición', () => {
    const editar = (tocado: Record<string, Date | null>): object => {
      const inicial = vigenciaInicial(ORIGINAL);
      const form = new FormGroup({ vigenteDesde: new FormControl<Date | null>(inicial.vigenteDesde), vigenteHasta: new FormControl(inicial.vigenteHasta) });
      for (const [campo, valor] of Object.entries(tocado)) {
        form.get(campo)!.setValue(valor);
        form.get(campo)!.markAsDirty();
      }
      return cambiosDeVigencia(form.getRawValue(), form);
    };

    it('abre con los días guardados', () => {
      expect(vigenciaInicial(ORIGINAL)).toEqual({ vigenteDesde: new Date(2026, 0, 1), vigenteHasta: new Date(2027, 0, 1) });
    });

    it('manda solo lo que se tocó; quitar el fin también es un cambio', () => {
      expect(editar({})).toEqual({});
      expect(editar({ vigenteDesde: new Date(2026, 1, 1) })).toEqual({ vigenteDesde: new Date(2026, 1, 1) });
      expect(editar({ vigenteHasta: null })).toEqual({ vigenteHasta: null });
    });

    it('elegir el mismo día que tenía un fin a las 00:00 lo lleva al final de ese día', () => {
      expect(editar({ vigenteHasta: new Date(2027, 0, 1) })).toEqual({ vigenteHasta: new Date(2027, 0, 1, 23, 59, 59) });
    });
  });
});
