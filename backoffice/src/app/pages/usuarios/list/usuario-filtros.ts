import { ROLE_TO_SPANISH } from '@core/enums/user-role.enum';
import { UsuarioVM } from '@features/usuarios';
import { FiltroActivo } from '@shared/components/active-filters/active-filters.component';
import { ActivoFiltro } from '@shared/utils/list-filter.utils';

/** Nombre del rol para la búsqueda, el orden y el filtro; `''` si no se conoce. */
export function nombreDeRol(usuario: Pick<UsuarioVM, 'rol' | 'rolPropio'>): string {
  return usuario.rol ? ROLE_TO_SPANISH[usuario.rol] : usuario.rolPropio?.nombre ?? '';
}

/** Código del rol, canónico o propio: el valor del filtro. `''` si no se conoce. */
export function codigoDeRol(usuario: Pick<UsuarioVM, 'rol' | 'rolPropio'>): string {
  return usuario.rol ?? usuario.rolPropio?.codigo ?? '';
}

/** Opción del filtro por rol. */
export interface OpcionDeRol {
  codigo: string;
  nombre: string;
}

/** Roles que tiene al menos un usuario de la lista, sin repetir y ordenados por nombre. */
export function rolesDeFiltro(usuarios: UsuarioVM[]): OpcionDeRol[] {
  const roles = new Map(usuarios.filter(codigoDeRol).map((u) => [codigoDeRol(u), nombreDeRol(u)]));
  return [...roles]
    .map(([codigo, nombre]) => ({ codigo, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR', { sensitivity: 'base' }));
}

/** Filtros propios de la lista, con los roles de los que sale el nombre del chip. */
export interface FiltrosDeUsuarios {
  cuenta: ActivoFiltro;
  /** Código del rol; `''` = todos. */
  rol: string;
  roles: OpcionDeRol[];
}

export function conRol(usuarios: UsuarioVM[], rol: string): UsuarioVM[] {
  return rol ? usuarios.filter((u) => codigoDeRol(u) === rol) : usuarios;
}

/** Chips de los filtros aplicados. */
export function filtrosActivos({ cuenta, rol, roles }: FiltrosDeUsuarios): FiltroActivo[] {
  return [
    ...(cuenta === 'todos' ? [] : [{ clave: 'estado', etiqueta: `Cuenta: ${cuenta === 'activos' ? 'Activas' : 'Inactivas'}` }]),
    ...(rol ? [{ clave: 'rol', etiqueta: `Rol: ${roles.find((r) => r.codigo === rol)?.nombre ?? rol}` }] : []),
  ];
}
