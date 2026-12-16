import { ActorResponseDTO, AuditEventResponseDTO } from '../models/auditoria.dto';

/** Los usuarios del mock que figuran como autores. `usr-9` no está: un autor que el listado no trae. */
export const MOCK_ACTORES: ActorResponseDTO[] = [
  { id: 'usr-1', email: 'admin@misiones.gob.ar' },
  { id: 'usr-2', email: 'ips.admin@misiones.gob.ar' },
  { id: 'usr-3', email: 'registro.admin@misiones.gob.ar' },
  { id: 'usr-4', email: 'editor.rentas@misiones.gob.ar' },
];

type Datos = Record<string, unknown>;

let siguienteId = 1;

/** Un evento con la forma del backend: los datos viajan como JSON en un string y la fecha, sin zona (UTC). */
function evento(
  createdAt: string, actorUserId: string | null, entityType: string, action: string,
  oldData: Datos | null, newData: Datos | null,
): AuditEventResponseDTO {
  const entityId = String((newData ?? oldData)?.['id'] ?? '');
  return {
    id: `aud-${siguienteId++}`, entityType, entityId, action, actorUserId, createdAt,
    oldData: oldData && JSON.stringify(oldData), newData: newData && JSON.stringify(newData),
  };
}

const FICHA: Datos = {
  id: 'fl-1', slug: 'obtener-credencial-ips-posadas', url: null, requirements: 'DNI vigente', costs: null, active: true,
  locationId: 'loc-1', organismProcedureId: 'op-1', rejectionReason: null, publicationStatus: 'BORRADOR', currentVersionNumber: 1,
};
const EN_REVISION: Datos = { ...FICHA, publicationStatus: 'EN_REVISION', currentVersionNumber: 2 };
const RECHAZADA: Datos = { ...FICHA, publicationStatus: 'RECHAZADO', rejectionReason: 'Faltan los costos.', currentVersionNumber: 3 };
const CORREGIDA: Datos = { ...FICHA, publicationStatus: 'EN_REVISION', costs: 'Gratuito', currentVersionNumber: 4 };
const PUBLICADA: Datos = { ...CORREGIDA, publicationStatus: 'PUBLICADO', currentVersionNumber: 5 };
const DESPUBLICADA: Datos = { ...PUBLICADA, publicationStatus: 'DESPUBLICADO', currentVersionNumber: 6 };

const PLANTILLA: Datos = {
  id: 'pl-1', titleBase: 'Obtener la credencial del IPS', slugBase: 'obtener-credencial-ips', active: true, shortDescription: null,
  longDescription: null, modalityId: null, mainCategoryId: null, categoryIds: [], tagIds: [], lifeEventIds: [], recipientIds: [],
};
const PLANTILLA_EDITADA: Datos = { ...PLANTILLA, shortDescription: 'Credencial para afiliados del IPS.', categoryIds: ['cat-1', 'cat-2'] };

const ASIGNACION: Datos = {
  id: 'asig-1', procedureTemplateId: 'pl-1', organismId: 'org-1', active: true, effectiveFrom: '2026-03-11T00:00:00',
  effectiveTo: null, adoptionStatus: 'PENDIENTE',
};
const ASIGNACION_CON_FIN: Datos = { ...ASIGNACION, effectiveTo: '2026-12-31T23:59:59', adoptionStatus: 'ADOPTADA' };

const CUENTA: Datos = { id: 'usr-4', email: 'editor.rentas@misiones.gob.ar', accountActive: true, accountNonLocked: true };
const CUENTA_PUBLICA: Datos = { id: 'usr-8', email: 'vecina@example.com', accountActive: true, accountNonLocked: true };
const ROL: Datos = {
  id: 'rol-9', code: 'REVISOR', description: 'Revisa fichas', scopeType: 'organismo', assignableByOrgAdmin: true,
  assignableByBackoffice: true, active: true, permissionIds: ['perm-1', 'perm-2'],
};
const PERMISO: Datos = { id: 'perm-9', code: 'EXPORT_REPORTS', description: 'Exportar reportes', active: true };

/** Un evento por cada combinación que registra el backend, más los casos raros (sin sesión, autor desconocido). */
export const MOCK_EVENTOS: readonly AuditEventResponseDTO[] = [
  evento('2026-03-10T11:20:00.120000', 'usr-1', 'PROCEDURE_TEMPLATE', 'CREATE', null, PLANTILLA),
  evento('2026-03-10T11:45:00.320000', 'usr-1', 'PROCEDURE_TEMPLATE', 'UPDATE', PLANTILLA, PLANTILLA_EDITADA),
  evento('2026-03-11T11:50:00.200000', 'usr-1', 'PROCEDURE_TEMPLATE_ASSIGNMENT', 'CREATE', null, ASIGNACION),
  evento('2026-03-11T12:10:00.005000', 'usr-1', 'USER_ROLE_ASSIGNMENT', 'ASSIGN', null, {
    id: 'asg-1', userId: 'usr-4', roleId: 'rol-4', organismId: 'org-1', effectiveFrom: '2026-03-11', effectiveTo: null,
  }),
  evento('2026-03-11T12:10:00.009000', 'usr-1', 'USER', 'CREATE', null, CUENTA),
  evento('2026-03-12T13:00:00.500000', 'usr-4', 'ORGANISM_PROCEDURE_LOCATION', 'CREATE', null, FICHA),
  evento('2026-03-12T14:30:00.100000', 'usr-4', 'ORGANISM_PROCEDURE_LOCATION', 'UPDATE', FICHA, EN_REVISION),
  evento('2026-03-13T15:00:00.700000', 'usr-2', 'ORGANISM_PROCEDURE_LOCATION', 'REJECT', EN_REVISION, RECHAZADA),
  evento('2026-03-14T01:15:00.250000', 'usr-4', 'ORGANISM_PROCEDURE_LOCATION', 'UPDATE', RECHAZADA, CORREGIDA),
  evento('2026-03-16T12:00:00.000000', 'usr-2', 'ORGANISM_PROCEDURE_LOCATION', 'PUBLISH', CORREGIDA, PUBLICADA),
  evento('2026-03-17T10:30:00.200000', 'usr-1', 'PROCEDURE_TEMPLATE_ASSIGNMENT', 'UPDATE', ASIGNACION, ASIGNACION_CON_FIN),
  evento('2026-03-18T16:40:00.800000', 'usr-1', 'ROLE', 'CREATE', null, ROL),
  evento('2026-03-18T16:55:00.800000', 'usr-1', 'ROLE', 'UPDATE', ROL, { ...ROL, permissionIds: ['perm-2', 'perm-3'] }),
  evento('2026-03-19T10:05:00.440000', 'usr-1', 'PERMISSION', 'CREATE', null, PERMISO),
  evento('2026-03-19T10:20:00.440000', 'usr-1', 'PERMISSION', 'DELETE', PERMISO, null),
  evento('2026-03-20T18:30:00.610000', null, 'USER', 'CREATE', null, CUENTA_PUBLICA),
  evento('2026-03-21T13:10:00.910000', 'usr-1', 'USER', 'STATUS_CHANGE', CUENTA, { ...CUENTA, accountActive: false }),
  evento('2026-03-24T12:00:00.300000', 'usr-9', 'ORGANISM_PROCEDURE_LOCATION', 'UNPUBLISH', PUBLICADA, DESPUBLICADA),
  evento('2026-03-25T09:15:00.300000', 'usr-2', 'ORGANISM_PROCEDURE_LOCATION', 'DELETE', DESPUBLICADA, {
    ...DESPUBLICADA, active: false, currentVersionNumber: 7,
  }),
  evento('2026-03-26T10:00:00.200000', 'usr-1', 'PROCEDURE_TEMPLATE_ASSIGNMENT', 'DELETE', ASIGNACION_CON_FIN, {
    ...ASIGNACION_CON_FIN, active: false, adoptionStatus: 'REVOCADA',
  }),
];
