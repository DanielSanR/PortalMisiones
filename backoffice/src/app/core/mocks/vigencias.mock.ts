import { finDelDia, inicioDelDia } from '../utils/fecha.utils';

/**
 * Lo que los mocks de trámites necesitan saber de la vigencia de las asignaciones y de las adopciones para responder como el
 * backend (`c47c980`), sin conocerse entre ellos. Solo lo usan los `MockDataSource`:
 * - Plantillas: con alcance de organismo, solo las que tienen una asignación vigente.
 * - Adopciones: guardar exige que rija la asignación que resuelve el backend (`resolverAsignacion`). Publican acá su vigencia.
 * - Fichas: crear, editar y publicar exigen la adopción vigente.
 * - Asignaciones: las guarda acá (`guardarAsignacion`), sabe cuáles están adoptadas y, al adoptar o revocar, opera sobre el mock
 *   de adopciones (`conectarAdopciones`).
 */
interface Vigencia {
  desde: Date;
  hasta: Date | null;
}

export interface AsignacionRegistrada extends Vigencia {
  id: string;
  plantillaId: string;
  organismoId: string;
  activa: boolean;
}

export interface AdopcionRegistrada extends Vigencia {
  id: string;
  asignacionId: string;
  habilitada: boolean;
}

/** Lo que el mock de asignaciones le pide al de adopciones. */
export interface PuertoDeAdopciones {
  /** Crea la adopción habilitada de la asignación, con sus mismas fechas, y devuelve su id. */
  adoptar(asignacion: AsignacionRegistrada): string;
  /** Deshabilita las adopciones habilitadas de la asignación y despublica sus fichas. `false`: no se pudo (`4077`) y no cambió nada. */
  deshabilitarDe(asignacionId: string): boolean;
}

/** Día a `n` días de hoy, en el borde indicado (la semilla no envejece). */
export function diaRelativo(n: number, borde: 'inicio' | 'fin'): Date {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + n);
  return borde === 'inicio' ? inicioDelDia(fecha) : finDelDia(fecha);
}

/**
 * Una por cada adopción de la semilla (`op-N` → `asig-N`): `asig-4` venció y `asig-5` está revocada. `asig-6` es la que sigue a
 * `asig-2`: todavía no empezó y nadie la adoptó.
 */
const semilla = (): AsignacionRegistrada[] => [
  { id: 'asig-1', plantillaId: 'pt-1', organismoId: 'org-2', activa: true, desde: diaRelativo(-120, 'inicio'), hasta: null },
  { id: 'asig-2', plantillaId: 'pt-3', organismoId: 'org-1', activa: true, desde: diaRelativo(-30, 'inicio'), hasta: diaRelativo(300, 'fin') },
  { id: 'asig-3', plantillaId: 'pt-2', organismoId: 'org-1', activa: true, desde: diaRelativo(-10, 'inicio'), hasta: null },
  { id: 'asig-4', plantillaId: 'pt-1', organismoId: 'org-3', activa: true, desde: diaRelativo(-500, 'inicio'), hasta: diaRelativo(-30, 'fin') },
  { id: 'asig-5', plantillaId: 'pt-2', organismoId: 'org-3', activa: false, desde: diaRelativo(-60, 'inicio'), hasta: null },
  { id: 'asig-6', plantillaId: 'pt-3', organismoId: 'org-1', activa: true, desde: diaRelativo(301, 'inicio'), hasta: null },
];

let asignaciones: readonly AsignacionRegistrada[] = semilla();

/** Todas, también las inactivas: lo que ve una cuenta de alcance global. */
export function todasLasAsignaciones(): readonly AsignacionRegistrada[] {
  return asignaciones;
}

/** Alta o reemplazo, por id. */
export function guardarAsignacion(asignacion: AsignacionRegistrada): void {
  asignaciones = asignaciones.some((a) => a.id === asignacion.id)
    ? asignaciones.map((a) => (a.id === asignacion.id ? asignacion : a))
    : [...asignaciones, asignacion];
}

/** Vuelve a la semilla: para los specs que escriben (el estado es del módulo). */
export function reiniciarAsignaciones(): void {
  asignaciones = semilla();
}

export const rige = ({ desde, hasta }: Vigencia): boolean => {
  const ahora = Date.now();
  return desde.getTime() <= ahora && (!hasta || hasta.getTime() > ahora);
};

/** Las asignaciones activas y en fecha de un organismo: lo único que su gente puede ver. */
export function asignacionesVigentesDe(organismoId: string): AsignacionRegistrada[] {
  return asignaciones.filter((a) => a.organismoId === organismoId && a.activa && rige(a));
}

/**
 * `OrganismProcedureService.resolveAssignment`: la pedida por id (activa o no) o, sin id, la ACTIVA de esa plantilla y organismo
 * con el inicio más reciente. Recién después se mira que coincida y que rija hoy: si no, `null` (el backend da 404), aunque haya
 * otra vigente.
 */
export function resolverAsignacion(plantillaId: string, organismoId: string, id?: string): AsignacionRegistrada | null {
  const suya = (a: AsignacionRegistrada): boolean => a.plantillaId === plantillaId && a.organismoId === organismoId;
  const elegida = id
    ? asignaciones.find((a) => a.id === id)
    : asignaciones.filter((a) => a.activa && suya(a)).sort((a, b) => b.desde.getTime() - a.desde.getTime())[0];
  return elegida && suya(elegida) && elegida.activa && rige(elegida) ? elegida : null;
}

let adopciones: readonly AdopcionRegistrada[] = [];

/** Reemplaza lo registrado por el estado actual de todas las adopciones del mock. */
export function registrarAdopciones(actuales: readonly AdopcionRegistrada[]): void {
  adopciones = [...actuales];
}

/** `false` también si la adopción no está registrada: no se sabe nada de ella y no se la rechaza. */
export function esAdopcionNoVigente(id: string): boolean {
  return adopciones.some((a) => a.id === id && !(a.habilitada && rige(a)));
}

/** La adopción habilitada de la asignación (a lo sumo una), o `null`. */
export function adopcionHabilitadaDe(asignacionId: string): AdopcionRegistrada | null {
  return adopciones.find((a) => a.asignacionId === asignacionId && a.habilitada) ?? null;
}

let puerto: PuertoDeAdopciones | null = null;

/** Lo llama el mock de adopciones al crearse; el último gana (en los specs hay uno por caso). */
export function conectarAdopciones(actual: PuertoDeAdopciones): void {
  puerto = actual;
}

/** El mock de adopciones. Existe siempre que se use el de asignaciones: su facade inyecta los dos repositorios. */
export function puertoDeAdopciones(): PuertoDeAdopciones {
  if (!puerto) throw new Error('El mock de asignaciones necesita el de adopciones (conectarAdopciones).');
  return puerto;
}
