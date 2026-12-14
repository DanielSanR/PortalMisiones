import { comienzoDelDiaEnServidor, finDelDiaEnServidor, instanteDelServidor, medianocheDelServidor } from './hora-del-servidor.utils';

describe('hora del servidor (UTC, sin zona)', () => {
  it('lee la hora del backend como UTC, con microsegundos o sin ellos', () => {
    expect(instanteDelServidor('2026-12-14T21:34:04.614362')?.getTime()).toBe(Date.UTC(2026, 11, 14, 21, 34, 4, 614));
    expect(instanteDelServidor('2026-12-15T01:00:00')?.getTime()).toBe(Date.UTC(2026, 11, 15, 1));
  });

  it('las 22 h de Argentina son la 1 del día siguiente en el servidor: se lee el mismo instante', () => {
    expect(instanteDelServidor('2026-12-15T01:00:00')).toEqual(new Date('2026-12-14T22:00:00-03:00'));
  });

  it('si el backend empezara a mandar la zona, la respeta', () => {
    expect(instanteDelServidor('2026-12-14T18:34:00-03:00')?.getTime()).toBe(Date.UTC(2026, 11, 14, 21, 34));
  });

  it('sin fecha, o con una que no se entiende, no inventa ninguna', () => {
    for (const texto of [null, undefined, '', 'ayer']) expect(instanteDelServidor(texto)).toBeNull();
  });

  it('el día de quien mira, de punta a punta, en el reloj del servidor', () => {
    const dia = new Date(2026, 11, 14, 15, 30);
    expect(instanteDelServidor(comienzoDelDiaEnServidor(dia))).toEqual(new Date(2026, 11, 14, 0, 0, 0));
    expect(instanteDelServidor(finDelDiaEnServidor(dia))).toEqual(new Date(2026, 11, 14, 23, 59, 59, 999));
    expect(finDelDiaEnServidor(dia)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:59:59\.999999$/);
  });

  it('la medianoche del servidor cuenta los días en su reloj, no en el de quien mira', () => {
    // Las 22 h del 14 en Argentina ya son el 15 en el servidor.
    expect(medianocheDelServidor(new Date('2026-12-14T22:00:00-03:00'), 0)).toEqual(new Date('2026-12-15T00:00:00Z'));
    expect(medianocheDelServidor(new Date('2026-03-01T12:00:00Z'), 29)).toEqual(new Date('2026-01-31T00:00:00Z'));
  });
});
