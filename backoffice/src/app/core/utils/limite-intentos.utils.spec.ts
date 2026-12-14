import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { textoLimiteDeIntentos } from './limite-intentos.utils';

describe('textoLimiteDeIntentos', () => {
  const limite = (retryAfter?: string): HttpErrorResponse => new HttpErrorResponse({
    status: 429,
    headers: retryAfter === undefined ? undefined : new HttpHeaders({ 'Retry-After': retryAfter }),
    error: { code: 429, message: 'Too many requests. Try again later.', details: 'Rate limit exceeded' },
  });
  const PREFIJO = 'Hubo demasiados intentos seguidos. ';

  it('dice cuánto esperar según `Retry-After`, en segundos o en minutos redondeados para arriba', () => {
    const casos: [string, string][] = [
      ['1', 'Esperá 1 segundo y volvé a intentar.'],
      ['42', 'Esperá 42 segundos y volvé a intentar.'],
      ['60', 'Esperá 1 minuto y volvé a intentar.'],
      ['61', 'Esperá 2 minutos y volvé a intentar.'],
    ];
    casos.forEach(([valor, texto]) => expect(textoLimiteDeIntentos(limite(valor))).toBe(PREFIJO + texto));
  });

  it('sin el header, o con un valor que no sirve, no inventa un tiempo', () => {
    [undefined, '', '0', '-5', '1.5', 'Wed, 21 Oct 2026 07:28:00 GMT', '999999'].forEach((valor) =>
      expect(textoLimiteDeIntentos(limite(valor))).toBe(`${PREFIJO}Esperá unos minutos y volvé a intentar.`));
  });

  it('otro error no es un límite de intentos', () => {
    expect(textoLimiteDeIntentos(new HttpErrorResponse({ status: 401 }))).toBeNull();
    expect(textoLimiteDeIntentos(new Error('x'))).toBeNull();
    expect(textoLimiteDeIntentos(null)).toBeNull();
  });

  it('un 429 sin headers (error armado a mano) no rompe', () => {
    expect(textoLimiteDeIntentos({ status: 429 })).toContain('Esperá unos minutos');
  });
});
