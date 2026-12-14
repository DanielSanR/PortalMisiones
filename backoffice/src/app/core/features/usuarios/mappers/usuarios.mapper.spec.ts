import { UserRole } from '@core/enums/user-role.enum';
import { UserResponseDTO, UserRoleSummary } from '../models/usuario.dto';
import { toUsuarioVM } from './usuarios.mapper';

/** Rol como llega en `GET /api/user` (`cd1c702`): código sin prefijo y `scopeType` en mayúsculas. */
const rol = (code: string, description: string | null = null): UserRoleSummary =>
  ({ id: `r-${code}`, code, description, scopeType: 'ORGANISMO', assignableByOrgAdmin: true, permissions: [] });

const dto = (extra: Partial<UserResponseDTO>): UserResponseDTO =>
  ({ id: 'u-1', email: 'ana@misiones.gob.ar', accountActive: true, ...extra }) as UserResponseDTO;

describe('toUsuarioVM · rol', () => {
  it('reconoce el código con y sin prefijo `ROLE_`', () => {
    expect(toUsuarioVM(dto({ role: rol('AGENT') })).rol).toBe(UserRole.AGENT);
    expect(toUsuarioVM(dto({ role: rol('ROLE_ADMIN_BACKOFFICE') })).rol).toBe(UserRole.ADMIN_BACKOFFICE);
  });

  it('`role` manda; sin él usa la primera asignación vigente', () => {
    expect(toUsuarioVM(dto({ role: rol('MANAGER'), activeAssignments: [rol('AGENT')] })).rol).toBe(UserRole.MANAGER);
    expect(toUsuarioVM(dto({ role: null, activeAssignments: [rol('AGENT')] })).rol).toBe(UserRole.AGENT);
  });

  it('un rol creado desde Roles va aparte, con su descripción o su código', () => {
    const vm = toUsuarioVM(dto({ role: rol('ROLE_MESA', 'Mesa de entradas') }));
    expect(vm.rol).toBeNull();
    expect(vm.rolPropio).toEqual({ codigo: 'MESA', nombre: 'Mesa de entradas' });
    expect(toUsuarioVM(dto({ role: rol('MESA') })).rolPropio).toEqual({ codigo: 'MESA', nombre: 'MESA' });
  });

  it('sin rol ni asignaciones no inventa uno', () => {
    for (const extra of [{}, { role: null, activeAssignments: null }, { role: null, activeAssignments: [] }]) {
      const vm = toUsuarioVM(dto(extra as Partial<UserResponseDTO>));
      expect(vm.rol).toBeNull();
      expect(vm.rolPropio).toBeNull();
    }
  });
});
