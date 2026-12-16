/** Utilidades de fechas en hora local (sin zona), para vigencias y datepickers. */

/** Primer instante del día (00:00:00). */
export function inicioDelDia(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 0, 0, 0);
}

/** Último segundo del día (23:59:59): un "hasta" de día completo. */
export function finDelDia(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 23, 59, 59);
}

/** Hoy a las 00:00:00. */
export function hoy(): Date {
  return inicioDelDia(new Date());
}

/** Fecha corta es-AR (DD/MM/YYYY), para textos armados en código. En un template, `date: 'dd/MM/yyyy'`. */
export function fechaCorta(fecha: Date): string {
  return fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Una vigencia en palabras: "del 01/03/2026 al 31/12/2026" o "desde el 01/03/2026, sin fecha de fin". */
export function vigenciaEnPalabras(desde: Date, hasta: Date | null): string {
  return hasta ? `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}` : `desde el ${fechaCorta(desde)}, sin fecha de fin`;
}
