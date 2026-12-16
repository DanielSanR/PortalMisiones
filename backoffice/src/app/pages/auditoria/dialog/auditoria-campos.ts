import { DatosAuditados } from '@features/auditoria';
import { etiquetaDeEstado } from '@core/models/estado-publicacion.model';
import { humanizarCodigo } from '@core/utils/humanizar-codigo.utils';
import { DirectorioDeActores, nombreDeActor } from '../auditoria-textos';

/**
 * Nombre de cada dato que guardan los eventos, en el orden en que se muestran. El backend los registra con sus claves
 * técnicas y guarda los ids sin nombre: se rotulan como ids.
 */
const ETIQUETAS: Record<string, string> = {
  publicationStatus: 'Estado',
  adoptionStatus: 'Estado de la asignación',
  rejectionReason: 'Motivo del rechazo',
  titleBase: 'Título',
  slugBase: 'Slug base',
  shortDescription: 'Descripción corta',
  longDescription: 'Descripción larga',
  email: 'Email',
  code: 'Código',
  description: 'Descripción',
  slug: 'Slug',
  url: 'URL',
  requirements: 'Requisitos',
  costs: 'Costos',
  active: 'Activo',
  accountActive: 'Cuenta activa',
  accountNonLocked: 'Cuenta sin bloqueo',
  scopeType: 'Alcance',
  assignableByOrgAdmin: 'Lo puede asignar un administrador de organismo',
  assignableByBackoffice: 'Lo puede asignar un administrador de backoffice',
  userId: 'Usuario',
  effectiveFrom: 'Vigente desde',
  effectiveTo: 'Vigente hasta',
  procedureTemplateId: 'Plantilla provincial (ID)',
  permissionIds: 'Permisos (ID)',
  modalityId: 'Modalidad (ID)',
  mainCategoryId: 'Categoría principal (ID)',
  categoryIds: 'Categorías (ID)',
  tagIds: 'Etiquetas (ID)',
  lifeEventIds: 'Eventos de vida (ID)',
  recipientIds: 'Destinatarios (ID)',
  roleId: 'Rol (ID)',
  organismId: 'Organismo (ID)',
  organismProcedureId: 'Trámite del organismo (ID)',
  locationId: 'Localidad (ID)',
  currentVersionNumber: 'Versión',
};
const ORDEN = Object.keys(ETIQUETAS);

/** El id del registro va aparte, en el encabezado del detalle. */
const OMITIDOS = new Set(['id']);

const SIN_VALOR = '—';
/** Un día (`2026-03-11`) o una fecha con hora local del servidor, sin zona (`2026-03-11T00:00:00`). */
const FECHA = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;

/** Un dato del evento, listo para mostrar. */
export interface CampoAuditado {
  clave: string;
  etiqueta: string;
  valor: string;
}

export interface CambiosAuditados {
  /** `comparado`: están los dos lados y solo se listan los datos que cambiaron. `unico`: el evento guardó uno solo. */
  tipo: 'comparado' | 'unico';
  antes: CampoAuditado[];
  despues: CampoAuditado[];
}

const posicion = (clave: string): number => (ORDEN.includes(clave) ? ORDEN.indexOf(clave) : ORDEN.length);

/** Igualdad de valores. Las listas son conjuntos de ids sin orden garantizado: se comparan sin mirarlo. */
function esIgual(a: unknown, b: unknown): boolean {
  const normal = (valor: unknown): string =>
    JSON.stringify(Array.isArray(valor) ? valor.map((v) => JSON.stringify(v)).sort() : valor ?? null);
  return normal(a) === normal(b);
}

function formatear(clave: string, valor: unknown, directorio: DirectorioDeActores): string {
  if (valor === null || valor === undefined || valor === '') return SIN_VALOR;
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) return valor.length ? valor.map((v) => formatear('', v, directorio)).join(', ') : SIN_VALOR;
  if (typeof valor === 'object') return JSON.stringify(valor);
  const texto = String(valor);
  if (clave === 'publicationStatus') return etiquetaDeEstado(texto);
  if (clave === 'scopeType' || clave === 'adoptionStatus') return humanizarCodigo(texto);
  if (clave === 'userId') return nombreDeActor(texto, directorio);
  const fecha = FECHA.exec(texto);
  return fecha ? `${fecha[3]}/${fecha[2]}/${fecha[1]}${fecha[4] ? ` ${fecha[4]}` : ''}` : texto;
}

/** De una lista que cambió se muestra solo lo que se quitó o se agregó: un rol puede tener decenas de permisos. */
function formatearLista(propia: unknown[], otra: unknown, signo: 'Quitados' | 'Agregados'): string {
  const resto = new Set(Array.isArray(otra) ? otra : []);
  const exclusivos = propia.filter((v) => !resto.has(v));
  return exclusivos.length ? `${propia.length} en total. ${signo}: ${exclusivos.join(', ')}` : `${propia.length} en total`;
}

/** Los datos del evento: si guardó el antes y el después, solo lo que cambió; si guardó un lado, ese lado entero. */
export function cambiosDeAuditoria(
  antes: DatosAuditados | null, despues: DatosAuditados | null, directorio: DirectorioDeActores,
): CambiosAuditados {
  const comparado = !!antes && !!despues;
  const claves = [...new Set([...Object.keys(antes ?? {}), ...Object.keys(despues ?? {})])]
    .filter((clave) => !OMITIDOS.has(clave) && !(comparado && esIgual(antes[clave], despues[clave])))
    .sort((a, b) => posicion(a) - posicion(b));

  const lado = (datos: DatosAuditados | null, otro: DatosAuditados | null, signo: 'Quitados' | 'Agregados'): CampoAuditado[] =>
    (datos ? claves : []).map((clave) => {
      const valor = datos![clave];
      return {
        clave,
        etiqueta: ETIQUETAS[clave] ?? humanizarCodigo(clave),
        valor: comparado && Array.isArray(valor) ? formatearLista(valor, otro![clave], signo) : formatear(clave, valor, directorio),
      };
    });

  return {
    tipo: comparado ? 'comparado' : 'unico',
    antes: lado(antes, despues, 'Quitados'),
    despues: lado(despues, antes, 'Agregados'),
  };
}
