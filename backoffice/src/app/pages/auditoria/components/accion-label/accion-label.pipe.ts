import { Pipe, PipeTransform } from '@angular/core';
import { nombreDeAccion } from '@pages/auditoria/auditoria-textos';

// Nombres de íconos Phosphor (sin prefijo "ph-").
const ICONOS: Record<string, string> = {
  CREATE: 'plus-circle',
  UPDATE: 'pencil-simple',
  DELETE: 'trash',
  PUBLISH: 'cloud-arrow-up',
  UNPUBLISH: 'eye-slash',
  REJECT: 'x-circle',
  ASSIGN: 'user-plus',
  STATUS_CHANGE: 'arrows-clockwise',
};

/**
 * Tono de la pill global (`.pill--<tono>`, shared-styles): las acciones de publicación usan los tonos de
 * estado (`--theme-estado-*`) para que el color diga lo mismo que en las fichas; el resto, tonos semánticos.
 * El color nunca es lo único que distingue la acción: siempre van el ícono y el texto.
 */
const TONOS: Record<string, string> = {
  CREATE: 'success',
  UPDATE: 'neutral',
  DELETE: 'danger',
  PUBLISH: 'publicado',
  UNPUBLISH: 'despublicado',
  REJECT: 'rechazado',
  ASSIGN: 'info',
  STATUS_CHANGE: 'warning',
};

/** Etiqueta / ícono / tono de una acción de auditoría. Una que el front no conoce va con su código legible. */
@Pipe({ name: 'accionLabel', standalone: true })
export class AccionLabelPipe implements PipeTransform {
  transform(accion: string, formato: 'label' | 'icon' | 'tone' = 'label'): string {
    if (formato === 'icon') return ICONOS[accion] ?? 'info';
    if (formato === 'tone') return TONOS[accion] ?? 'neutral';
    return nombreDeAccion(accion);
  }
}
