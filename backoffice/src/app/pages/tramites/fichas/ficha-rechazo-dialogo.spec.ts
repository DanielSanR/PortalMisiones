import { Observable, of, throwError } from 'rxjs';
import { FichaLocalVM } from '@features/fichas-locales';
import { FormDialogDePrueba, montarFormDialog } from '@shared/components/form-dialog/testing/form-dialog.testing';
import { dialogoDeRechazo } from './ficha-rechazo-dialogo';

const FICHA: FichaLocalVM = {
  id: 'f-1', slug: 'obtener-licencia-posadas', estado: 'EN_REVISION', activa: true, version: 2,
  adopcionId: 'a-1', localidadId: 'l-1', url: null, requisitos: null, costos: null,
  plantillaId: 'p-1', plantillaTitulo: 'Obtener la licencia de conducir',
  organismoId: 'o-1', organismoNombre: 'Municipalidad de Posadas', localidadNombre: 'Posadas',
};
const RECHAZADA: FichaLocalVM = { ...FICHA, estado: 'RECHAZADO', motivoRechazo: 'Faltan los costos.', version: 3 };

describe('diálogo de rechazo de una ficha', () => {
  let rechazar: jasmine.Spy<(motivo: string) => Observable<FichaLocalVM>>;
  let d: FormDialogDePrueba;

  beforeEach(async () => {
    rechazar = jasmine.createSpy('rechazar').and.returnValue(of(RECHAZADA));
    d = await montarFormDialog(dialogoDeRechazo(FICHA, rechazar));
  });

  it('nombra la ficha y pide un motivo obligatorio', () => {
    expect(d.el.textContent).toContain('Rechazar la ficha');
    expect(d.el.textContent).toContain('Obtener la licencia de conducir');
    expect(d.etiquetas()).toEqual(['Motivo *']);
    expect(d.guardar().textContent).toContain('Rechazar ficha');
  });

  for (const [caso, valor] of [['vacío', ''], ['solo espacios', '   \n ']] as const) {
    it(`con el motivo ${caso} no rechaza y lo dice en el campo`, async () => {
      d.tipear('motivo', valor);
      await d.enviar();
      expect(rechazar).not.toHaveBeenCalled();
      expect(d.errores()).toEqual(['Escribí el motivo del rechazo']);
    });
  }

  it('con motivo rechaza y se cierra con la ficha rechazada', async () => {
    d.tipear('motivo', '  Faltan los costos. ');
    await d.enviar();
    expect(rechazar).toHaveBeenCalledOnceWith('Faltan los costos.');
    expect(d.close).toHaveBeenCalledOnceWith(RECHAZADA);
  });

  it('si ya no está en revisión (4077) queda abierto, con un texto propio', async () => {
    rechazar.and.returnValue(throwError(() => ({ status: 409, error: { code: 4077, message: 'CRUDO' } })));
    d.tipear('motivo', 'x');
    await d.enviar();
    expect(d.close).not.toHaveBeenCalled();
    expect(d.banner()).toContain('No se pudo rechazar');
    expect(d.banner()).toContain('cambió de estado');
    expect(d.banner()).not.toContain('CRUDO');
  });

  it('un 4012 del backend se muestra en el motivo', async () => {
    rechazar.and.returnValue(throwError(() => ({ status: 400, error: { code: 4012, message: 'CRUDO' } })));
    d.tipear('motivo', 'x');
    await d.enviar();
    expect(d.errores()).toEqual(['Escribí el motivo del rechazo']);
  });
});
