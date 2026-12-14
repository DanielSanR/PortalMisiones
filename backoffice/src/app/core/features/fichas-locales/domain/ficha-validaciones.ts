import { canonicalizarSlug } from '@core/utils/slug.utils';
import { FichaFormData, FichaLocal } from '../models/ficha-local.vm';

/**
 * Reglas de validación de una ficha por localidad. Funciones puras (hoja): no conocen el formulario; devuelven
 * la CLAVE del error (o `null`), y la pantalla pone el texto. Los duplicados (localidad, slug) solo importan si la
 * ficha queda ACTIVA: guardarla inactiva no choca con nada.
 */

/** Largo máximo del slug (la columna es VARCHAR sin largo, pero el slug va en una URL). */
export const MAX_SLUG = 255;

/** Una URL absoluta http(s), sin espacios. */
const PATRON_URL = /^https?:\/\/[^\s/$.?#][^\s]*$/i;

/** Lo ya ocupado por las demás fichas del alcance (ver `FichaFormData.ocupadas`). */
export type FichasOcupadas = FichaFormData['ocupadas'];

export type ErrorDeUrl = 'urlEsquema' | 'urlEspacios' | 'urlIncompleta';

/** El slug tiene que dejar algo después de canonicalizarlo ("¡¡¡" no sirve). Vacío no cuenta: es de `required`. */
export function slugSinContenido(slug: string): boolean {
  return !!slug.trim() && !canonicalizarSlug(slug);
}

/** El slug (canonicalizado) ya lo usa otra ficha activa. */
export function slugRepetido(slug: string, ocupadas: FichasOcupadas): boolean {
  const canonico = canonicalizarSlug(slug);
  return !!canonico && ocupadas.slugs.includes(canonico);
}

/**
 * La URL tiene que ser absoluta http(s) y sin espacios. Cada forma de no cumplirlo tiene su error, para que el
 * mensaje diga QUÉ corregir (también en una URL guardada de antes que hoy no pasaría): le falta el `https://`,
 * tiene espacios, o no hay un sitio después del `https://`. Vacía es válida (es opcional).
 */
export function errorDeUrl(url: string): ErrorDeUrl | null {
  const valor = url.trim();
  if (!valor) return null;
  if (!/^https?:\/\//i.test(valor)) return 'urlEsquema';
  if (/\s/.test(valor)) return 'urlEspacios';
  return PATRON_URL.test(valor) ? null : 'urlIncompleta';
}

/** ¿La localidad ya tiene otra ficha activa en esta adopción? */
export function localidadOcupada(localidadId: string, ocupadas: FichasOcupadas): boolean {
  return !!localidadId && ocupadas.localidadIds.includes(localidadId);
}

/**
 * Reactivar (en edición) una ficha desactivada puede chocar: mientras estuvo inactiva, la localidad la pudo tomar otra
 * ficha activa de la misma adopción. Lo mismo puede pasar con su slug, que se valida en su campo (`slugRepetido`).
 */
export function reactivacionDuplicada(ficha: Pick<FichaLocal, 'activa' | 'localidadId'>, ocupadas: FichasOcupadas): boolean {
  return !ficha.activa && localidadOcupada(ficha.localidadId, ocupadas);
}
