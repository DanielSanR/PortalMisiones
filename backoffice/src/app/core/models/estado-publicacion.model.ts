import { humanizarCodigo } from '../utils/humanizar-codigo.utils';

/**
 * Estado de publicación de una ficha por localidad: enum `PublicationStatus` del backend
 * (`origin/dev` @ `cd1c702`), verbatim. Vive en `core/models` porque lo comparten el feature
 * `fichas-locales` y el badge de `shared` (que no puede depender de un feature).
 */
export type EstadoPublicacion = 'BORRADOR' | 'EN_REVISION' | 'RECHAZADO' | 'PUBLICADO' | 'DESPUBLICADO';

/** Los estados, en el orden del workflow (para selects y tablas). */
export const ESTADOS_PUBLICACION: readonly EstadoPublicacion[] = [
  'BORRADOR', 'EN_REVISION', 'RECHAZADO', 'PUBLICADO', 'DESPUBLICADO',
];

/** Etiqueta visible de cada estado. */
export const ETIQUETA_ESTADO_PUBLICACION: Record<EstadoPublicacion, string> = {
  BORRADOR: 'Borrador',
  EN_REVISION: 'En revisión',
  RECHAZADO: 'Rechazado',
  PUBLICADO: 'Publicado',
  DESPUBLICADO: 'Despublicado',
};

/**
 * Etiqueta de un estado que llega del backend. Uno que el front todavía no conoce no rompe la pantalla: se muestra
 * legible a partir de su código (`EN_OBSERVACION` → "En observacion").
 */
export function etiquetaDeEstado(estado: string | null | undefined): string {
  const codigo = estado ?? '';
  return (ETIQUETA_ESTADO_PUBLICACION as Record<string, string | undefined>)[codigo] ?? humanizarCodigo(codigo, 'Sin estado');
}
