import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, of, tap } from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { FieldConfig } from '@core/models/field.interface';
import { extractErrorCode } from '@core/models/api-response.model';
import { aplicarErrorDeGuardado } from '@core/utils/save-error.utils';
import { FichaLocalVM } from '@features/fichas-locales';
import type { FormDialogData } from '@shared/components/form-dialog';
import { abrirFormDialog } from '@shared/utils/abrir-form-dialog';
import { avisarError, avisarExito } from '@shared/utils/avisos';
import { FALLBACK_ACCION, mensajeErrorAccion } from './ficha-save-error';
import { ACCIONES_UI, nombreDeFicha, textoExito } from './ficha-textos';

const MOTIVO_OBLIGATORIO = 'Escribí el motivo del rechazo';

const CAMPOS: FieldConfig[] = [
  {
    name: 'motivo',
    label: 'Motivo',
    type: 'textarea',
    filas: 5,
    hint: 'Lo va a leer quien corrija la ficha: decí qué falta o qué hay que cambiar.',
    validations: {
      required: true,
      mensajes: { required: MOTIVO_OBLIGATORIO },
      // `required` acepta solo espacios; el backend (`@NotBlank`), no.
      validar: (valor) => (valor && !valor.trim() ? MOTIVO_OBLIGATORIO : null),
    },
  },
];

/** El diálogo "Rechazar": pide el motivo y lo manda. `afterClosed()` emite la ficha rechazada. */
export function dialogoDeRechazo(
  ficha: FichaLocalVM, rechazar: (motivo: string) => Observable<FichaLocalVM>,
): FormDialogData<FichaLocalVM> {
  return {
    titulo: 'Rechazar la ficha',
    subtitulo: `${nombreDeFicha(ficha)} no se publica: queda rechazada hasta que la corrijan y la vuelvan a enviar a revisión.`,
    textoGuardar: 'Rechazar ficha',
    textoGuardando: 'Rechazando…',
    tituloDeError: 'No se pudo rechazar',
    mensajeDescartar: 'Se va a perder el motivo que escribiste.',
    cargar: () => of({ fields: CAMPOS, initialData: null }),
    guardar: (valor) => rechazar(String(valor['motivo'] ?? '').trim()),
    errorDeGuardado: (err, form) => {
      if (extractErrorCode((err as { error?: unknown } | null)?.error) !== API_CODES.VALIDATION) return mensajeErrorAccion(err);
      return aplicarErrorDeGuardado(
        err, form, [{ code: API_CODES.VALIDATION, control: 'motivo', mensaje: MOTIVO_OBLIGATORIO }], FALLBACK_ACCION,
      );
    },
  };
}

/** Lo que la pantalla (lista o detalle) aporta para rechazar una ficha. */
export interface RechazoDeFicha {
  dialog: MatDialog;
  snackBar: MatSnackBar;
  destroyRef: DestroyRef;
  ficha: FichaLocalVM;
  rechazar: (motivo: string) => Observable<FichaLocalVM>;
  fuenteSimulada: boolean;
  alRechazar?: (rechazada: FichaLocalVM) => void;
  /** Se cerró sin rechazar después de un intento fallido: la ficha pudo haber cambiado. */
  alDesistirTrasFallo?: () => void;
}

/** El diálogo se está abriendo (su código se baja en diferido): un segundo clic no abre otro. */
let abriendo = false;

/** Abre el diálogo, rechaza y avisa. Compartido por la lista y el detalle. */
export async function rechazarFicha(rechazo: RechazoDeFicha): Promise<void> {
  if (abriendo) return;
  abriendo = true;
  let fallo = false;
  try {
    const ref = await abrirFormDialog(rechazo.dialog, dialogoDeRechazo(rechazo.ficha, (motivo) =>
      rechazo.rechazar(motivo).pipe(tap({ error: () => { fallo = true; } }))));
    ref.afterClosed().pipe(takeUntilDestroyed(rechazo.destroyRef)).subscribe((rechazada) => {
      if (rechazada) {
        avisarExito(rechazo.snackBar, textoExito(ACCIONES_UI.rechazar.exito, rechazo.fuenteSimulada));
        rechazo.alRechazar?.(rechazada);
      } else if (fallo) {
        rechazo.alDesistirTrasFallo?.();
      }
    });
  } catch {
    avisarError(rechazo.snackBar, 'No pudimos abrir el formulario. Intentá de nuevo.');
  } finally {
    abriendo = false;
  }
}
