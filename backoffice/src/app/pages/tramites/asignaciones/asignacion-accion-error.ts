import { API_CODES } from '@core/constants/api-codes.constants';
import { errorDeAccionPorCodigo } from '@core/utils/http-error-text.utils';

/** Rechazos de "Adoptar". Al cerrar la confirmación la lista relee la fila: se ve cómo quedó. */
export const errorDeAdoptar = errorDeAccionPorCodigo({
  [API_CODES.ADOPTION_OVERLAP]:
    'No se creó otro trámite: el organismo ya tiene uno de esta plantilla para este período. '
    + 'Cerrá este aviso: la lista se actualiza.',
  [API_CODES.ENTITY_NOT_FOUND]:
    'Esta asignación ya no se puede adoptar: puede que haya vencido, que la hayan revocado o que la plantilla esté desactivada. '
    + 'Cerrá este aviso: la lista se actualiza.',
});

/**
 * Rechazos de "Revocar". 409 `4077`: una ficha del trámite está publicada pero desactivada y el backend no la puede
 * despublicar, así que no cambia nada. Se sale con «Despublicar» en el detalle de esa ficha.
 */
export const errorDeRevocar = errorDeAccionPorCodigo({
  [API_CODES.PUBLICATION_TRANSITION_INVALID]:
    'No se revocó ni se despublicó nada: una de las fichas del trámite figura publicada pero está desactivada. '
    + 'Entrá a esa ficha, tocá «Despublicar» y después volvé a revocar la asignación. Si no ves las fichas, pedíselo a '
    + 'quien las administra en el organismo.',
  [API_CODES.ENTITY_NOT_FOUND]: 'Esta asignación ya no existe. Recargá la página para ver las actuales.',
});
