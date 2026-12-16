import { HttpErrorResponse } from '@angular/common/http';
import { Vigencia } from '@core/utils/vigencia.utils';
import { AsignacionSolapadaError, seSolapan } from './asignacion-solapada';
import { estadoDeAsignacion } from './estado-asignacion';

const vigencia = (desde: number, hasta: number | null): Vigencia => ({
  vigenteDesde: new Date(2026, 0, desde), vigenteHasta: hasta === null ? null : new Date(2026, 0, hasta),
});

describe('seSolapan', () => {
  it('se pisan si comparten un instante, con fin o sin fin; que una termine donde empieza la otra no es pisarse', () => {
    expect(seSolapan(vigencia(1, 10), vigencia(5, 20))).toBeTrue();
    expect(seSolapan(vigencia(5, 6), vigencia(1, null))).toBeTrue();
    expect(seSolapan(vigencia(1, null), vigencia(20, null))).toBeTrue();
    expect(seSolapan(vigencia(1, 10), vigencia(10, 20))).toBeFalse();
    expect(seSolapan(vigencia(10, null), vigencia(1, 10))).toBeFalse();
  });
});

describe('AsignacionSolapadaError', () => {
  it('conserva el status y el cuerpo del rechazo', () => {
    const error = new AsignacionSolapadaError(new HttpErrorResponse({ status: 409, error: { code: 4080 } }), vigencia(1, null));
    expect([error.status, error.error]).toEqual([409, { code: 4080 }]);
  });
});

describe('estadoDeAsignacion', () => {
  const ahora = new Date(2026, 5, 1);

  it('una pendiente que todavía no empezó es "programada"; desde que empieza, "pendiente"', () => {
    expect(estadoDeAsignacion('PENDIENTE', new Date(2026, 5, 2), ahora)).toBe('programada');
    expect(estadoDeAsignacion('PENDIENTE', ahora, ahora)).toBe('pendiente');
  });

  it('los demás estados no dependen del inicio', () => {
    const futura = new Date(2026, 5, 2);
    expect(estadoDeAsignacion('REVOCADA', futura, ahora)).toBe('revocada');
    expect(estadoDeAsignacion('VENCIDA', futura, ahora)).toBe('vencida');
    expect(estadoDeAsignacion('ADOPTADA', futura, ahora)).toBe('adoptada');
  });
});
