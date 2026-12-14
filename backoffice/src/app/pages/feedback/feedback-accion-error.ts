import { API_CODES } from '@core/constants/api-codes.constants';
import { extractErrorCode } from '@core/models/api-response.model';
import { errorDeAccionPorCodigo } from '@core/utils/http-error-text.utils';
import { OpinionYaModeradaError } from '@features/feedback';

export const TEXTO_OPINION_YA_MODERADA =
  'Esta opinión ya estaba moderada: cambió de bandeja desde que cargaste la lista. Ahora no se cambió nada. Al cerrar este aviso '
  + 'sale de la lista; la encontrás en «Aprobadas» o en «Rechazadas».';

export const TEXTO_OPINION_INEXISTENTE = 'Esta opinión ya no existe. No se cambió nada: al cerrar este aviso sale de la lista.';

const porCodigo = errorDeAccionPorCodigo({ [API_CODES.ENTITY_NOT_FOUND]: TEXTO_OPINION_INEXISTENTE });

/** `errorDeAccion` de aprobar y rechazar. `null`: un error no previsto, con el texto compartido. */
export function errorDeModerar(err: unknown): string | null {
  return err instanceof OpinionYaModeradaError ? TEXTO_OPINION_YA_MODERADA : porCodigo(err);
}

/** La opinión que se ve ya no corresponde a esa lista: reintentar no sirve y hay que sacarla. */
export function esOpinionDesactualizada(err: unknown): boolean {
  return err instanceof OpinionYaModeradaError
    || extractErrorCode((err as { error?: unknown } | null)?.error) === API_CODES.ENTITY_NOT_FOUND;
}
