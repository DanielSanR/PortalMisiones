import { FormGroup } from '@angular/forms';
import { FieldConfig } from '@core/models/field.interface';
import { finDelDia, inicioDelDia } from '@core/utils/fecha.utils';
import { CambiosDeVigencia, Vigencia } from '@core/utils/vigencia.utils';

/**
 * Campos de vigencia de los trámites: los comparten el trámite del organismo (su detalle) y la asignación de una plantilla
 * (su diálogo). Días completos: ver `rangoDeVigencia` para cómo se mandan.
 */

const esFecha = (valor: unknown): valor is Date => valor instanceof Date;
const MAL_ESCRITA = 'Escribí la fecha como DD/MM/AAAA';

/**
 * "Hasta" no puede ser un día anterior a "desde". El mismo día vale: la vigencia va de 00:00:00 a
 * 23:59:59, y el backend solo exige `effectiveTo > effectiveFrom` (si no, `4012`).
 */
export function motivoDeHasta(hasta: unknown, desde: unknown): string | null {
  if (!esFecha(hasta) || !esFecha(desde)) return null;
  return inicioDelDia(hasta).getTime() >= inicioDelDia(desde).getTime() ? null : 'No puede ser anterior a la fecha de inicio';
}

/**
 * "Vigente desde" (obligatoria) y "Vigente hasta" (opcional, no anterior) con datepicker es-AR (DD/MM/AAAA).
 * Los valores llegan por `initialData` del formulario.
 */
export function camposDeVigencia(): FieldConfig[] {
  return [
    {
      name: 'vigenteDesde',
      label: 'Vigente desde',
      type: 'datepicker',
      cssClass: 'colspan-half',
      hint: 'Desde el comienzo de ese día.',
      fecha: { botonCalendario: 'Elegir la fecha de inicio' },
      validations: { required: true, mensajes: { required: 'Es obligatoria', matDatepickerParse: MAL_ESCRITA } },
    },
    {
      name: 'vigenteHasta',
      label: 'Vigente hasta',
      type: 'datepicker',
      cssClass: 'colspan-half',
      opcional: true,
      hint: 'Hasta el final de ese día. Vacío = sin fecha de fin.',
      fecha: { minDe: 'vigenteDesde', botonCalendario: 'Elegir la fecha de fin', quitar: 'Quitar la fecha de fin' },
      validations: {
        mensajes: { matDatepickerParse: MAL_ESCRITA },
        validarCon: { campos: ['vigenteDesde'], validar: (hasta, valores) => motivoDeHasta(hasta, valores['vigenteDesde']) },
      },
    },
  ];
}

/** Los valores de `camposDeVigencia` para una vigencia ya guardada (`initialData`). */
export function vigenciaInicial(vigencia: Vigencia): Vigencia {
  return {
    vigenteDesde: inicioDelDia(vigencia.vigenteDesde),
    vigenteHasta: vigencia.vigenteHasta ? inicioDelDia(vigencia.vigenteHasta) : null,
  };
}

/** La vigencia elegida, en días completos: desde a las 00:00:00, hasta a las 23:59:59 (inclusive). */
export function rangoDeVigencia(valor: Record<string, unknown>): Vigencia {
  const hasta = valor['vigenteHasta'];
  return {
    vigenteDesde: inicioDelDia(valor['vigenteDesde'] as Date),
    vigenteHasta: esFecha(hasta) ? finDelDia(hasta) : null,
  };
}

/**
 * En una edición, solo las fechas que la persona tocó. La otra no se manda: el facade la toma de lo que haya guardado en ese
 * momento, con su hora, para no pisar lo que otra persona cambió ni correr un fin cargado a otra hora.
 */
export function cambiosDeVigencia(valor: Record<string, unknown>, form?: FormGroup): CambiosDeVigencia {
  const cambios: CambiosDeVigencia = {};
  if (form?.get('vigenteDesde')?.dirty) cambios.vigenteDesde = rangoDeVigencia(valor).vigenteDesde;
  if (form?.get('vigenteHasta')?.dirty) cambios.vigenteHasta = rangoDeVigencia(valor).vigenteHasta;
  return cambios;
}
