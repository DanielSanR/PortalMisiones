import { ModerationStatus, ProcedureFeedbackResponseDTO } from '../models/feedback.dto';

const opinion = (
  numero: number, otlId: string, organismId: string, useful: boolean, comment: string | null, submittedAt: string,
  moderationStatus: ModerationStatus = 'PENDING',
): ProcedureFeedbackResponseDTO => ({
  id: `fb-${numero}`, otlId, organismId, useful, comment, moderationStatus, submittedAt,
  reviewedById: moderationStatus === 'PENDING' ? null : 'usr-1',
  reviewedAt: moderationStatus === 'PENDING' ? null : '2026-12-01T13:00:00',
});

/** Opiniones de ejemplo, sobre las fichas publicadas del mock de fichas (`fl-*`) y sus organismos (`org-*`). */
export const MOCK_OPINIONES: ProcedureFeedbackResponseDTO[] = [
  opinion(1, 'fl-1', 'org-2', true, 'Muy fácil de hacer, se resolvió en el día.', '2026-11-20T14:32:00'),
  opinion(2, 'fl-1', 'org-2', false, 'No dice que hay que llevar el certificado de grupo sanguíneo original.\nFui dos veces.', '2026-11-21T10:15:00'),
  opinion(3, 'fl-5', 'org-1', true, null, '2026-11-22T16:48:00'),
  opinion(4, 'fl-5', 'org-1', false, 'La página tardaba en cargar y no pude completar la solicitud.', '2026-11-24T09:20:00'),
  opinion(5, 'fl-7', 'org-3', true, 'Encontré toda la información que necesitaba.', '2026-11-25T11:05:00'),
  opinion(6, 'fl-7', 'org-3', false, 'Falta indicar el horario de atención de la delegación.', '2026-11-26T13:30:00'),
  opinion(7, 'fl-1', 'org-2', true, null, '2026-11-27T08:45:00'),
  opinion(8, 'fl-1', 'org-2', true, 'Excelente, pude sacar el turno en menos de 5 minutos.', '2026-11-10T17:00:00', 'APPROVED'),
  opinion(9, 'fl-5', 'org-1', false, 'No entendí qué constancia de Rentas piden.', '2026-11-11T10:10:00', 'APPROVED'),
  opinion(10, 'fl-7', 'org-3', false, 'asdasd', '2026-11-12T12:00:00', 'REJECTED'),
];
