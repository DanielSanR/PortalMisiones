import { formatDate } from '@angular/common';
import { DecisionDeModeracion, EstadoDeOpinion, NombresDisponibles, OpinionVM } from '@features/feedback';
import { ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';

/** Las bandejas, en el orden en que se muestran. El servidor lista un estado por vez: no hay una con todas. */
export const BANDEJAS: readonly { estado: EstadoDeOpinion; nombre: string; vacio: string; detalle: string }[] = [
  {
    estado: 'PENDING', nombre: 'Pendientes', vacio: 'No hay opiniones pendientes',
    detalle: 'Cuando alguien opine sobre un trámite en el portal, su opinión va a aparecer acá para que la apruebes o la rechaces.',
  },
  {
    estado: 'APPROVED', nombre: 'Aprobadas', vacio: 'Todavía no hay opiniones aprobadas',
    detalle: 'Las opiniones que apruebes van a quedar acá. Si te equivocás, las podés rechazar.',
  },
  {
    estado: 'REJECTED', nombre: 'Rechazadas', vacio: 'Todavía no hay opiniones rechazadas',
    detalle: 'Las opiniones que rechaces van a quedar acá. Si te equivocás, las podés aprobar.',
  },
];

/** Qué se puede decidir en cada estado: una opinión moderada se puede cambiar a la otra decisión, no volver a pendiente. */
export const DECISIONES_DE: Record<EstadoDeOpinion, readonly DecisionDeModeracion[]> = {
  PENDING: ['aprobar', 'rechazar'],
  APPROVED: ['rechazar'],
  REJECTED: ['aprobar'],
};

export const DECISIONES_UI: Record<DecisionDeModeracion, { label: string; icon: string; aviso: string }> = {
  aprobar: { label: 'Aprobar', icon: 'check-circle', aviso: 'Opinión aprobada' },
  rechazar: { label: 'Rechazar', icon: 'x-circle', aviso: 'Opinión rechazada' },
};

const MAX_CITA = 120;

/** Cómo nombrar una opinión: por lo que dice, en un renglón y recortada, o por su valoración si no dejó comentario. */
export function citaDe({ comentario, esUtil }: Pick<OpinionVM, 'comentario' | 'esUtil'>): string {
  if (!comentario) return esUtil ? '«Útil», sin comentario' : '«No útil», sin comentario';
  const texto = comentario.replace(/\s+/g, ' ');
  return `«${texto.length > MAX_CITA ? `${texto.slice(0, MAX_CITA).trimEnd()}…` : texto}»`;
}

/**
 * Lo que distingue a dos opiniones que dicen lo mismo (o que no dicen nada): el trámite, si se conoce, y cuándo llegó.
 * Va detrás de `citaDe`; vacío si no hay ningún dato.
 */
export function datosDe({ tramiteTitulo, fichaSlug, recibida }: Pick<OpinionVM, 'tramiteTitulo' | 'fichaSlug' | 'recibida'>): string {
  // El formato es solo numérico: el locale no lo cambia.
  const datos = [tramiteTitulo ?? fichaSlug, recibida && formatDate(recibida, 'dd/MM/yyyy HH:mm', 'en-US')].filter(Boolean);
  return datos.length ? ` (${datos.join(', ')})` : '';
}

/**
 * Confirmación de aprobar o rechazar. Dice lo que pasa de verdad con el backend `cd1c702`: ningún endpoint público
 * muestra opiniones (aprobar no publica nada) y la satisfacción por trámite cuenta todas, sin mirar la moderación
 * (rechazar no descuenta). Si el portal empieza a mostrar las aprobadas, cambian estos dos textos.
 */
export function confirmacionDeModerar(opinion: OpinionVM, decision: DecisionDeModeracion): ConfirmDialogData {
  const cita = citaDe(opinion);
  const cual = `${cita}${datosDe(opinion)}`;
  const origen = BANDEJAS.find((b) => b.estado === opinion.estado)?.nombre ?? '';
  return decision === 'aprobar'
    ? {
      title: '¿Aprobar la opinión?',
      message: `${cual} pasa de «${origen}» a «Aprobadas». El portal todavía no muestra opiniones: aprobarla no la publica. `
        + 'Después la podés rechazar, pero no vuelve a quedar pendiente.',
      highlight: cita, danger: false, confirmText: 'Sí, aprobar', busyText: 'Aprobando…',
    }
    : {
      title: '¿Rechazar la opinión?',
      message: `${cual} pasa de «${origen}» a «Rechazadas». No se borra y sigue contando en la satisfacción del trámite. `
        + 'Después la podés aprobar, pero no vuelve a quedar pendiente.',
      highlight: cita, danger: true, confirmText: 'Sí, rechazar', busyText: 'Rechazando…',
    };
}

/** Qué falta para saber de qué trámite habla cada opinión, y si reintentar puede resolverlo. `null`: no falta nada. */
export function avisoDeNombres(nombres: NombresDisponibles | null): { texto: string; reintentar: boolean } | null {
  if (!nombres) return null;
  const { fichas, organismos } = nombres;
  if (fichas === 'error' || organismos === 'error') {
    return {
      texto: 'No pudimos cargar todos los nombres: puede faltar el trámite, la localidad o el organismo de algunas opiniones. Las podés moderar igual.',
      reintentar: true,
    };
  }
  if (fichas === 'ok' && organismos === 'ok') return null;
  const falta = fichas === 'ok' ? 'de qué organismo es'
    : organismos === 'ok' ? 'de qué trámite habla'
      : 'de qué trámite habla ni de qué organismo es';
  return {
    texto: `Con tus permisos no se puede ver ${falta} cada opinión${organismos === 'ok' ? '' : ', ni filtrar por organismo'}. Las podés moderar igual, por lo que dicen.`,
    reintentar: false,
  };
}
