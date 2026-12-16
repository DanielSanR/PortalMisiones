import { Observable } from 'rxjs';
import { vigenciaEnPalabras } from '@core/utils/fecha.utils';
import { AsignacionVM, EstadoAsignacion } from '@features/asignaciones';
import { ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { errorDeAdoptar, errorDeRevocar } from './asignacion-accion-error';
import { errorDeReactivarAsignacion } from './asignacion-save-error';

/** Estados en el orden en que se leen (filtro, orden de la columna), con el tono de su pill. */
export const ESTADOS_DE_ASIGNACION: { valor: EstadoAsignacion; etiqueta: string; tono: string }[] = [
  { valor: 'pendiente', etiqueta: 'Pendiente', tono: 'info' },
  { valor: 'programada', etiqueta: 'Programada', tono: 'info' },
  { valor: 'adoptada', etiqueta: 'Adoptada', tono: 'success' },
  { valor: 'vencida', etiqueta: 'Vencida', tono: 'warning' },
  { valor: 'revocada', etiqueta: 'Revocada', tono: 'neutral' },
];

/** Por qué "Asignar plantilla" está a la vista y no se puede usar (ADMIN_BACKOFFICE, hasta que el backend le dé el permiso). */
export const MOTIVO_SIN_ORGANISMOS =
  'Para asignar hay que elegir el organismo, y tu cuenta no tiene permiso para ver los organismos. Pedíselo a un superadministrador.';

/** Cómo se nombra una asignación en un texto accesible o un aviso. Nunca muestra ids. */
export function nombreDeAsignacion(asignacion: AsignacionVM): string {
  return `${asignacion.plantillaTitulo ?? 'plantilla sin nombre disponible'}, ${asignacion.organismoNombre ?? 'organismo sin nombre disponible'}`;
}

/** Por qué no se puede adoptar una pendiente o programada; `null` si se puede (o si no se sabe si la plantilla está activa). */
export function motivoDeNoAdoptar(asignacion: AsignacionVM): string | null {
  if (asignacion.plantillaActiva === false) return 'La plantilla está desactivada. Para adoptarla, primero hay que activarla.';
  if (asignacion.estado !== 'programada') return null;
  return `Se va a poder adoptar cuando empiece: rige ${vigenciaEnPalabras(asignacion.vigenteDesde, asignacion.vigenteHasta)}.`;
}

const plantillaDe = (asignacion: AsignacionVM): string => asignacion.plantillaTitulo ?? 'la plantilla';
const organismoDe = (asignacion: AsignacionVM): string => asignacion.organismoNombre ?? 'el organismo';
const alPrincipio = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Qué se crea, con qué vigencia y para quién: SUPERADMIN y ADMIN_BACKOFFICE adoptan en nombre de otro organismo. */
export function confirmAdoptar(asignacion: AsignacionVM, accion: () => Observable<unknown>): ConfirmDialogData {
  const rige = vigenciaEnPalabras(asignacion.vigenteDesde, asignacion.vigenteHasta);
  const quien = asignacion.esDelOrganismoPropio
    ? `Tu organismo va a ofrecer ${plantillaDe(asignacion)} ${rige}.`
    : `Vas a adoptar ${plantillaDe(asignacion)} en nombre de ${asignacion.organismoNombre ?? 'un organismo que tu cuenta no puede ver'}, ${rige}.`;
  return {
    title: '¿Adoptar la plantilla?',
    message: `${quien} Se crea el trámite del organismo con esa misma vigencia, y después se le cargan las fichas por localidad.`,
    highlight: asignacion.plantillaTitulo ?? undefined,
    danger: false,
    confirmText: 'Sí, adoptar',
    busyText: 'Adoptando…',
    confirmAction: accion,
    errorDeAccion: errorDeAdoptar,
  };
}

/** La cascada se cuenta entera si está adoptada; si no, solo lo que puede pasar mientras la pantalla está abierta. */
export function confirmRevocar(asignacion: AsignacionVM, accion: () => Observable<unknown>): ConfirmDialogData {
  const adoptada = asignacion.estado === 'adoptada' || !!asignacion.tramiteId;
  const consecuencia = adoptada
    ? 'Su trámite del organismo queda deshabilitado y las fichas que tenga publicadas se despublican, así que deja de verse en el '
      + 'portal. Si después reactivás la asignación, ni el trámite ni las fichas vuelven solos: '
      + 'hay que adoptarla de nuevo o volver a habilitar ese trámite, y crear otras fichas.'
    : 'Si alguien la adoptó recién, ese trámite también queda deshabilitado y sus fichas, despublicadas. Después podés reactivar la asignación.';
  return {
    title: '¿Revocar la asignación?',
    message: `${alPrincipio(organismoDe(asignacion))} ya no va a poder ${adoptada ? 'ofrecer' : 'adoptar'} ${plantillaDe(asignacion)}. ${consecuencia}`,
    highlight: asignacion.plantillaTitulo ?? undefined,
    danger: true,
    confirmText: 'Sí, revocar',
    busyText: 'Revocando…',
    confirmAction: accion,
    errorDeAccion: errorDeRevocar,
  };
}

/** Qué vuelve y qué no. Una que además venció se reactiva, pero sigue sin poder adoptarse hasta que le cambien la vigencia. */
export function confirmReactivar(asignacion: AsignacionVM, accion: () => Observable<unknown>, ahora = new Date()): ConfirmDialogData {
  const { vigenteDesde, vigenteHasta } = asignacion;
  const vencio = !!vigenteHasta && vigenteHasta <= ahora;
  return {
    title: '¿Reactivar la asignación?',
    message: `${alPrincipio(plantillaDe(asignacion))} vuelve a estar asignada a ${organismoDe(asignacion)} ${vigenciaEnPalabras(vigenteDesde, vigenteHasta)}. `
      + (vencio ? 'Ese período ya terminó: para que la pueda adoptar, después cambiale la vigencia. ' : '')
      + 'Si la había adoptado, el trámite sigue deshabilitado y sus fichas, despublicadas: '
      + 'hay que adoptarla de nuevo o volver a habilitar ese trámite, y crear otras fichas.',
    highlight: asignacion.plantillaTitulo ?? undefined,
    danger: false,
    confirmText: 'Sí, reactivar',
    busyText: 'Reactivando…',
    confirmAction: accion,
    errorDeAccion: errorDeReactivarAsignacion,
  };
}
