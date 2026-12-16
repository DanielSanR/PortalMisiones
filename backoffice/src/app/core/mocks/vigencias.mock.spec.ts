import { resolverAsignacion } from './vigencias.mock';

/** Mismo orden que `OrganismProcedureService.resolveAssignment` (`c47c980`). */
describe('resolverAsignacion', () => {
  it('con id usa esa, si rige y es de esa plantilla y organismo', () => {
    expect(resolverAsignacion('pt-3', 'org-1', 'asig-2')?.id).toBe('asig-2');
    expect(resolverAsignacion('pt-1', 'org-2', 'asig-2')).toBeNull();
    expect(resolverAsignacion('pt-1', 'org-3', 'asig-4')).withContext('vencida').toBeNull();
    expect(resolverAsignacion('pt-2', 'org-3', 'asig-5')).withContext('revocada').toBeNull();
  });

  it('sin id toma la de inicio más reciente y después mira si rige: una futura tapa a la vigente', () => {
    expect(resolverAsignacion('pt-1', 'org-2')?.id).toBe('asig-1');
    expect(resolverAsignacion('pt-3', 'org-1')).toBeNull();
  });
});
