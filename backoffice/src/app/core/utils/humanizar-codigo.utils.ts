/**
 * `SOME_NEW_TYPE` o `someNewType` → "Some new type": último recurso para un código del backend que el front no conoce.
 * `siVacio` es lo que se muestra cuando no hay código.
 */
export function humanizarCodigo(codigo: string, siVacio = 'Sin dato'): string {
  const texto = codigo.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return texto ? texto[0].toUpperCase() + texto.slice(1) : siVacio;
}
