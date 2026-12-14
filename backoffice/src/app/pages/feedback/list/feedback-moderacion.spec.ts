import { EstadoDeNombres, OpinionVM } from '@features/feedback';
import { avisoDeNombres, citaDe, confirmacionDeModerar, datosDe } from './feedback-moderacion';

const opinion = (cambios: Partial<OpinionVM> = {}): OpinionVM => ({
  id: 'fb-1', fichaId: 'fl-1', organismoId: 'org-1', esUtil: true, comentario: 'Muy claro', estado: 'PENDING',
  recibida: null, revisada: null, tramiteTitulo: null, fichaSlug: null, localidadNombre: null, organismoNombre: null, ...cambios,
});

describe('citaDe', () => {
  it('el comentario en un renglón y recortado; sin comentario, la valoración', () => {
    expect(citaDe(opinion({ comentario: 'Una\n\n  dos' }))).toBe('«Una dos»');
    expect(citaDe(opinion({ comentario: 'x'.repeat(2000) }))).toBe(`«${'x'.repeat(120)}…»`);
    expect(citaDe(opinion({ comentario: null }))).toBe('«Útil», sin comentario');
    expect(citaDe(opinion({ comentario: null, esUtil: false }))).toBe('«No útil», sin comentario');
  });
});

describe('datosDe', () => {
  it('el trámite (o la URL de su ficha) y cuándo llegó; lo que no se sabe, no se nombra', () => {
    const recibida = new Date(2026, 11, 14, 9, 5);
    expect(datosDe(opinion({ tramiteTitulo: 'Obtener el carnet', recibida }))).toBe(' (Obtener el carnet, 14/12/2026 09:05)');
    expect(datosDe(opinion({ fichaSlug: 'carnet-posadas', recibida }))).toBe(' (carnet-posadas, 14/12/2026 09:05)');
    expect(datosDe(opinion({ recibida }))).toBe(' (14/12/2026 09:05)');
    expect(datosDe(opinion())).toBe('');
  });
});

describe('confirmacionDeModerar', () => {
  it('dos opiniones sin comentario no se confunden', () => {
    const [una, otra] = [9, 10].map((hora) =>
      confirmacionDeModerar(opinion({ comentario: null, recibida: new Date(2026, 11, 14, hora, 5) }), 'aprobar').message);
    expect(una).toContain('«Útil», sin comentario (14/12/2026 09:05) pasa de');
    expect(una).not.toBe(otra);
  });

  it('aprobar no promete publicar, y dice de dónde a dónde pasa', () => {
    const { title, message, highlight, danger } = confirmacionDeModerar(opinion({ estado: 'REJECTED' }), 'aprobar');
    expect(title).toBe('¿Aprobar la opinión?');
    expect(message).toContain('«Muy claro» pasa de «Rechazadas» a «Aprobadas»');
    expect(message).toContain('no la publica');
    expect(message).toContain(highlight!);
    expect(danger).toBeFalse();
  });

  it('rechazar no promete borrar ni descontar', () => {
    const { message, danger } = confirmacionDeModerar(opinion(), 'rechazar');
    expect(message).toContain('pasa de «Pendientes» a «Rechazadas»');
    expect(message).toContain('No se borra y sigue contando en la satisfacción');
    expect(danger).toBeTrue();
  });
});

describe('avisoDeNombres', () => {
  const aviso = (fichas: EstadoDeNombres, organismos: EstadoDeNombres) => avisoDeNombres({ fichas, organismos, opcionesDeOrganismo: [] });

  it('nada que avisar si no respondió o si están todos', () => {
    expect(avisoDeNombres(null)).toBeNull();
    expect(aviso('ok', 'ok')).toBeNull();
  });

  it('sin permiso dice qué falta y no ofrece reintentar', () => {
    expect(aviso('sin-permiso', 'sin-permiso')).toEqual({
      texto: 'Con tus permisos no se puede ver de qué trámite habla ni de qué organismo es cada opinión, ni filtrar por organismo. Las podés moderar igual, por lo que dicen.',
      reintentar: false,
    });
    expect(aviso('sin-permiso', 'ok')?.texto).not.toContain('filtrar');
    expect(aviso('ok', 'sin-permiso')?.texto).toContain('de qué organismo es cada opinión, ni filtrar por organismo');
  });

  it('si algo falló, ofrece reintentar', () => {
    expect(aviso('error', 'ok')?.reintentar).toBeTrue();
    expect(aviso('sin-permiso', 'error')?.reintentar).toBeTrue();
  });
});
