import { ProcedureTemplateAssignmentResponseDTO } from '../models/asignacion.dto';
import { toAsignacion, toAsignacionRequest } from './asignaciones.mapper';

const DTO: ProcedureTemplateAssignmentResponseDTO = {
  id: 'as-1', procedureTemplateId: 'p-1', organismId: 'o-1', active: true,
  effectiveFrom: '2026-03-01T00:00:00', effectiveTo: '2026-12-31T23:59:59', adoptionStatus: 'PENDIENTE',
};

describe('mapper de asignaciones', () => {
  it('lee las fechas sin zona como hora local y conserva el estado del backend', () => {
    expect(toAsignacion(DTO)).toEqual({
      id: 'as-1', plantillaId: 'p-1', organismoId: 'o-1', activa: true,
      vigenteDesde: new Date(2026, 2, 1), vigenteHasta: new Date(2026, 11, 31, 23, 59, 59), estadoDeAdopcion: 'PENDIENTE',
    });
    expect(toAsignacion({ ...DTO, effectiveTo: null }).vigenteHasta).toBeNull();
  });

  it('manda el request completo, sin correr las fechas por la zona', () => {
    const { plantillaId, organismoId, activa, vigenteDesde, vigenteHasta } = toAsignacion(DTO);
    const request = toAsignacionRequest({ plantillaId, organismoId, activa, vigenteDesde, vigenteHasta });
    expect(request).toEqual({
      procedureTemplateId: 'p-1', organismId: 'o-1', active: true,
      effectiveFrom: '2026-03-01T00:00:00', effectiveTo: '2026-12-31T23:59:59',
    });
    expect(toAsignacionRequest({ plantillaId, organismoId, activa, vigenteDesde, vigenteHasta: null }).effectiveTo).toBeNull();
  });
});
