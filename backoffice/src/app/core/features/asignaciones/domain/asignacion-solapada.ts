import { Vigencia } from '@core/utils/vigencia.utils';

/** Misma regla que el backend (`findOverlapping`): desde inclusive, hasta exclusive, `null` = sin fin. */
export function seSolapan(a: Vigencia, b: Vigencia): boolean {
  return (!a.vigenteHasta || b.vigenteDesde < a.vigenteHasta) && (!b.vigenteHasta || b.vigenteHasta > a.vigenteDesde);
}

/**
 * Un 409 `4080` con la asignación que lo causa, que el backend no dice. Conserva `status` y `error` del rechazo original, así
 * quien no la conoce lo trata como cualquier error HTTP.
 */
export class AsignacionSolapadaError extends Error {
  readonly status?: number;
  readonly error: unknown;

  constructor(rechazo: unknown, readonly solapada: Vigencia) {
    super('Asignación solapada');
    this.status = (rechazo as { status?: number } | null)?.status;
    this.error = (rechazo as { error?: unknown } | null)?.error;
  }
}
