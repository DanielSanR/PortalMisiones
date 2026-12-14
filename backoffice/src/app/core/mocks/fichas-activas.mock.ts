import { ReplaySubject } from 'rxjs';

/**
 * Lo que los mocks de trámites necesitan saber uno del otro para responder como el backend, sin conocerse. Solo lo usan
 * los `MockDataSource`:
 * - Puntos de atención: rechaza los de una ficha inactiva (409 `4077`). El mock de fichas publica acá su estado.
 * - Adopciones: deshabilitar una despublica sus fichas publicadas, y falla (409 `4077`) si alguna está inactiva. El mock
 *   de adopciones consulta ese estado y avisa la baja; el de fichas la aplica.
 */
export interface FichaRegistrada {
  id: string;
  activa: boolean;
  adopcionId?: string;
  publicada?: boolean;
}

let registradas: readonly FichaRegistrada[] = [];

/** Reemplaza lo registrado por el estado actual de todas las fichas del mock. */
export function registrarFichas(fichas: readonly FichaRegistrada[]): void {
  registradas = [...fichas];
}

/** `false` también si la ficha no está registrada: no se sabe nada de ella y no se la rechaza. */
export function esFichaInactiva(id: string): boolean {
  return registradas.some((f) => f.id === id && !f.activa);
}

/** ¿La adopción tiene una ficha publicada pero inactiva? El backend no la puede despublicar y no deshabilita nada. */
export function tieneFichaPublicadaInactiva(adopcionId: string): boolean {
  return registradas.some((f) => f.adopcionId === adopcionId && !!f.publicada && !f.activa);
}

const bajas$ = new ReplaySubject<string>();

/** Ids de las adopciones deshabilitadas con `DELETE`. Repite las anteriores: el mock de fichas se crea recién al usarse. */
export const adopcionesDeshabilitadas$ = bajas$.asObservable();

export function avisarAdopcionDeshabilitada(adopcionId: string): void {
  bajas$.next(adopcionId);
}
