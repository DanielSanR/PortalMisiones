import { Observable, map } from 'rxjs';
import { AnaliticaFacade, BusquedaFrecuenteVM, MetricaVM, SatisfaccionVM, TramiteConsultadoVM } from '@features/analitica';

/** Una fila de cualquiera de los paneles. La barra repite el valor: lo que hay que leer está en texto. */
export interface FilaDeAnalitica {
  id: string;
  titulo: string;
  detalle: string;
  valor: string;
  /** Ancho de la barra, de 0 a 100. */
  barra: number;
}

interface TextosDeVacio {
  titulo: string;
  texto: string;
}

export interface PanelDeAnalitica {
  icon: string;
  titulo: string;
  leer: (facade: AnaliticaFacade) => Observable<MetricaVM<FilaDeAnalitica>>;
  /** Qué cuenta exactamente el número. Cambia si se filtró por el organismo de la sesión. */
  explicacion: (organismo: string | null) => string;
  vacio: (organismo: string | null) => TextosDeVacio;
}

const numero = (valor: number): string => valor.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const contar = (cantidad: number, singular: string, plural: string): string => `${numero(cantidad)} ${cantidad === 1 ? singular : plural}`;

const conFilas = <T>(aFilas: (filas: T[]) => FilaDeAnalitica[]) =>
  map((metrica: MetricaVM<T>): MetricaVM<FilaDeAnalitica> => ({ ...metrica, filas: aFilas(metrica.filas) }));

const proporcion = (valor: number, filas: number[]): number => (valor / Math.max(...filas, 1)) * 100;

export function filasDeTramites(tramites: TramiteConsultadoVM[]): FilaDeAnalitica[] {
  const todas = tramites.map((t) => t.consultas);
  return tramites.map((t) => ({
    id: `${t.tramiteId}-${t.organismoId}`,
    titulo: t.titulo,
    detalle: t.organismoNombre,
    valor: contar(t.consultas, 'consulta', 'consultas'),
    barra: proporcion(t.consultas, todas),
  }));
}

export function filasDeBusquedas(busquedas: BusquedaFrecuenteVM[]): FilaDeAnalitica[] {
  const todas = busquedas.map((b) => b.busquedas);
  return busquedas.map((b) => ({
    id: b.termino,
    titulo: b.termino.trim() ? `«${b.termino}»` : 'Solo espacios en blanco',
    detalle: '',
    valor: contar(b.busquedas, 'búsqueda', 'búsquedas'),
    barra: proporcion(b.busquedas, todas),
  }));
}

export function filasDeSatisfaccion(tramites: SatisfaccionVM[]): FilaDeAnalitica[] {
  return tramites.map((t) => ({
    id: `${t.tramiteId}-${t.organismoId}`,
    titulo: t.titulo,
    detalle: `${t.organismoNombre} · ${contar(t.utiles, 'útil', 'útiles')} de ${contar(t.opiniones, 'opinión', 'opiniones')}`,
    valor: `${numero(t.porcentajeUtil)} % útil`,
    barra: t.porcentajeUtil,
  }));
}

/** Los paneles del Inicio con endpoint. Cada uno carga, falla y se reintenta por su cuenta. */
export const PANELES_DE_ANALITICA: readonly PanelDeAnalitica[] = [
  {
    icon: 'trend-up',
    titulo: 'Trámites más consultados',
    leer: (facade) => facade.tramitesMasConsultados().pipe(conFilas(filasDeTramites)),
    explicacion: () => 'Veces que se abrió la página de cada trámite en el portal, sumando todas sus localidades. Hasta 5 trámites.',
    // Hoy el backend no registra ninguna: "nadie consultó" sería falso.
    vacio: () => ({
      titulo: 'No hay consultas registradas',
      texto: 'Puede que el portal todavía no las esté registrando.',
    }),
  },
  {
    icon: 'magnifying-glass',
    titulo: 'Búsquedas frecuentes',
    leer: (facade) => facade.busquedasFrecuentes().pipe(conFilas(filasDeBusquedas)),
    explicacion: (organismo) => (organismo
      ? 'Textos buscados en el portal que llevaron a un trámite de tu organismo. Hasta 5 textos.'
      : 'Veces que se buscó cada texto en el portal, tal como se escribió y con resultados o sin ellos. Cambiar de página o de filtro suma otra. Hasta 5 textos.'),
    vacio: (organismo) => (organismo
      ? {
        titulo: 'No hay búsquedas asociadas a tu organismo',
        texto: 'Puede que el portal todavía no registre a qué trámite llevó cada búsqueda.',
      }
      : {
        titulo: 'No hay búsquedas en este período',
        texto: 'Cuando alguien busque un trámite en el portal, el texto va a aparecer acá.',
      }),
  },
  {
    icon: 'thumbs-up',
    titulo: 'Satisfacción por trámite',
    leer: (facade) => facade.satisfaccion().pipe(conFilas(filasDeSatisfaccion)),
    explicacion: () => 'Porcentaje de opiniones «Útil» en los 5 trámites que más opiniones recibieron. Cuenta también las pendientes de moderar y las rechazadas.',
    vacio: () => ({
      titulo: 'No hay opiniones en este período',
      texto: 'Cuando alguien opine sobre un trámite en el portal, el resultado va a aparecer acá.',
    }),
  },
];
