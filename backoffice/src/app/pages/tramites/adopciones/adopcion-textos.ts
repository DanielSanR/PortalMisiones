import { Observable } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeAccionPorCodigo } from '@core/utils/http-error-text.utils';
import { AdopcionVM } from '@features/adopciones';
import { ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';

/**
 * Rechazo del `DELETE` con motivo propio. 409 `4077`: una de las fichas está publicada pero desactivada y el backend no la
 * puede despublicar, así que no deshabilita nada. Se sale con «Despublicar» en el
 * detalle de esa ficha, que sirve también con el trámite vencido o programado (guardar la ficha, no: exige vigencia).
 */
const errorDeDeshabilitar = errorDeAccionPorCodigo({
  [API_CODES.PUBLICATION_TRANSITION_INVALID]:
    'No se deshabilitó ni se despublicó nada: una de sus fichas figura publicada pero está desactivada. '
    + 'Entrá a esa ficha, tocá «Despublicar» y después volvé a deshabilitar el trámite. Si no ves las fichas, pedíselo a '
    + 'quien las administra en el organismo.',
});

/** Qué pasa con las fichas publicadas. `publicadas`: cuántas son, si la pantalla ya lo sabe. */
function sobreLasFichas(publicadas: number | null): string {
  if (publicadas === 1) return 'Su ficha publicada queda despublicada, y eso no se puede deshacer';
  if (publicadas) return `Sus ${publicadas} fichas publicadas quedan despublicadas, y eso no se puede deshacer`;
  return 'Las fichas que tenga publicadas quedan despublicadas, y eso no se puede deshacer';
}

/**
 * Texto del confirm "Deshabilitar", compartido por el listado y el detalle. Deshabilitar es el `DELETE` lógico: deja de
 * listarse (P-4) y el backend despublica sus fichas publicadas, un estado del que no se vuelve.
 */
function mensajeDeshabilitar(adopcion: AdopcionVM, publicadas: number | null): string {
  const titulo = adopcion.plantillaTitulo ?? 'Este trámite';
  const organismo = adopcion.organismoNombre ? ` en ${adopcion.organismoNombre}` : '';
  return `${titulo}${organismo} deja de listarse en Trámites del organismo y de verse en el portal. `
    + `${sobreLasFichas(publicadas)}: aunque después el trámite se habilite o se adopte de nuevo, no vuelven al portal. `
    + 'Para ofrecerlo otra vez en esas localidades hay que desactivar esas fichas y crear otras.';
}

/** Aviso al prender "Habilitado" en el detalle de un trámite deshabilitado: qué vuelve y qué no. */
export const AVISO_REHABILITAR =
  'Al guardar vuelve a listarse en Trámites del organismo. Las fichas despublicadas no vuelven al portal: para ofrecerlo en '
  + 'esas localidades, desactivalas y creá otras.';

/** `data` del `ConfirmDialogComponent` de "Deshabilitar" (listado y detalle). */
export function confirmDeshabilitar(
  adopcion: AdopcionVM, accion: () => Observable<unknown>, publicadas: number | null = null,
): ConfirmDialogData {
  return {
    title: '¿Deshabilitar el trámite del organismo?',
    message: mensajeDeshabilitar(adopcion, publicadas),
    highlight: adopcion.plantillaTitulo ?? undefined,
    danger: true,
    confirmText: 'Sí, deshabilitar',
    busyText: 'Deshabilitando…',
    confirmAction: accion,
    errorDeAccion: errorDeDeshabilitar,
  };
}
