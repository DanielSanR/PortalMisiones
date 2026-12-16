import { EMPTY } from 'rxjs';
import { EstadoFicha, FichaLocalVM } from '@features/fichas-locales';
import { ACCIONES_UI, avisoDeDesactivada, ayudaDeEstado, confirmAccion, confirmDesactivar, confirmDespublicarInactiva, motivoDeBloqueo } from './ficha-textos';

const ficha = (cambios: Partial<FichaLocalVM> = {}): FichaLocalVM => ({
  id: 'f-1', slug: 's', estado: 'BORRADOR', activa: true, version: 1,
  adopcionId: 'a-1', localidadId: 'l-1', url: null, requisitos: null, costos: null,
  plantillaId: 'p-1', plantillaTitulo: 'Obtener la licencia', organismoId: 'o-1', organismoNombre: 'Posadas', localidadNombre: 'Posadas',
  ...cambios,
});

describe('textos de la ficha', () => {
  it('publicar se bloquea, con el motivo, si el trámite no está vigente; las demás acciones no', () => {
    const enRevision = { estado: 'EN_REVISION' as EstadoFicha };
    const motivos = { deshabilitada: 'está deshabilitado', programada: 'todavía no empezó a regir', vencida: 'ya venció' } as const;
    for (const [adopcionNoVigente, texto] of Object.entries(motivos)) {
      const f = ficha({ ...enRevision, adopcionNoVigente: adopcionNoVigente as keyof typeof motivos });
      const esperado = `No se puede publicar porque el trámite del organismo ${texto}.`;
      expect(motivoDeBloqueo(f, 'publicar')).toBe(esperado);
      expect(motivoDeBloqueo(f, 'enviar-y-publicar')).toBe(esperado);
      expect(motivoDeBloqueo(f, 'rechazar')).toBeNull();
      expect(motivoDeBloqueo(f, 'enviar-a-revision')).toBeNull();
      expect(motivoDeBloqueo(f, 'despublicar')).toBeNull();
      expect(ayudaDeEstado(f)).toContain(esperado);
    }
    // Vigente, o sin poder saberlo: decide el backend.
    expect(motivoDeBloqueo(ficha({ ...enRevision, adopcionNoVigente: null }), 'publicar')).toBeNull();
    expect(motivoDeBloqueo(ficha(enRevision), 'publicar')).toBeNull();
  });

  it('no existe "Republicar"', () => {
    expect(Object.values(ACCIONES_UI).map((a) => a.label)).not.toContain('Republicar');
  });

  it('despublicar avisa que no hay vuelta atrás y cuál es la salida', () => {
    const mensaje = confirmAccion(ficha({ estado: 'PUBLICADO' }), 'despublicar', () => EMPTY).message;
    expect(mensaje).toContain('no se puede volver a publicar');
    expect(mensaje).toContain('crear otra');
  });

  it('desactivar promete reactivar solo lo que se puede volver a publicar', () => {
    const texto = (estado: EstadoFicha): string => confirmDesactivar(ficha({ estado }), () => EMPTY).message;
    expect(texto('BORRADOR')).toContain('Podés reactivarla');
    expect(texto('PUBLICADO')).toContain('queda despublicada');
    expect(texto('PUBLICADO')).not.toContain('reactivarla');
    expect(texto('DESPUBLICADO')).toContain('La localidad queda libre');
    expect(texto('DESPUBLICADO')).not.toContain('reactivarla');
  });

  it('publicada pero desactivada: ni la ayuda ni la confirmación dicen que se ve en el portal', () => {
    const inactiva = ficha({ estado: 'PUBLICADO', activa: false });
    expect(ayudaDeEstado(inactiva)).toContain('no se ve en el portal. Si ya no se va a ofrecer, despublicala');
    const mensaje = confirmDespublicarInactiva(inactiva, () => EMPTY).message;
    expect(mensaje).toContain('ya no se ve en el portal porque está desactivada');
    expect(mensaje).toContain('no se puede volver a publicar');
  });

  it('la ayuda dice qué sigue en cada estado, incluido uno desconocido', () => {
    expect(ayudaDeEstado(ficha({ estado: 'RECHAZADO' }))).toContain('volvé a enviarla a revisión');
    expect(ayudaDeEstado(ficha({ estado: 'DESPUBLICADO' }))).toContain('desactivá esta ficha y creá otra');
    expect(ayudaDeEstado(ficha({ estado: 'EN_REVISION', activa: false }))).toContain('Mientras esté desactivada');
    expect(ayudaDeEstado(ficha({ estado: 'OTRO' as EstadoFicha }))).toContain('Este estado es nuevo');
  });

  it('el aviso de desactivada ofrece reactivarla solo si sirve', () => {
    expect(avisoDeDesactivada(ficha())).toBe('');
    expect(avisoDeDesactivada(ficha({ activa: false }))).toContain('Para reactivarla');
    expect(avisoDeDesactivada(ficha({ activa: false, estado: 'DESPUBLICADO' }))).not.toContain('Para reactivarla');
  });
});
