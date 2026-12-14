import { UserRole } from '@core/enums/user-role.enum';
import { UsuarioVM } from '@features/usuarios';
import { codigoDeRol, conRol, filtrosActivos, nombreDeRol, rolesDeFiltro } from './usuario-filtros';

const usuario = (id: string, rol: UserRole | null, rolPropio: UsuarioVM['rolPropio'] = null): UsuarioVM => ({
  id, rol, rolPropio, nombre: '', apellido: '', email: `${id}@misiones.gob.ar`, organismoId: null, activo: true,
});
const AGENTE = usuario('a', UserRole.AGENT);
const OTRO_AGENTE = usuario('b', UserRole.AGENT);
const SUPER = usuario('c', UserRole.SUPERADMIN);
const PROPIO = usuario('d', null, { codigo: 'MESA', nombre: 'Mesa de entradas' });
const SIN_ROL = usuario('e', null);
const TODOS = [SUPER, AGENTE, PROPIO, OTRO_AGENTE, SIN_ROL];

describe('usuario-filtros', () => {
  it('nombra el rol canónico en español y el propio por su descripción; sin dato, vacío', () => {
    expect(TODOS.map(nombreDeRol)).toEqual(['Super Administrador', 'Operador', 'Mesa de entradas', 'Operador', '']);
    expect(codigoDeRol(PROPIO)).toBe('MESA');
    expect(codigoDeRol(SIN_ROL)).toBe('');
  });

  it('ofrece cada rol presente una sola vez, por nombre, sin los usuarios sin rol', () => {
    expect(rolesDeFiltro(TODOS).map((r) => r.nombre)).toEqual(['Mesa de entradas', 'Operador', 'Super Administrador']);
  });

  it('filtra por código, también un rol propio; sin rol elegido no filtra', () => {
    expect(conRol(TODOS, codigoDeRol(AGENTE)).map((u) => u.id)).toEqual(['a', 'b']);
    expect(conRol(TODOS, 'MESA').map((u) => u.id)).toEqual(['d']);
    expect(conRol(TODOS, '')).toBe(TODOS);
  });

  it('cada filtro aplicado tiene su chip', () => {
    const roles = rolesDeFiltro(TODOS);
    expect(filtrosActivos({ cuenta: 'todos', rol: '', roles })).toEqual([]);
    expect(filtrosActivos({ cuenta: 'activos', rol: 'MESA', roles }).map((f) => f.etiqueta))
      .toEqual(['Cuenta: Activas', 'Rol: Mesa de entradas']);
  });
});
