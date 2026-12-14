import { EstadoFicha } from '../models/ficha-local.vm';
import { AccionWorkflow, accionesDisponibles, transicionPermitida } from './workflow';

const TODOS = (): boolean => true;
const con = (...permisos: string[]) => (p: string): boolean => permisos.includes(p);

describe('workflow de fichas', () => {
  describe('accionesDisponibles (tabla de §4.2)', () => {
    const casos: [EstadoFicha, AccionWorkflow[]][] = [
      ['BORRADOR', ['enviar-a-revision']],
      ['EN_REVISION', ['publicar', 'rechazar']],
      ['RECHAZADO', ['enviar-a-revision']],
      ['PUBLICADO', ['despublicar']],
      ['DESPUBLICADO', []],
    ];

    for (const [estado, acciones] of casos) {
      it(`${estado} ofrece [${acciones.join(', ')}] con todos los permisos`, () => {
        expect(accionesDisponibles(estado, TODOS)).toEqual(acciones);
      });
    }

    it('un estado que el front no conoce no rompe: no ofrece acciones', () => {
      expect(accionesDisponibles('EN_OBSERVACION' as EstadoFicha, TODOS)).toEqual([]);
      expect(transicionPermitida('EN_OBSERVACION' as EstadoFicha, 'PUBLICADO')).toBeFalse();
    });

    it('enviar a revisión exige UPDATE_VARIANT; publicar, rechazar y despublicar, PUBLISH_VARIANT', () => {
      const agente = con('UPDATE_VARIANT');
      expect(accionesDisponibles('BORRADOR', agente)).toEqual(['enviar-a-revision']);
      expect(accionesDisponibles('EN_REVISION', agente)).toEqual([]);
      expect(accionesDisponibles('PUBLICADO', agente)).toEqual([]);
      expect(accionesDisponibles('RECHAZADO', agente)).toEqual(['enviar-a-revision']);

      const publicador = con('PUBLISH_VARIANT');
      expect(accionesDisponibles('BORRADOR', publicador)).toEqual([]);
      expect(accionesDisponibles('EN_REVISION', publicador)).toEqual(['publicar', 'rechazar']);
      expect(accionesDisponibles('RECHAZADO', publicador)).toEqual([]);
      expect(accionesDisponibles('PUBLICADO', publicador)).toEqual(['despublicar']);
    });

    it('sin permisos (MANAGER) no ofrece nada', () => {
      for (const estado of ['BORRADOR', 'EN_REVISION', 'RECHAZADO', 'PUBLICADO', 'DESPUBLICADO'] as EstadoFicha[]) {
        expect(accionesDisponibles(estado, con('READ_VARIANT'))).toEqual([]);
      }
    });

    it('una ficha desactivada no ofrece workflow', () => {
      expect(accionesDisponibles('BORRADOR', TODOS, { activa: false })).toEqual([]);
      expect(accionesDisponibles('PUBLICADO', TODOS, { activa: false })).toEqual([]);
    });

    it('"Enviar y publicar" solo con la política encendida y los dos permisos (P-3)', () => {
      expect(accionesDisponibles('BORRADOR', TODOS, { permitirEnviarYPublicar: false })).toEqual(['enviar-a-revision']);
      expect(accionesDisponibles('BORRADOR', TODOS, { permitirEnviarYPublicar: true }))
        .toEqual(['enviar-a-revision', 'enviar-y-publicar']);
      expect(accionesDisponibles('BORRADOR', con('UPDATE_VARIANT'), { permitirEnviarYPublicar: true }))
        .toEqual(['enviar-a-revision']);
      expect(accionesDisponibles('EN_REVISION', TODOS, { permitirEnviarYPublicar: true })).toEqual(['publicar', 'rechazar']);
    });
  });

  describe('transicionPermitida (isAllowedTransition del backend)', () => {
    it('acepta solo las del contrato; DESPUBLICADO es final', () => {
      const estados: EstadoFicha[] = ['BORRADOR', 'EN_REVISION', 'RECHAZADO', 'PUBLICADO', 'DESPUBLICADO'];
      const permitidas = estados.flatMap((desde) =>
        estados.filter((hasta) => transicionPermitida(desde, hasta)).map((hasta) => `${desde} → ${hasta}`));
      expect(permitidas).toEqual([
        'BORRADOR → EN_REVISION',
        'EN_REVISION → RECHAZADO', 'EN_REVISION → PUBLICADO',
        'RECHAZADO → EN_REVISION',
        'PUBLICADO → DESPUBLICADO',
      ]);
    });
  });
});
