import { humanizarCodigo } from '@core/utils/humanizar-codigo.utils';
import { ActorVM, EventoDeAuditoriaVM } from '@features/auditoria';

/** Opción de un filtro: el código que viaja al backend y cómo se lo nombra. */
export interface OpcionDeAuditoria {
  codigo: string;
  nombre: string;
}

/** Todos los `entityType` que registra el backend (`dev` @ `c47c980`). */
export const TIPOS_DE_REGISTRO: readonly OpcionDeAuditoria[] = [
  { codigo: 'PROCEDURE_TEMPLATE', nombre: 'Plantilla provincial' },
  { codigo: 'PROCEDURE_TEMPLATE_ASSIGNMENT', nombre: 'Asignación de plantilla' },
  { codigo: 'ORGANISM_PROCEDURE_LOCATION', nombre: 'Ficha por localidad' },
  { codigo: 'USER', nombre: 'Usuario' },
  { codigo: 'USER_ROLE_ASSIGNMENT', nombre: 'Asignación de rol' },
  { codigo: 'ROLE', nombre: 'Rol' },
  { codigo: 'PERMISSION', nombre: 'Permiso' },
];

/**
 * Todas las `action` que registra el backend. `DELETE` es "Baja" porque casi siempre es lógica (desactiva el registro).
 * Enviar una ficha a revisión llega como `UPDATE`: el cambio de estado se ve en el detalle.
 */
export const ACCIONES: readonly OpcionDeAuditoria[] = [
  { codigo: 'CREATE', nombre: 'Creación' },
  { codigo: 'UPDATE', nombre: 'Edición' },
  { codigo: 'DELETE', nombre: 'Baja' },
  { codigo: 'PUBLISH', nombre: 'Publicación' },
  { codigo: 'UNPUBLISH', nombre: 'Despublicación' },
  { codigo: 'REJECT', nombre: 'Rechazo' },
  { codigo: 'ASSIGN', nombre: 'Asignación' },
  { codigo: 'STATUS_CHANGE', nombre: 'Cambio de estado' },
];

const nombreEn = (opciones: readonly OpcionDeAuditoria[], codigo: string): string =>
  opciones.find((op) => op.codigo === codigo)?.nombre ?? humanizarCodigo(codigo ?? '');

export const nombreDeTipo = (codigo: string): string => nombreEn(TIPOS_DE_REGISTRO, codigo);
export const nombreDeAccion = (codigo: string): string => nombreEn(ACCIONES, codigo);

/** Los usuarios para ponerle email a cada id. Mientras se piden, o si fallaron, no hay con qué resolverlo. */
export type DirectorioDeActores =
  | { tipo: 'cargando' | 'error' }
  | { tipo: 'ok'; valor: readonly ActorVM[] };

export const USUARIO_NO_DISPONIBLE = 'Usuario no disponible';

/** Quién hizo la acción. Nunca muestra un id como si fuera un nombre, ni inventa un autor. */
export function nombreDeActor(actorId: string | null, directorio: DirectorioDeActores): string {
  if (!actorId) return 'Sin sesión iniciada';
  if (directorio.tipo === 'cargando') return 'Buscando usuario…';
  return (directorio.tipo === 'ok' && directorio.valor.find((a) => a.id === actorId)?.email) || USUARIO_NO_DISPONIBLE;
}

/** El dato con el que una persona reconoce el registro, del más al menos claro. */
const CAMPOS_DE_NOMBRE = ['titleBase', 'slug', 'email', 'code'];

/** Cómo se llama el registro afectado, según los datos que guardó el evento. `null`: no guardó ninguno que lo identifique. */
export function nombreDeRegistro(evento: EventoDeAuditoriaVM, directorio: DirectorioDeActores): string | null {
  const datos = evento.despues ?? evento.antes ?? {};
  for (const campo of CAMPOS_DE_NOMBRE) {
    const valor = datos[campo];
    if (typeof valor === 'string' && valor) return valor;
  }
  // Una asignación de rol solo trae ids: se la reconoce por el usuario que la recibió.
  return typeof datos['userId'] === 'string' ? nombreDeActor(datos['userId'], directorio) : null;
}
