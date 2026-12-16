import { API_CODES } from '@core/constants/api-codes.constants';
import { extractErrorCode } from '@core/models/api-response.model';
import { ConflictoDeCampo, nombraEntidad } from '@core/utils/save-error.utils';
import { esVigenciaInvertida } from '@core/utils/vigencia.utils';

/** Errores de guardado de una adopción con texto propio (`OrganismProcedureService`). Van al banner. */
export const CONFLICTOS_ADOPCION: ConflictoDeCampo[] = [
  {
    // 409 `4080`: otra adopción habilitada de la misma plantilla en el mismo organismo se pisa con
    // estas fechas. El backend ya trae un mensaje para este código (en staging desde el 2026-11-16); uno
    // anterior manda la clave cruda "response.code.4080". Se usa siempre el texto propio, que además dice qué hacer.
    code: API_CODES.ADOPTION_OVERLAP,
    mensaje: 'Ya hay una adopción vigente de este trámite en el organismo para ese período. Cambiá las fechas o editá la adopción existente.',
  },
  {
    code: API_CODES.VALIDATION,
    cuando: esVigenciaInvertida,
    mensaje: 'Otra persona cambió la vigencia de este trámite mientras la editabas y, con tu cambio, terminaría antes de empezar. '
      + 'No se guardó nada: recargá la página para ver las fechas actuales.',
  },
  {
    // 400 `4012`: `effectiveTo` no es posterior a `effectiveFrom` (o falta un campo obligatorio).
    // El texto del backend es genérico ("Verifique los campos..."): se dice qué revisar.
    code: API_CODES.VALIDATION,
    mensaje: 'Revisá la vigencia: la fecha de fin tiene que ser posterior a la de inicio.',
  },
  {
    // 404 `4073`: guardar (cambiar fechas o rehabilitar) exige que rija la asignación PROPIA del trámite. El backend no
    // dice por qué no la aceptó ni si hay otra: el texto no afirma la causa ni que haya una nueva.
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('ProcedureTemplateAssignment'),
    mensaje: 'La asignación de la plantilla con la que se adoptó este trámite no está vigente: puede que haya vencido, que la hayan '
      + 'revocado o que todavía no haya empezado. Primero ajustá esa asignación y después volvé a guardar; o, si el organismo tiene '
      + 'una asignación nueva de la plantilla, que la adopte. Las dos cosas se hacen en «Asignaciones».',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('OrganismProcedure'),
    mensaje: 'Este trámite del organismo ya no existe. Volvé al listado para ver los actuales.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('ProcedureTemplate'),
    mensaje: 'La plantilla provincial está desactivada o ya no existe. Si está desactivada, primero activala y después volvé a guardar.',
  },
  {
    code: API_CODES.ENTITY_NOT_FOUND,
    cuando: nombraEntidad('Organism'),
    mensaje: 'El organismo está desactivado o ya no existe. Si está desactivado, primero activalo y después volvé a guardar.',
  },
  {
    // `4073` sin una etiqueta conocida: no se sabe qué falta.
    code: API_CODES.ENTITY_NOT_FOUND,
    mensaje: 'Falta algo de lo que este trámite necesita: puede ser la plantilla, el organismo o la asignación con la que se adoptó. '
      + 'Recargá la página y revisalos antes de volver a guardar.',
  },
];

export const FALLBACK_ADOPCION = 'No se pudo guardar. Intentá de nuevo.';

/**
 * ¿El error de una lectura dice que la adopción no existe (o está fuera del alcance)? (404 / `4073`).
 * Se mira por forma y no por `HttpErrorResponse`: el mock tira `{ error: { code } }` sin status.
 */
export function esAdopcionInexistente(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  const code = extractErrorCode((err as { error?: unknown } | null)?.error);
  return status === 404 || code === API_CODES.ENTITY_NOT_FOUND;
}

export const TEXTOS_ADOPCION_INEXISTENTE = {
  titulo: 'Ese trámite del organismo no existe',
  texto: 'Puede que el enlace esté mal escrito o que no esté entre los trámites de tu organismo. Buscalo en el listado.',
} as const;

