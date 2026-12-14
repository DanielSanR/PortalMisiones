import { EstadoFicha } from '../models/ficha-local.vm';

/**
 * Workflow de publicación de una ficha por localidad (`OrganismProcedureLocationService`,
 * `dev` @ `cd1c702`). Funciones puras (hoja): las usan el mock (transiciones) y las pantallas (botones por estado).
 *
 *   BORRADOR → EN_REVISION → PUBLICADO → DESPUBLICADO (final)
 *                   ↕ RECHAZADO
 */

/** Endpoint de transición sin datos (`POST /{id}/<transición>`). Rechazar va aparte: lleva el motivo. */
export type TransicionBackend = 'submit-review' | 'publish' | 'unpublish';

/**
 * Acción que se resuelve solo con transiciones. `enviar-y-publicar` es el atajo de P-3 (apagado por
 * `PUBLICACION_POLICY.permitirEnviarYPublicar`): `submit-review` seguido de `publish`.
 */
export type AccionDirecta = 'enviar-a-revision' | 'publicar' | 'despublicar' | 'enviar-y-publicar';

/** Acción que ofrece la UI. `rechazar` pide un motivo (`POST /{id}/reject`). */
export type AccionWorkflow = AccionDirecta | 'rechazar';

/** Permiso que exige cada endpoint (`OrganismProcedureLocationController`). */
export const PERMISO_DE_TRANSICION: Record<TransicionBackend, string> = {
  'submit-review': 'UPDATE_VARIANT',
  publish: 'PUBLISH_VARIANT',
  unpublish: 'PUBLISH_VARIANT',
};

/** Endpoints que dispara cada acción directa, en orden. */
export const TRANSICIONES_DE_ACCION: Record<AccionDirecta, readonly TransicionBackend[]> = {
  'enviar-a-revision': ['submit-review'],
  publicar: ['publish'],
  despublicar: ['unpublish'],
  'enviar-y-publicar': ['submit-review', 'publish'],
};

/** Permiso de `POST /{id}/reject`. */
export const PERMISO_DE_RECHAZAR = 'PUBLISH_VARIANT';

/** Estado destino de cada endpoint. */
export const DESTINO_DE_TRANSICION: Record<TransicionBackend, EstadoFicha> = {
  'submit-review': 'EN_REVISION',
  publish: 'PUBLICADO',
  unpublish: 'DESPUBLICADO',
};

/**
 * Transiciones que acepta el backend. `DESPUBLICADO` es final: no se vuelve a publicar ni a editar como borrador;
 * la salida es desactivar la ficha y crear otra para esa localidad.
 */
export const TRANSICIONES_PERMITIDAS: Record<EstadoFicha, readonly EstadoFicha[]> = {
  BORRADOR: ['EN_REVISION'],
  EN_REVISION: ['RECHAZADO', 'PUBLICADO'],
  RECHAZADO: ['EN_REVISION'],
  PUBLICADO: ['DESPUBLICADO'],
  DESPUBLICADO: [],
};

export function transicionPermitida(actual: EstadoFicha, destino: EstadoFicha): boolean {
  return TRANSICIONES_PERMITIDAS[actual]?.includes(destino) ?? false;
}

/** Acciones de la UI para cada estado; la primera es la principal. */
const ACCIONES_POR_ESTADO: Record<EstadoFicha, readonly AccionWorkflow[]> = {
  BORRADOR: ['enviar-a-revision'],
  EN_REVISION: ['publicar', 'rechazar'],
  RECHAZADO: ['enviar-a-revision'],
  PUBLICADO: ['despublicar'],
  DESPUBLICADO: [],
};

function permisosDe(accion: AccionWorkflow): string[] {
  return accion === 'rechazar' ? [PERMISO_DE_RECHAZAR] : TRANSICIONES_DE_ACCION[accion].map((t) => PERMISO_DE_TRANSICION[t]);
}

export interface OpcionesWorkflow {
  /** Una ficha desactivada no ofrece workflow: primero hay que reactivarla (editándola). */
  activa?: boolean;
  /** `PUBLICACION_POLICY.permitirEnviarYPublicar` (P-3). */
  permitirEnviarYPublicar?: boolean;
}

/**
 * Acciones de workflow que se ofrecen para una ficha, según su estado y los permisos del usuario
 * (`puede`, normalmente `AuthTokenService.can`). Se decide SOLO por permiso, nunca por rol (D-3).
 * Cada acción exige el permiso de TODOS los endpoints que dispara. Un estado que el front no conoce no ofrece ninguna.
 */
export function accionesDisponibles(
  estado: EstadoFicha,
  puede: (permiso: string) => boolean,
  opciones: OpcionesWorkflow = {},
): AccionWorkflow[] {
  if (opciones.activa === false) return [];
  const candidatas: AccionWorkflow[] = [...(ACCIONES_POR_ESTADO[estado] ?? [])];
  if (estado === 'BORRADOR' && opciones.permitirEnviarYPublicar) candidatas.push('enviar-y-publicar');
  return candidatas.filter((accion) => permisosDe(accion).every(puede));
}
