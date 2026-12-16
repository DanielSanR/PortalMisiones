import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { VigenciaInvertidaError } from '@core/utils/vigencia.utils';
import { AsignacionSolapadaError, AsignacionVM, AsignacionesFacade, SinPermisoDeOrganismosError } from '@features/asignaciones';
import { montarFormDialog } from '@shared/components/form-dialog/testing/form-dialog.testing';
import { dialogoDeAsignacion } from './asignacion-dialogo';

const ASIGNACION: AsignacionVM = {
  id: 'as-1', plantillaId: 'p-1', organismoId: 'o-1', activa: true, estadoDeAdopcion: 'PENDIENTE', estado: 'pendiente',
  vigenteDesde: new Date(2026, 0, 10, 8, 30), vigenteHasta: null, plantillaTitulo: 'Obtener el carnet', plantillaActiva: true, organismoNombre: 'IPS',
  esDelOrganismoPropio: false, tramiteId: null,
};

describe('diálogo de asignación', () => {
  let facade: jasmine.SpyObj<AsignacionesFacade>;

  beforeEach(() => {
    facade = jasmine.createSpyObj<AsignacionesFacade>('AsignacionesFacade', ['getOpciones', 'asignar', 'cambiarVigencia']);
    facade.getOpciones.and.returnValue(of({ plantillas: [{ id: 'p-1', nombre: 'Obtener el carnet' }], organismos: [{ id: 'o-1', nombre: 'IPS' }] }));
    facade.asignar.and.returnValue(of(ASIGNACION));
    facade.cambiarVigencia.and.returnValue(of(ASIGNACION));
  });

  describe('alta', () => {
    it('sin elegir plantilla ni organismo no asigna y marca los dos', async () => {
      const d = await montarFormDialog(dialogoDeAsignacion(facade, null));
      await d.enviar();
      expect(d.errores()).toEqual(['Elegí una plantilla', 'Elegí un organismo']);
      expect(facade.asignar).not.toHaveBeenCalled();
    });

    it('asigna desde el inicio del día hasta el fin del día elegidos', async () => {
      const d = await montarFormDialog(dialogoDeAsignacion(facade, null));
      d.elegir('plantillaId', 'p-1');
      d.elegir('organismoId', 'o-1');
      d.elegir('vigenteDesde', new Date(2030, 2, 1));
      d.elegir('vigenteHasta', new Date(2030, 11, 31));
      await d.enviar();
      const [valor] = facade.asignar.calls.mostRecent().args;
      expect([valor.plantillaId, valor.organismoId]).toEqual(['p-1', 'o-1']);
      expect(valor.vigenteDesde).toEqual(new Date(2030, 2, 1));
      expect(valor.vigenteHasta!.toString()).toBe(new Date(2030, 11, 31, 23, 59, 59).toString());
      expect(d.close).toHaveBeenCalledWith(ASIGNACION);
    });

    it('si se pisa con otra, dice con qué período y no cierra', async () => {
      const rechazo = new HttpErrorResponse({ status: 409, error: { code: 4080, message: 'crudo' } });
      facade.asignar.and.returnValue(throwError(() => new AsignacionSolapadaError(rechazo, {
        vigenteDesde: new Date(2030, 0, 1), vigenteHasta: new Date(2030, 5, 30),
      })));
      const d = await montarFormDialog(dialogoDeAsignacion(facade, null));
      d.elegir('plantillaId', 'p-1');
      d.elegir('organismoId', 'o-1');
      await d.enviar();
      expect(d.banner()).toContain('No se pudo asignar');
      expect(d.banner()).toContain('del 01/01/2030 al 30/06/2030');
      expect(d.banner()).not.toContain('crudo');
      expect(d.close).not.toHaveBeenCalled();
    });

    it('sin permiso para ver los organismos dice el motivo, sin "Reintentar"; otro fallo sí lo ofrece', async () => {
      facade.getOpciones.and.returnValue(throwError(() => new SinPermisoDeOrganismosError()));
      const sinPermiso = await montarFormDialog(dialogoDeAsignacion(facade, null));
      expect(sinPermiso.el.textContent).toContain('tu cuenta no tiene permiso para ver los organismos');
      expect(sinPermiso.el.textContent).not.toContain('Reintentar');
      TestBed.resetTestingModule();
      facade.getOpciones.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      expect((await montarFormDialog(dialogoDeAsignacion(facade, null))).el.textContent).toContain('Reintentar');
    });

    it('sin plantillas activas lo dice', async () => {
      facade.getOpciones.and.returnValue(of({ plantillas: [], organismos: [] }));
      const d = await montarFormDialog(dialogoDeAsignacion(facade, null));
      expect(d.el.textContent).toContain('No hay plantillas activas para asignar.');
    });
  });

  describe('cambiar la vigencia', () => {
    it('plantilla y organismo son de solo lectura; sin nombre legible dice "No disponible", nunca el id', async () => {
      const d = await montarFormDialog(dialogoDeAsignacion(facade, { ...ASIGNACION, organismoNombre: null }));
      const plantilla = d.el.querySelector<HTMLInputElement>('#plantilla')!;
      const organismo = d.el.querySelector<HTMLInputElement>('#organismo')!;
      expect([plantilla.readOnly, plantilla.disabled, plantilla.value]).toEqual([true, false, 'Obtener el carnet']);
      expect([organismo.readOnly, organismo.value]).toEqual([true, 'No disponible']);
    });

    it('manda solo la fecha que se tocó', async () => {
      const d = await montarFormDialog(dialogoDeAsignacion(facade, ASIGNACION));
      d.elegir('vigenteHasta', new Date(2030, 11, 31));
      await d.enviar();
      const [id, vigencia] = facade.cambiarVigencia.calls.mostRecent().args;
      expect(id).toBe('as-1');
      expect(Object.keys(vigencia)).toEqual(['vigenteHasta']);
      expect(vigencia.vigenteHasta!.toString()).toBe(new Date(2030, 11, 31, 23, 59, 59).toString());
    });

    it('si otra persona cambió la otra fecha y quedan invertidas, dice cuál rige ahora', async () => {
      facade.cambiarVigencia.and.returnValue(throwError(() => new VigenciaInvertidaError({
        vigenteDesde: new Date(2031, 0, 1), vigenteHasta: null,
      })));
      const d = await montarFormDialog(dialogoDeAsignacion(facade, ASIGNACION));
      d.elegir('vigenteHasta', new Date(2030, 11, 31));
      await d.enviar();
      expect(d.banner()).toContain('Otra persona cambió la vigencia mientras la editabas: ahora rige desde el 01/01/2031');
      expect(d.close).not.toHaveBeenCalled();
    });

    it('si ya la adoptaron (aunque haya vencido), avisa que las fechas del trámite no cambian', () => {
      const aviso = 'Las fechas del trámite que ya adoptó el organismo no cambian';
      expect(dialogoDeAsignacion(facade, { ...ASIGNACION, estado: 'adoptada' }).subtitulo).toContain(aviso);
      expect(dialogoDeAsignacion(facade, { ...ASIGNACION, estado: 'vencida', tramiteId: 'op-1' }).subtitulo).toContain(aviso);
      expect(dialogoDeAsignacion(facade, ASIGNACION).subtitulo).not.toContain(aviso);
    });
  });
});
