/**
 * La opinión ya no está en el estado en que se la trajo: la moderó otra persona, o quien mira en un intento cuya
 * respuesta no llegó (no hay cómo distinguirlo). No se cambió nada. Lo
 * detecta el facade releyendo antes de moderar, porque el backend no lo rechaza: pisa la decisión anterior con un 200.
 */
export class OpinionYaModeradaError extends Error {
  constructor() {
    super('La opinión ya no está en el estado en que se la trajo.');
    this.name = 'OpinionYaModeradaError';
  }
}
