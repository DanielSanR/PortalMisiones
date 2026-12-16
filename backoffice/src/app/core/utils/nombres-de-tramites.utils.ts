import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';
import { AuthTokenService } from '../services/auth-token.service';
import { tipoDeErrorHttp } from './http-error-text.utils';
import { leerDeAUno } from './lecturas-de-a-una.utils';
import { etiquetaDeOrganismo } from './session.utils';

/** Permisos que exige leer cada catálogo de nombres en el backend. */
const LEER_PLANTILLAS = 'READ_PROCEDURE';
const LEER_ORGANISMOS = 'READ_ORGANISM';

interface PlantillaLeida {
  titulo: string;
  activa: boolean;
}

/** Lo que se usa de `PlantillasRepository` y `OrganismosRepository`: los pasa cada facade (`core/utils` no conoce los features). */
interface FuenteDePlantillas {
  list(): Observable<(PlantillaLeida & { id: string })[]>;
  getById(id: string): Observable<PlantillaLeida>;
}
interface FuenteDeOrganismos {
  list(opciones: { avisaLaPantalla: boolean }): Observable<{ id: string; nombre: string }[]>;
}

/** Una fila que solo trae ids: una adopción o una asignación. */
export interface ConIdsDeTramite {
  plantillaId: string;
  organismoId: string;
}

/** Los nombres de una fila; `null` = no se pudo (o no se puede) leer. */
export interface NombresDeFila {
  plantillaTitulo: string | null;
  plantillaActiva: boolean | null;
  organismoNombre: string | null;
}

/** Nombres por id. Un mapa vacío = no se pudo (o no se puede) leer. */
interface Catalogos {
  plantillas: Map<string, PlantillaLeida>;
  organismos: Map<string, string>;
}

/**
 * Orquestación de I/O (no es una regla de dominio): nombres de plantillas y organismos, que el backend no devuelve ni en las
 * adopciones ni en las asignaciones. Los usan los dos facades, cada uno con su instancia (y su caché). Degradan a `null` en vez de tumbar la pantalla:
 * - Sin `READ_ORGANISM` (AB, AO) ni siquiera se pide `/api/organism` (respondería 403): el organismo queda sin nombre, salvo
 *   el de la propia sesión (AO/AGENT), que viene en `/api/auth/me` (G-2).
 * - Con alcance de organismo el backend solo deja leer las plantillas con una asignación vigente (`c47c980`): si venció o se
 *   revocó, el título queda en `null`.
 * - Sin `READ_PROCEDURE` tampoco se piden las plantillas (AO lo tiene desde `V2.31`; AGENT, no).
 * La sesión se consulta en cada llamada: los facades son singleton y los permisos pueden cambiar.
 */
export class NombresDeTramites {
  private cache$: Observable<Catalogos> | null = null;
  /** Permisos con los que se armó la caché: si la sesión cambia (otro rol, refresh), se rearma. */
  private clave = '';
  /**
   * Plantillas leídas de a una con `GET /{id}`: las que no vienen en el listado y las de `releerPlantilla`. Ganan sobre el
   * listado. `null`: el backend dijo que esta sesión no la puede leer (404). No se vuelve a pedir hasta `releerPlantilla` u `olvidar`.
   */
  private readonly sueltas = new Map<string, PlantillaLeida | null>();
  /** Las que hay que leer con `GET /{id}` aunque estén en el listado, que puede haber quedado viejo. */
  private readonly porReleer = new Set<string>();
  /** Organismos que tampoco estaban en un catálogo recién leído: no se lo vuelve a pedir por ellos. */
  private readonly organismosSinNombre = new Set<string>();

  constructor(
    private readonly auth: AuthTokenService,
    private readonly plantillas: FuenteDePlantillas,
    private readonly organismos: FuenteDeOrganismos,
  ) {}

  /** Cómo nombrar cada una de `filas`. `refrescar` vuelve a pedir los catálogos. */
  de(filas: readonly ConIdsDeTramite[], refrescar = false): Observable<(fila: ConIdsDeTramite) => NombresDeFila> {
    return this.catalogos(refrescar).pipe(
      switchMap((catalogos) => (this.hayOrganismoNuevo(filas, catalogos) && !refrescar ? this.catalogos(true) : of(catalogos))),
      switchMap((catalogos) => this.completarPlantillas(filas, catalogos)),
      map(({ plantillas, organismos }) => (fila: ConIdsDeTramite): NombresDeFila => {
        const suelta = this.sueltas.get(fila.plantillaId);
        const plantilla = suelta === undefined ? plantillas.get(fila.plantillaId) : suelta;
        return {
          plantillaTitulo: plantilla?.titulo ?? null,
          plantillaActiva: plantilla?.activa ?? null,
          organismoNombre: organismos.get(fila.organismoId) ?? null,
        };
      }),
    );
  }

  /**
   * El próximo uso vuelve a leer esa plantilla, esté o no en el listado: con la app abierta pueden haber renovado la asignación
   * (antes daba 404), haberla revocado o haber desactivado la plantilla.
   */
  releerPlantilla(plantillaId: string): void {
    this.sueltas.delete(plantillaId);
    this.porReleer.add(plantillaId);
  }

  /** Cambió la sesión: nada de lo leído con la anterior sirve. */
  olvidar(): void {
    this.cache$ = null;
    this.clave = '';
    this.olvidarSueltas();
  }

  private olvidarSueltas(): void {
    this.sueltas.clear();
    this.porReleer.clear();
    this.organismosSinNombre.clear();
  }

  /** ¿Alguna fila es de un organismo que no estaba al leer el catálogo (se creó después)? Cada uno lo hace releer una sola vez. */
  private hayOrganismoNuevo(filas: readonly ConIdsDeTramite[], { organismos }: Catalogos): boolean {
    // Sin caché, el catálogo falló recién: no se insiste.
    if (!this.cache$ || !this.auth.can(LEER_ORGANISMOS)) return false;
    const nuevos = filas.map((fila) => fila.organismoId).filter((id) => !organismos.has(id) && !this.organismosSinNombre.has(id));
    nuevos.forEach((id) => this.organismosSinNombre.add(id));
    return nuevos.length > 0;
  }

  /**
   * El listado de plantillas solo trae las activas (y, con alcance de organismo, las asignadas vigentes). Las que
   * faltan se leen con `GET /{id}`, que también devuelve las inactivas, y se recuerdan: también las que no existen
   * para esta sesión (404). Cualquier otro fallo se reintenta en el próximo uso.
   */
  private completarPlantillas(filas: readonly ConIdsDeTramite[], catalogos: Catalogos): Observable<Catalogos> {
    if (!this.auth.can(LEER_PLANTILLAS)) return of(catalogos);
    const faltan = [...new Set(filas.map((fila) => fila.plantillaId))]
      .filter((id) => this.porReleer.has(id) || (!catalogos.plantillas.has(id) && !this.sueltas.has(id)));
    faltan.forEach((id) => this.porReleer.delete(id));
    return leerDeAUno(faltan, (id) => this.plantillas.getById(id), {
      recordar: (id, plantilla) => this.sueltas.set(id, plantilla),
      esDefinitivo: (err) => tipoDeErrorHttp(err) === 'inexistente',
    }).pipe(map(() => catalogos));
  }

  private catalogos(refrescar: boolean): Observable<Catalogos> {
    const clave = `${this.auth.can(LEER_PLANTILLAS)}|${this.auth.can(LEER_ORGANISMOS)}|${this.auth.getUserOrganismoId() ?? ''}`;
    if (clave !== this.clave) {
      this.clave = clave;
      this.olvidarSueltas();
      refrescar = true;
    }
    if (!this.cache$ || refrescar) {
      const cache$: Observable<Catalogos> = forkJoin({
        plantillas: this.leer(LEER_PLANTILLAS, () => this.plantillas.list().pipe(
          map((lista) => lista.map((p): [string, PlantillaLeida] => [p.id, p])),
        )),
        // `list()` y no `getOptions()`: también hay que nombrar organismos desactivados. Si falla no se abre el diálogo
        // global: la fila dice "No disponible".
        organismos: this.leer(LEER_ORGANISMOS, () => this.organismos.list({ avisaLaPantalla: true }).pipe(
          map((lista) => lista.map((o): [string, string] => [o.id, o.nombre])),
        )),
      }).pipe(
        map(({ plantillas, organismos }): Catalogos => {
          // Si algún catálogo falló (no por falta de permiso) no se cachea: se reintenta en el próximo uso. Solo se invalida
          // a sí misma: una lectura vieja que termina tarde no borra una más nueva.
          if ((plantillas.fallo || organismos.fallo) && this.cache$ === cache$) this.cache$ = null;
          // Lo recién listado es más nuevo que lo leído suelto.
          for (const id of plantillas.mapa.keys()) this.sueltas.delete(id);
          return { plantillas: plantillas.mapa, organismos: this.conOrganismoDeSesion(organismos.mapa) };
        }),
        shareReplay(1),
      );
      this.cache$ = cache$;
    }
    return this.cache$;
  }

  /**
   * El organismo de la propia sesión se nombra con lo que trae `/api/auth/me`, aunque el catálogo no se
   * haya podido leer (sin `READ_ORGANISM`). Va con la MISMA etiqueta que en el resto del backoffice
   * (`etiquetaDeOrganismo`: "Nombre (SIGLA)"), también si el catálogo lo trae: si no, la misma persona
   * vería su organismo escrito de dos formas según la pantalla.
   */
  private conOrganismoDeSesion(mapa: Map<string, string>): Map<string, string> {
    const propio = this.auth.getUserOrganismo();
    if (!propio) return mapa;
    return new Map(mapa).set(propio.id, etiquetaDeOrganismo(propio));
  }

  /** Lee un catálogo de nombres si hay permiso; si falla, queda vacío y lo anota. */
  private leer<T>(permiso: string, fuente: () => Observable<[string, T][]>): Observable<{ mapa: Map<string, T>; fallo: boolean }> {
    if (!this.auth.can(permiso)) return of({ mapa: new Map<string, T>(), fallo: false });
    return fuente().pipe(
      map((pares) => ({ mapa: new Map(pares), fallo: false })),
      catchError(() => of({ mapa: new Map<string, T>(), fallo: true })),
    );
  }
}
