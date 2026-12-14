import { AuditEventResponseDTO } from '../models/auditoria.dto';
import { toAuditQuery, toEventoVM, toPaginaVM } from './auditoria.mapper';

/** Respuesta real del backend local (2026-12-14). */
const DTO: AuditEventResponseDTO = {
  id: '5e94c33a-f64b-414e-853c-c2a639ab8eac',
  entityType: 'USER',
  entityId: '0a6c9bbb-ca71-490c-a789-8014c6759026',
  action: 'STATUS_CHANGE',
  actorUserId: '770e8400-e29b-41d4-a716-446655440000',
  oldData: '{"id": "0a6c9bbb-ca71-490c-a789-8014c6759026", "email": "agente@misiones.gov.ar", "accountActive": true}',
  newData: '{"id": "0a6c9bbb-ca71-490c-a789-8014c6759026", "email": "agente@misiones.gov.ar", "accountActive": false}',
  createdAt: '2026-12-14T21:34:04.614362',
};

describe('auditoria.mapper', () => {
  it('lee los datos, que llegan como JSON dentro de un string, y la fecha en UTC', () => {
    const evento = toEventoVM(DTO);
    expect(evento).toEqual(jasmine.objectContaining({
      id: DTO.id, tipo: 'USER', entidadId: DTO.entityId, accion: 'STATUS_CHANGE', actorId: DTO.actorUserId,
    }));
    expect(evento.antes?.['accountActive']).toBeTrue();
    expect(evento.despues?.['accountActive']).toBeFalse();
    expect(evento.fecha?.getTime()).toBe(Date.UTC(2026, 11, 14, 21, 34, 4, 614));
  });

  it('datos ausentes, ilegibles o que no son un objeto quedan en null, sin romper la lista', () => {
    for (const oldData of [null, '', '{roto', '"texto"', '[1]', 'null']) {
      expect(toEventoVM({ ...DTO, oldData }).antes).withContext(String(oldData)).toBeNull();
    }
  });

  it('el total es el de todas las páginas, no el de la página', () => {
    const pagina = toPaginaVM({ content: [DTO], pageNumber: 3, pageSize: 1, totalElements: 912, totalPages: 912, last: false });
    expect([pagina.eventos.length, pagina.total]).toEqual([1, 912]);
  });

  it('arma la query solo con los filtros que tienen valor', () => {
    expect(toAuditQuery({ filtros: {}, pagina: 0, tamano: 10 })).toEqual({ page: 0, size: 10 });
    const query = toAuditQuery({
      filtros: { tipo: 'ROLE', accion: 'CREATE', actorId: 'u-1', desde: new Date(2026, 11, 14), hasta: new Date(2026, 11, 14) },
      pagina: 2, tamano: 20,
    });
    expect(query).toEqual({
      page: 2, size: 20, entityType: 'ROLE', action: 'CREATE', actorUserId: 'u-1',
      from: new Date(2026, 11, 14).toISOString().slice(0, 19),
      to: `${new Date(2026, 11, 14, 23, 59, 59).toISOString().slice(0, 19)}.999999`,
    });
  });
});
