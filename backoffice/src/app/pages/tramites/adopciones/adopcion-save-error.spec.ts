import { aplicarErrorDeGuardado } from '@core/utils/save-error.utils';
import { CONFLICTOS_ADOPCION, FALLBACK_ADOPCION } from './adopcion-save-error';

/** 404 `4073` real del backend (`messages.properties`) para una entidad. */
const noExiste = (etiqueta: string): unknown => ({
  status: 404, error: { code: 4073, message: `El objeto ${etiqueta} con el identificador 3f2c8a10-0000-4000-8000-000000000001 no existe.` },
});
const texto = (err: unknown): string => aplicarErrorDeGuardado(err, undefined, CONFLICTOS_ADOPCION, FALLBACK_ADOPCION);

describe('errores al guardar un trámite del organismo: el 4073 según lo que falta', () => {
  it('sin asignación vigente manda a ajustar la de este trámite, sin afirmar la causa ni que haya otra', () => {
    const asignacion = texto(noExiste('ProcedureTemplateAssignment'));
    expect(asignacion).toContain('puede que haya vencido, que la hayan revocado o que todavía no haya empezado');
    expect(asignacion).toContain('asignación de la plantilla con la que se adoptó este trámite');
    expect(asignacion).toContain('Primero ajustá esa asignación');
    expect(asignacion).toContain('si el organismo tiene una asignación nueva de la plantilla, que la adopte');
  });

  it('el trámite, la plantilla y el organismo tienen su propio texto y no hablan de la asignación', () => {
    const otros = [
      [noExiste('OrganismProcedure'), 'Este trámite del organismo ya no existe'],
      [noExiste('ProcedureTemplate'), 'La plantilla provincial está desactivada o ya no existe'],
      [noExiste('Organism'), 'El organismo está desactivado o ya no existe'],
    ] as const;
    for (const [err, esperado] of otros) {
      expect(texto(err)).toContain(esperado);
      expect(texto(err)).not.toContain('asignación');
    }
  });

  it('si no se sabe qué falta, no lo afirma; y el mensaje del backend no se muestra nunca', () => {
    expect(texto({ status: 404, error: { code: 4073, message: 'crudo' } })).toContain('puede ser la plantilla, el organismo o la asignación con la que se adoptó');
    for (const etiqueta of ['ProcedureTemplateAssignment', 'OrganismProcedure', 'ProcedureTemplate', 'Organism', 'OtraCosa']) {
      expect(texto(noExiste(etiqueta))).not.toContain('3f2c8a10');
    }
  });
});
