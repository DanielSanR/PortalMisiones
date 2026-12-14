import { instanteDelServidor } from '@core/utils/hora-del-servidor.utils';
import { ProcedureFeedbackQueryDTO, ProcedureFeedbackResponseDTO } from '../models/feedback.dto';
import { FiltrosDeOpiniones, Opinion } from '../models/feedback.vm';

export function toOpinion(dto: ProcedureFeedbackResponseDTO): Opinion {
  return {
    id: dto.id,
    fichaId: dto.otlId,
    organismoId: dto.organismId,
    esUtil: dto.useful,
    // El alta pública acepta un comentario de solo espacios: es lo mismo que no haber dejado ninguno.
    comentario: dto.comment?.trim() || null,
    estado: dto.moderationStatus,
    recibida: instanteDelServidor(dto.submittedAt),
    revisada: instanteDelServidor(dto.reviewedAt),
  };
}

export function toFeedbackQuery({ estado, organismoId, fichaId }: FiltrosDeOpiniones): ProcedureFeedbackQueryDTO {
  return {
    status: estado,
    ...(organismoId && { organismId: organismoId }),
    ...(fichaId && { otlId: fichaId }),
  };
}
