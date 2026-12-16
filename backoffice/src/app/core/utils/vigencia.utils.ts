import { API_CODES } from '../constants/api-codes.constants';
import { finDelDia, inicioDelDia } from './fecha.utils';

/** Período de una asignación o de un trámite del organismo. `vigenteHasta` null = sin fin. */
export interface Vigencia {
  vigenteDesde: Date;
  vigenteHasta: Date | null;
}

/** Solo las fechas que la persona tocó: la ausente queda como esté guardada en ese momento. */
export type CambiosDeVigencia = Partial<Vigencia>;

/**
 * Las fechas tocadas, sumadas a la otra que alguien cambió mientras tanto, dejan el fin antes del inicio. El formulario no lo
 * podía ver. Lleva el código que daría el backend, así quien no la conoce la trata como un rechazo de vigencia.
 */
export class VigenciaInvertidaError extends Error {
  readonly error = { code: API_CODES.VALIDATION, vigenciaInvertida: true };

  /** `guardada`: la vigencia que hay ahora. */
  constructor(readonly guardada: Vigencia) {
    super('Vigencia invertida');
  }
}

/** `cuando` de un conflicto de guardado (`ConflictoDeCampo`): ¿es una {@link VigenciaInvertidaError}? */
export const esVigenciaInvertida = (body: unknown): boolean =>
  (body as { vigenciaInvertida?: boolean } | null)?.vigenciaInvertida === true;

/**
 * Aplica las fechas tocadas sobre la vigencia recién leída. Un fin guardado a las 00:00 del mismo día que el inicio nuevo pasa al
 * final de ese día: para la persona son días completos, y el formulario admite empezar y terminar el mismo día.
 */
export function conCambiosDeVigencia(guardada: Vigencia, cambios: CambiosDeVigencia): Vigencia {
  const vigenteDesde = cambios.vigenteDesde ?? guardada.vigenteDesde;
  let vigenteHasta = cambios.vigenteHasta === undefined ? guardada.vigenteHasta : cambios.vigenteHasta;
  if (vigenteHasta && vigenteHasta <= vigenteDesde) {
    if (inicioDelDia(vigenteHasta).getTime() !== inicioDelDia(vigenteDesde).getTime()) throw new VigenciaInvertidaError(guardada);
    vigenteHasta = finDelDia(vigenteHasta);
  }
  return { vigenteDesde, vigenteHasta };
}
