import { canonicalizarSlug } from '@core/utils/slug.utils';
import { FichaBase, FichaFormData, FichaLocal, FichaLocalidadOpcion } from '../models/ficha-local.vm';

/**
 * Reglas puras del formulario y del guardado de una ficha: qué está ocupado, cuándo la ficha ya no es la
 * que el form leyó y cuándo un guardado tiene que completarse despublicando. Las aplica el facade.
 */

/**
 * Lo ya ocupado, para validar duplicados antes de guardar. Cuentan solo las fichas ACTIVAS del alcance visible,
 * menos la que se edita (`ensureActiveUniqueness` del backend): una desactivada libera su localidad y su slug.
 * Las localidades se comparan dentro de la adopción; los slugs, contra todas. El slug es único en toda la
 * provincia: el de una ficha de otro organismo no se ve acá y lo rechaza el backend (409 `4072`).
 */
export function fichasOcupadas(
  todas: FichaLocal[], fichaId: string | null, adopcionId: string | null,
): FichaFormData['ocupadas'] {
  const otras = todas.filter((f) => f.activa && f.id !== fichaId);
  const deLaAdopcion = adopcionId ? otras.filter((f) => f.adopcionId === adopcionId) : [];
  return {
    localidadIds: [...new Set(deLaAdopcion.map((f) => f.localidadId))],
    slugs: otras.map((f) => canonicalizarSlug(f.slug)),
  };
}

/** Opciones de localidad del form, ordenadas por nombre (es-AR, sin distinguir mayúsculas ni tildes). */
export function opcionesDeLocalidad(localidades: FichaLocalidadOpcion[]): FichaLocalidadOpcion[] {
  return localidades
    .map((l) => ({ id: l.id, nombre: l.nombre, departamentoNombre: l.departamentoNombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR', { sensitivity: 'base' }));
}

/**
 * ¿La ficha del servidor (`actual`) ya no es la que el form leyó (`base`)?
 *
 * El PUT no viaja con versión, así que el backend solo rechaza dos escrituras simultáneas (`4091`); un
 * formulario abierto hace rato pisaría sin aviso lo que otro guardó. Para achicar ese riesgo el facade relee
 * la ficha justo antes del PUT y, si cambió, no guarda (`FichaCambiadaError` con la ficha actual; la pantalla
 * decide si recargar o volver a llamar con la base nueva para guardar a sabiendas). Es una mitigación, no un
 * candado: entre esa lectura y el PUT queda una ventana de milisegundos.
 *
 * Todo cambio suma una versión (también el `DELETE`); estado y `activa` se comparan igual porque pisarlos es lo
 * más caro: el PUT lleva `active` y reactivaría una ficha que otro desactivó.
 */
export function cambioDesdeLaBase(actual: FichaBase, base: FichaBase): boolean {
  return actual.version !== base.version || actual.estado !== base.estado || actual.activa !== base.activa;
}

/**
 * ¿El guardado dejó la ficha `PUBLICADO` e inactiva? Es un estado contradictorio que hay que completar con
 * el `DELETE` ("Desactivar", que además la despublica): un PUT con `active=false` solo la deja inactiva. El
 * form no lo ofrece (bloquea el interruptor de una publicada activa), pero pasa igual si la publicaron
 * mientras se editaba, o al guardar cualquier cambio en una ficha que YA estaba publicada e inactiva.
 */
export function quedoPublicadaEInactiva(ficha: Pick<FichaLocal, 'estado' | 'activa'>): boolean {
  return ficha.estado === 'PUBLICADO' && !ficha.activa;
}

/**
 * La ficha tal como la deja "Desactivar" (`DELETE` lógico), con la regla del backend: `active=false`, una versión
 * más y, si estaba publicada, `DESPUBLICADO`; cualquier otro estado se conserva.
 */
export function trasDesactivar<T extends Pick<FichaLocal, 'estado' | 'activa' | 'version'>>(ficha: T): T {
  return { ...ficha, activa: false, version: ficha.version + 1, estado: ficha.estado === 'PUBLICADO' ? 'DESPUBLICADO' : ficha.estado };
}
