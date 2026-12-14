/** Status del límite de pedidos del backend (`AuthRateLimiter`: login y recuperar contraseña; también viaja como `code`). */
const DEMASIADOS_PEDIDOS = 429;

/** Más que esto no es una espera creíble para la ventana del backend (60 s por defecto): se usa el texto sin tiempo. */
const ESPERA_MAXIMA_SEGUNDOS = 3600;

/**
 * Texto propio si el error es el límite de intentos (429); `null` si es otra cosa. La espera sale del header
 * `Retry-After` (segundos, expuesto por CORS desde el backend `cd1c702`); sin él, o con un valor que no sirve, el
 * texto no inventa un tiempo. Es impersonal porque el backend también limita por IP: los intentos pueden ser de otra persona. Nunca usa el `message` del backend.
 */
export function textoLimiteDeIntentos(err: unknown): string | null {
  const error = err as { status?: unknown; headers?: { get?: (nombre: string) => string | null } } | null;
  if (error?.status !== DEMASIADOS_PEDIDOS) return null;
  return `Hubo demasiados intentos seguidos. ${espera(error.headers?.get?.('Retry-After'))}`;
}

function espera(retryAfter: string | null | undefined): string {
  const texto = retryAfter?.trim() ?? '';
  const segundos = /^\d+$/.test(texto) ? Number(texto) : 0;
  if (segundos < 1 || segundos > ESPERA_MAXIMA_SEGUNDOS) return 'Esperá unos minutos y volvé a intentar.';
  if (segundos < 60) return `Esperá ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'} y volvé a intentar.`;
  const minutos = Math.ceil(segundos / 60);
  return `Esperá ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'} y volvé a intentar.`;
}
