import { FormGroup } from '@angular/forms';
import { API_CODES } from '@core/constants/api-codes.constants';
import { vigenciaEnPalabras } from '@core/utils/fecha.utils';
import { ConflictoDeCampo, aplicarErrorDeGuardado, nombraEntidad } from '@core/utils/save-error.utils';
import { VigenciaInvertidaError } from '@core/utils/vigencia.utils';
import { AsignacionSolapadaError } from '@features/asignaciones';

const FALLBACK = 'No se pudo guardar. Intentá de nuevo.';

/** Rechazos al asignar, cambiar la vigencia o reactivar (`ProcedureTemplateAssignmentService`), salvo el solapamiento. */
const CONFLICTOS_ASIGNACION: ConflictoDeCampo[] = [
  {
    code: API_CODES.VALIDATION,
    mensaje: 'Revisá la vigencia: la fecha de fin tiene que ser posterior a la de inicio.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('ProcedureTemplateAssignment'),
    mensaje: 'Esta asignación ya no existe. Recargá la página para ver las actuales.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('ProcedureTemplate'),
    mensaje: 'La plantilla está desactivada o ya no existe. Si está desactivada, primero activala.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('Organism'),
    mensaje: 'El organismo está desactivado o ya no existe. Si está desactivado, primero activalo.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    mensaje: 'La plantilla o el organismo no están activos, o la asignación ya no existe. Recargá la página y revisalos.',
  },
];

/**
 * Un solapamiento (`4080`) dice con qué período se pisa, que el backend no informa; si no se pudo averiguar, lo dice sin fechas.
 * `salida`: qué puede hacer la persona desde donde está.
 */
function textoDeRechazo(err: unknown, form: FormGroup | undefined, salida: string): string {
  const otra = 'El organismo ya tiene otra asignación activa de esta plantilla';
  if (err instanceof AsignacionSolapadaError) {
    const { vigenteDesde, vigenteHasta } = err.solapada;
    return `${otra} ${vigenciaEnPalabras(vigenteDesde, vigenteHasta)}, y los dos períodos se pisan. ${salida}`;
  }
  const solapada: ConflictoDeCampo = { code: API_CODES.ADOPTION_OVERLAP, mensaje: `${otra}, y los dos períodos se pisan. ${salida}` };
  return aplicarErrorDeGuardado(err, form, [solapada, ...CONFLICTOS_ASIGNACION], FALLBACK);
}

/** Rechazo del formulario de asignar o de cambiar la vigencia. */
export function errorDeGuardarAsignacion(err: unknown, form?: FormGroup): string {
  if (err instanceof VigenciaInvertidaError) {
    const { vigenteDesde, vigenteHasta } = err.guardada;
    return `Otra persona cambió la vigencia mientras la editabas: ahora rige ${vigenciaEnPalabras(vigenteDesde, vigenteHasta)} y, con tu `
      + 'cambio, terminaría antes de empezar. No se guardó nada: cerrá este formulario y volvé a abrirlo para ver las fechas actuales.';
  }
  return textoDeRechazo(err, form, 'Buscala en la lista: podés cambiarle la vigencia o revocarla, o elegir otras fechas acá.');
}

/** Rechazo de "Reactivar": es una confirmación, sin fechas que elegir, y a una revocada no se le cambia la vigencia. */
export function errorDeReactivarAsignacion(err: unknown): string {
  return textoDeRechazo(err, undefined, 'Para reactivar esta, primero buscá la otra en la lista y cambiale la vigencia o revocala.');
}
