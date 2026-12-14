import { ProcedureFeedbackResponseDTO } from '../models/feedback.dto';
import { toOpinion } from './feedback.mapper';

const DTO: ProcedureFeedbackResponseDTO = {
  id: 'fb-1', otlId: 'fl-1', organismId: 'org-1', useful: false, comment: ' Falta el horario.\nFui dos veces. ',
  moderationStatus: 'REJECTED', submittedAt: '2026-12-14T21:34:04.614362', reviewedById: 'u-1', reviewedAt: '2026-12-15T01:00:00',
};

describe('toOpinion', () => {
  it('traduce el contrato: las fechas son UTC sin zona y el comentario conserva sus renglones', () => {
    expect(toOpinion(DTO)).toEqual({
      id: 'fb-1', fichaId: 'fl-1', organismoId: 'org-1', esUtil: false, comentario: 'Falta el horario.\nFui dos veces.',
      estado: 'REJECTED', recibida: new Date('2026-12-14T21:34:04.614Z'), revisada: new Date('2026-12-15T01:00:00Z'),
    });
  });

  it('un comentario ausente o en blanco es lo mismo: no dejó comentario', () => {
    for (const comment of [null, '', '   \n ']) expect(toOpinion({ ...DTO, comment }).comentario).toBeNull();
  });

  it('no toca el marcado: es texto', () => {
    expect(toOpinion({ ...DTO, comment: '<b>hola</b>' }).comentario).toBe('<b>hola</b>');
  });
});
