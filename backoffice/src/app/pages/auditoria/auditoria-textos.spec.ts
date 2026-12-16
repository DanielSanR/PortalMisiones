import { EventoDeAuditoriaVM } from '@features/auditoria';
import { DirectorioDeActores, nombreDeAccion, nombreDeActor, nombreDeRegistro, nombreDeTipo } from './auditoria-textos';

const DIRECTORIO: DirectorioDeActores = { tipo: 'ok', valor: [{ id: 'u-1', email: 'ana@misiones.gov.ar' }] };

const evento = (cambios: Partial<EventoDeAuditoriaVM>): EventoDeAuditoriaVM => ({
  id: 'e-1', tipo: 'USER', entidadId: 'x-1', accion: 'CREATE', actorId: 'u-1', antes: null, despues: null, fecha: null, ...cambios,
});

describe('auditoria-textos', () => {
  it('nombra en español los tipos y acciones del backend', () => {
    expect(nombreDeTipo('ORGANISM_PROCEDURE_LOCATION')).toBe('Ficha por localidad');
    expect(nombreDeTipo('PROCEDURE_TEMPLATE_ASSIGNMENT')).toBe('Asignación de plantilla');
    expect(nombreDeAccion('STATUS_CHANGE')).toBe('Cambio de estado');
  });

  it('un código que no conoce queda legible en vez de romper', () => {
    expect(nombreDeTipo('ATTENTION_POINT')).toBe('Attention point');
    expect(nombreDeAccion('')).toBe('Sin dato');
  });

  it('el autor: su email, que se está buscando, que no se pudo resolver o que no había sesión', () => {
    expect(nombreDeActor('u-1', DIRECTORIO)).toBe('ana@misiones.gov.ar');
    expect(nombreDeActor('u-1', { tipo: 'cargando' })).toBe('Buscando usuario…');
    expect(nombreDeActor('u-1', { tipo: 'error' })).toBe('Usuario no disponible');
    expect(nombreDeActor('u-2', DIRECTORIO)).toBe('Usuario no disponible');
    expect(nombreDeActor(null, DIRECTORIO)).toBe('Sin sesión iniciada');
  });

  it('el registro se reconoce por su dato más claro, con los datos que haya', () => {
    expect(nombreDeRegistro(evento({ despues: { titleBase: 'Obtener el carnet', slugBase: 'carnet' } }), DIRECTORIO)).toBe('Obtener el carnet');
    expect(nombreDeRegistro(evento({ antes: { code: 'REVISOR' } }), DIRECTORIO)).toBe('REVISOR');
    expect(nombreDeRegistro(evento({ despues: { userId: 'u-1', roleId: 'r-1' } }), DIRECTORIO)).toBe('ana@misiones.gov.ar');
    expect(nombreDeRegistro(evento({ despues: { algo: 1 } }), DIRECTORIO)).toBeNull();
    expect(nombreDeRegistro(evento({}), DIRECTORIO)).toBeNull();
  });
});
