import { HttpErrorResponse } from '@angular/common/http';
import { API_CODES } from '@core/constants/api-codes.constants';
import { OpinionYaModeradaError } from '@features/feedback';
import {
  TEXTO_OPINION_INEXISTENTE, TEXTO_OPINION_YA_MODERADA, errorDeModerar, esOpinionDesactualizada,
} from './feedback-accion-error';

const http = (status: number, code: number): HttpErrorResponse =>
  new HttpErrorResponse({ status, error: { code, message: 'El objeto Feedback con el identificador x no existe.' } });

describe('errorDeModerar', () => {
  it('ya moderada e inexistente tienen su texto, nunca el del backend, y la opinión sale de la lista', () => {
    const inexistente = http(404, API_CODES.ENTITY_NOT_FOUND);
    expect(errorDeModerar(new OpinionYaModeradaError())).toBe(TEXTO_OPINION_YA_MODERADA);
    expect(errorDeModerar(inexistente)).toBe(TEXTO_OPINION_INEXISTENTE);
    expect(esOpinionDesactualizada(new OpinionYaModeradaError())).toBeTrue();
    expect(esOpinionDesactualizada(inexistente)).toBeTrue();
  });

  it('un error no previsto usa el texto compartido y la opinión sigue: se puede reintentar', () => {
    for (const err of [http(500, 5000), new Error('red'), null]) {
      expect(errorDeModerar(err)).toBeNull();
      expect(esOpinionDesactualizada(err)).toBeFalse();
    }
  });
});
