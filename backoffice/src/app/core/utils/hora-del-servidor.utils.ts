import { finDelDia, inicioDelDia } from './fecha.utils';

/**
 * ÚNICO lugar donde se convierte entre el reloj del servidor y un instante: los `createdAt` de Auditoría y del
 * historial de versiones de las fichas, y el `submittedAt` / `reviewedAt` del feedback. Las vigencias de las adopciones NO pasan por acá: las escribe el front y su
 * zona la decide el backend (`features/fichas-locales/domain/vigencia-adopcion.ts`).
 *
 * El backend guarda `LocalDateTime.now()` y lo entrega sin zona, así que la hora es la de la zona de su JVM. Esa zona
 * es **UTC**: la imagen de su Dockerfile (`eclipse-temurin:17-jre`) no fija `TZ` ni `user.timezone`, y el código
 * tampoco. Comprobado contra el contenedor el 2026-12-14 (`date` del contenedor y `createdAt` de un evento recién
 * creado), y lo vuelven a comprobar en cada corrida `e2e/tramos/01_fichas.py` y `04_auditoria.py`. Leerla como hora local mostraría
 * cada fecha 3 horas adelantado y, desde las 21, con la fecha del día siguiente.
 *
 * En cada entorno real hay que confirmar que el contenedor también corre en UTC: si define `TZ`, las horas saldrían
 * corridas.
 */
const ZONA_DEL_SERVIDOR = 'Z';
const CON_ZONA = /(Z|[+-]\d{2}:?\d{2})$/i;

/** `2026-12-14T21:34:04.614362` (reloj del servidor) → instante. `null` si falta o no es una fecha. */
export function instanteDelServidor(texto: string | null | undefined): Date | null {
  if (!texto) return null;
  const fecha = new Date(CON_ZONA.test(texto) ? texto : texto + ZONA_DEL_SERVIDOR);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/**
 * La medianoche del servidor `diasAtras` días antes de `ahora`, para un `from` que solo acepta un día (`/api/analytics`):
 * su día empieza a las 21 de Argentina.
 */
export function medianocheDelServidor(ahora: Date, diasAtras: number): Date {
  return new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() - diasAtras));
}

/** Comienzo del día (de quien mira la pantalla) en el reloj del servidor, para `from`. */
export function comienzoDelDiaEnServidor(dia: Date): string {
  return inicioDelDia(dia).toISOString().slice(0, 19);
}

/** Final del día en el reloj del servidor, para `to` (inclusivo). Con microsegundos: es la precisión que guarda la base. */
export function finDelDiaEnServidor(dia: Date): string {
  return `${finDelDia(dia).toISOString().slice(0, 19)}.999999`;
}
