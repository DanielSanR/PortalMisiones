import { comienzoDelDiaEnServidor, finDelDiaEnServidor, instanteDelServidor } from '@core/utils/hora-del-servidor.utils';
import { ActorResponseDTO, AuditEventResponseDTO, AuditQueryDTO, PaginationResponseDTO } from '../models/auditoria.dto';
import {
  ActorVM, ConsultaDeAuditoria, DatosAuditados, EventoDeAuditoriaVM, PaginaDeAuditoriaVM,
} from '../models/auditoria.vm';

/** `oldData` / `newData` llegan como JSON dentro de un string. Lo que no sea un objeto se descarta: no hay campos que mostrar. */
function toDatos(json: string | null | undefined): DatosAuditados | null {
  if (!json) return null;
  try {
    const datos: unknown = JSON.parse(json);
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as DatosAuditados) : null;
  } catch {
    return null;
  }
}

export function toEventoVM(dto: AuditEventResponseDTO): EventoDeAuditoriaVM {
  return {
    id: dto.id,
    tipo: dto.entityType,
    entidadId: dto.entityId,
    accion: dto.action,
    actorId: dto.actorUserId ?? null,
    antes: toDatos(dto.oldData),
    despues: toDatos(dto.newData),
    fecha: instanteDelServidor(dto.createdAt),
  };
}

export function toPaginaVM(dto: PaginationResponseDTO<AuditEventResponseDTO>): PaginaDeAuditoriaVM {
  return { eventos: (dto.content ?? []).map(toEventoVM), total: dto.totalElements };
}

/** Solo viajan los filtros con valor. */
export function toAuditQuery({ filtros, pagina, tamano }: ConsultaDeAuditoria): AuditQueryDTO {
  return {
    page: pagina,
    size: tamano,
    ...(filtros.tipo && { entityType: filtros.tipo }),
    ...(filtros.actorId && { actorUserId: filtros.actorId }),
    ...(filtros.accion && { action: filtros.accion }),
    ...(filtros.desde && { from: comienzoDelDiaEnServidor(filtros.desde) }),
    ...(filtros.hasta && { to: finDelDiaEnServidor(filtros.hasta) }),
  };
}

export function toActorVM({ id, email }: ActorResponseDTO): ActorVM {
  return { id, email };
}
