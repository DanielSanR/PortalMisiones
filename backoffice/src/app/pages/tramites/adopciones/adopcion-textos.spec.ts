import { HttpErrorResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { AdopcionVM } from '@features/adopciones';
import { confirmDeshabilitar } from './adopcion-textos';

const ADOPCION: AdopcionVM = {
  id: 'a-1', asignacionId: 'as-1', plantillaId: 'p-1', organismoId: 'o-1', organismoTitularId: null, habilitada: true,
  vigenteDesde: new Date(2026, 0, 10), vigenteHasta: null, plantillaTitulo: 'Obtener la licencia',
  organismoNombre: 'Posadas', vigente: true, estadoVigencia: 'vigente',
};
const confirmar = (publicadas?: number | null) => confirmDeshabilitar(ADOPCION, () => of(undefined), publicadas);

describe('confirmDeshabilitar', () => {
  it('dice cuántas fichas publicadas se despublican, en singular y plural', () => {
    expect(confirmar(1).message).toContain('Su ficha publicada queda despublicada, y eso no se puede deshacer');
    expect(confirmar(3).message).toContain('Sus 3 fichas publicadas quedan despublicadas, y eso no se puede deshacer');
  });

  it('sin el dato (o en cero) lo dice en general, sin afirmar que las haya', () => {
    for (const publicadas of [undefined, null, 0]) {
      expect(confirmar(publicadas).message).toContain('Las fichas que tenga publicadas quedan despublicadas');
    }
  });

  it('aclara que habilitarlo después no las devuelve al portal', () => {
    expect(confirmar().message).toContain('aunque después el trámite se habilite o se adopte de nuevo, no vuelven al portal');
  });

  it('409 4077: dice que no cambió nada y cómo destrabarlo, sin el texto del backend', () => {
    const texto = confirmar().errorDeAccion!(new HttpErrorResponse({ status: 409, error: { code: 4077, message: 'crudo' } }));
    expect(texto).toContain('No se deshabilitó ni se despublicó nada');
    expect(texto).toContain('«Despublicar»');
    expect(texto).not.toContain('crudo');
  });
});
