import { HttpErrorResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { AsignacionSolapadaError, AsignacionVM } from '@features/asignaciones';
import { errorDeGuardarAsignacion } from './asignacion-save-error';
import { confirmAdoptar, confirmReactivar, confirmRevocar, motivoDeNoAdoptar, nombreDeAsignacion } from './asignacion-textos';

const ASIGNACION: AsignacionVM = {
  id: 'as-1', plantillaId: 'p-1', organismoId: 'o-1', activa: true, estadoDeAdopcion: 'PENDIENTE', estado: 'pendiente',
  vigenteDesde: new Date(2026, 0, 10), vigenteHasta: new Date(2026, 5, 30), plantillaTitulo: 'Obtener el carnet', plantillaActiva: true, organismoNombre: 'IPS',
  esDelOrganismoPropio: false, tramiteId: null,
};
const accion = () => of(undefined);
const rechazo = (status: number, code: number, message = 'crudo'): HttpErrorResponse =>
  new HttpErrorResponse({ status, error: { code, message } });
const noExiste = (entidad: string): HttpErrorResponse => rechazo(404, 4073, `El objeto ${entidad} con el identificador x no existe.`);

describe('textos de asignaciones', () => {
  it('adoptar dice la vigencia que hereda y para quién', () => {
    const ajena = confirmAdoptar(ASIGNACION, accion).message;
    expect(ajena).toContain('en nombre de IPS');
    expect(ajena).toContain('del 10/01/2026 al 30/06/2026');
    const propia = confirmAdoptar({ ...ASIGNACION, esDelOrganismoPropio: true, vigenteHasta: null }, accion).message;
    expect(propia).toContain('Tu organismo va a ofrecer');
    expect(propia).toContain('desde el 10/01/2026, sin fecha de fin');
    expect(propia).not.toContain('en nombre de');
  });

  it('revocar una adoptada cuenta la cascada entera; también si venció y sigue adoptada', () => {
    for (const adoptada of [{ ...ASIGNACION, estado: 'adoptada' as const }, { ...ASIGNACION, estado: 'vencida' as const, tramiteId: 'op-1' }]) {
      const { message } = confirmRevocar(adoptada, accion);
      expect(message).toContain('queda deshabilitado');
      expect(message).toContain('se despublican');
      expect(message).toContain('ni el trámite ni las fichas vuelven');
    }
    expect(confirmRevocar(ASIGNACION, accion).message).not.toContain('se despublican');
  });

  it('reactivar dice qué no vuelve, y si el período ya terminó avisa que falta cambiarlo', () => {
    const vigente = confirmReactivar(ASIGNACION, accion, new Date(2026, 2, 1)).message;
    expect(vigente).toContain('el trámite sigue deshabilitado');
    expect(vigente).not.toContain('ya terminó');
    expect(confirmReactivar(ASIGNACION, accion, new Date(2026, 6, 1)).message).toContain('Ese período ya terminó');
  });

  it('sin nombres legibles no muestra ids', () => {
    const anonima = { ...ASIGNACION, plantillaTitulo: null, organismoNombre: null };
    const textos = [
      nombreDeAsignacion(anonima), confirmAdoptar(anonima, accion).message, confirmRevocar(anonima, accion).message,
      confirmReactivar(anonima, accion).message,
    ];
    for (const texto of textos) expect(texto).not.toMatch(/p-1|o-1|null|undefined/);
  });

  it('por qué no se puede adoptar: todavía no empezó, o la plantilla está desactivada; si no se sabe, no se bloquea', () => {
    expect(motivoDeNoAdoptar({ ...ASIGNACION, estado: 'programada' })).toContain('del 10/01/2026 al 30/06/2026');
    expect(motivoDeNoAdoptar({ ...ASIGNACION, plantillaActiva: false })).toContain('La plantilla está desactivada');
    expect(motivoDeNoAdoptar(ASIGNACION)).toBeNull();
    expect(motivoDeNoAdoptar({ ...ASIGNACION, plantillaActiva: null })).toBeNull();
  });

  it('un solapamiento al reactivar dice qué hacer con la otra y no propone elegir fechas, que ahí no hay', () => {
    const { errorDeAccion } = confirmReactivar(ASIGNACION, accion);
    const solapada = new AsignacionSolapadaError(rechazo(409, 4080), { vigenteDesde: new Date(2026, 0, 1), vigenteHasta: null });
    for (const err of [rechazo(409, 4080), solapada]) {
      expect(errorDeAccion!(err)).toContain('Para reactivar esta, primero buscá la otra');
      expect(errorDeAccion!(err)).not.toContain('elegir otras fechas');
      expect(errorDeGuardarAsignacion(err)).toContain('elegir otras fechas acá');
    }
    expect(errorDeAccion!(solapada)).toContain('desde el 01/01/2026');
  });

  it('los rechazos de cada acción tienen texto propio', () => {
    const casos: [string | null, string][] = [
      [confirmAdoptar(ASIGNACION, accion).errorDeAccion!(rechazo(409, 4080)), 'No se creó otro trámite'],
      [confirmAdoptar(ASIGNACION, accion).errorDeAccion!(rechazo(404, 4073)), 'ya no se puede adoptar'],
      [confirmRevocar(ASIGNACION, accion).errorDeAccion!(rechazo(409, 4077)), '«Despublicar»'],
      [confirmReactivar(ASIGNACION, accion).errorDeAccion!(rechazo(409, 4080)), 'ya tiene otra asignación activa'],
    ];
    for (const [texto, esperado] of casos) {
      expect(texto).toContain(esperado);
      expect(texto).not.toContain('crudo');
    }
  });

  it('al guardar, el 4073 dice qué es lo que falta', () => {
    expect(errorDeGuardarAsignacion(noExiste('ProcedureTemplate'))).toContain('La plantilla está desactivada');
    expect(errorDeGuardarAsignacion(noExiste('Organism'))).toContain('El organismo está desactivado');
    expect(errorDeGuardarAsignacion(noExiste('ProcedureTemplateAssignment'))).toContain('Esta asignación ya no existe');
    expect(errorDeGuardarAsignacion(rechazo(404, 4073, ''))).toContain('no están activos');
    expect(errorDeGuardarAsignacion(rechazo(400, 4012))).toContain('posterior a la de inicio');
  });
});
