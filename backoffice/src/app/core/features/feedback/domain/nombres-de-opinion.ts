import { EstadoDeNombres, Opinion, OpinionVM } from '../models/feedback.vm';

/** Cómo se nombra una ficha. */
export interface NombreDeFicha {
  titulo: string | null;
  slug: string;
  localidad: string | null;
}

/** Un catálogo leído entero, por id. */
export interface Catalogo<T> {
  estado: EstadoDeNombres;
  mapa: ReadonlyMap<string, T>;
}

interface FichaConIds {
  id: string;
  slug: string;
  adopcionId: string;
  localidadId: string;
}

/**
 * Cruza las fichas con los catálogos de los que sale su nombre. Si alguno falló, el resultado queda en `error`, con lo
 * que sí se pudo resolver. Una adopción deshabilitada o una plantilla desactivada no vienen en sus listados: esa ficha
 * queda sin título y se la reconoce por su slug.
 */
export function nombresDeFichas(
  fichas: Catalogo<FichaConIds>,
  adopciones: Catalogo<{ plantillaId: string }>,
  plantillas: Catalogo<{ titulo: string }>,
  localidades: Catalogo<{ nombre: string }>,
): Catalogo<NombreDeFicha> {
  const mapa = new Map<string, NombreDeFicha>();
  for (const ficha of fichas.mapa.values()) {
    const adopcion = adopciones.mapa.get(ficha.adopcionId);
    mapa.set(ficha.id, {
      titulo: (adopcion && plantillas.mapa.get(adopcion.plantillaId)?.titulo) ?? null,
      slug: ficha.slug,
      localidad: localidades.mapa.get(ficha.localidadId)?.nombre ?? null,
    });
  }
  const fallo = [fichas, adopciones, plantillas, localidades].some((c) => c.estado === 'error');
  return { estado: fallo ? 'error' : fichas.estado, mapa };
}

export function conNombres(
  opinion: Opinion, fichas: Catalogo<NombreDeFicha>, organismos: Catalogo<{ nombre: string }>,
): OpinionVM {
  const ficha = fichas.mapa.get(opinion.fichaId);
  return {
    ...opinion,
    tramiteTitulo: ficha?.titulo ?? null,
    fichaSlug: ficha?.slug ?? null,
    localidadNombre: ficha?.localidad ?? null,
    organismoNombre: organismos.mapa.get(opinion.organismoId)?.nombre ?? null,
  };
}
