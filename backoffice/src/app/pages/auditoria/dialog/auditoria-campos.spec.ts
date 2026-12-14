import { DirectorioDeActores } from '../auditoria-textos';
import { CampoAuditado, cambiosDeAuditoria } from './auditoria-campos';

const DIRECTORIO: DirectorioDeActores = { tipo: 'ok', valor: [{ id: 'u-1', email: 'ana@misiones.gov.ar' }] };
const pares = (campos: CampoAuditado[]): string[] => campos.map((c) => `${c.etiqueta}: ${c.valor}`);

describe('cambiosDeAuditoria', () => {
  it('con los dos lados muestra solo lo que cambió, con etiquetas y valores legibles', () => {
    const ficha = { id: 'f-1', slug: 'carnet', costs: null, active: true, publicationStatus: 'EN_REVISION', currentVersionNumber: 2 };
    const cambios = cambiosDeAuditoria(
      ficha, { ...ficha, publicationStatus: 'RECHAZADO', rejectionReason: 'Falta la URL', currentVersionNumber: 3 }, DIRECTORIO,
    );
    expect(cambios.tipo).toBe('comparado');
    expect(pares(cambios.antes)).toEqual(['Estado: En revisión', 'Motivo del rechazo: —', 'Versión: 2']);
    expect(pares(cambios.despues)).toEqual(['Estado: Rechazado', 'Motivo del rechazo: Falta la URL', 'Versión: 3']);
  });

  it('una lista en otro orden no es un cambio; si cambió, muestra lo quitado y lo agregado', () => {
    expect(cambiosDeAuditoria({ permissionIds: ['a', 'b'] }, { permissionIds: ['b', 'a'] }, DIRECTORIO).despues).toEqual([]);
    const cambios = cambiosDeAuditoria({ permissionIds: ['a', 'b', 'c'] }, { permissionIds: ['c', 'b', 'd', 'e'] }, DIRECTORIO);
    expect(pares(cambios.antes)).toEqual(['Permisos (ID): 3 en total. Quitados: a']);
    expect(pares(cambios.despues)).toEqual(['Permisos (ID): 4 en total. Agregados: d, e']);
  });

  it('con un solo lado muestra todos sus datos, menos el id, en un orden fijo', () => {
    const cambios = cambiosDeAuditoria(
      null, { id: 'a-1', roleId: 'r-1', userId: 'u-1', effectiveTo: null, effectiveFrom: '2026-12-14' }, DIRECTORIO,
    );
    expect(cambios.tipo).toBe('unico');
    expect(cambios.antes).toEqual([]);
    expect(pares(cambios.despues)).toEqual([
      'Usuario: ana@misiones.gov.ar', 'Vigente desde: 14/12/2026', 'Vigente hasta: —', 'Rol (ID): r-1',
    ]);
  });

  it('una clave que no conoce queda legible, y un objeto no rompe', () => {
    const cambios = cambiosDeAuditoria({ someNewField: { a: 1 }, active: false }, null, DIRECTORIO);
    expect(pares(cambios.antes)).toEqual(['Activo: No', 'Some new field: {"a":1}']);
  });

  it('sin datos, o sin diferencias, no hay campos', () => {
    expect(cambiosDeAuditoria(null, null, DIRECTORIO)).toEqual({ tipo: 'unico', antes: [], despues: [] });
    expect(cambiosDeAuditoria({ active: true }, { active: true }, DIRECTORIO)).toEqual({ tipo: 'comparado', antes: [], despues: [] });
  });
});
