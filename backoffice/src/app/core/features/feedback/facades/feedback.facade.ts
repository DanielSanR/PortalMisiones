import { Injectable } from '@angular/core';
import {
  BehaviorSubject, Observable, Subject, catchError, defer, forkJoin, map, of, switchMap, takeUntil, tap, throwError,
} from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { AdopcionesRepository } from '@features/adopciones';
import { FichasLocalesRepository } from '@features/fichas-locales';
import { LocalidadesRepository } from '@features/localidades';
import { OrganismosRepository } from '@features/organismos';
import { PlantillasRepository } from '@features/plantillas';
import { FeedbackRepository } from '../repositories/feedback.repository';
import { DecisionDeModeracion, FiltrosDeOpiniones, NombresDisponibles, OpinionVM } from '../models/feedback.vm';
import { Catalogo, NombreDeFicha, conNombres, nombresDeFichas } from '../domain/nombres-de-opinion';
import { OpinionYaModeradaError } from '../domain/opinion-errores';

/** Permisos que exige leer cada catálogo de nombres. Las localidades son públicas. */
const LEER_FICHAS = 'READ_VARIANT';
const LEER_ADOPCIONES = 'READ_ADOPTION';
const LEER_PLANTILLAS = 'READ_PROCEDURE';
const LEER_ORGANISMOS = 'READ_ORGANISM';

type Organismos = Catalogo<{ id: string; nombre: string }>;

const sinPermiso = <T>(): Catalogo<T> => ({ estado: 'sin-permiso', mapa: new Map() });

/**
 * Facade del feedback ciudadano: la bandeja de moderación. Depende de su repositorio y, para los nombres que el backend
 * no devuelve, de los de fichas, adopciones, plantillas, organismos y localidades. Cada catálogo se pide entero y una
 * vez, nunca por fila. Excepción de sesión (`.claude/rules/arquitectura-capas.md`): `AuthTokenService` se consulta SOLO
 * para no pedir un catálogo sin permiso. No es un caso raro: ADMIN_BACKOFFICE modera, pero no tiene `READ_VARIANT` ni
 * `READ_ORGANISM` (403 en los dos), así que trabaja sin nombres; la pantalla lo dice con `nombres$`.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackFacade {
  private readonly _opiniones$ = new BehaviorSubject<OpinionVM[]>([]);
  /** Las opiniones de la última carga, de la más vieja a la más nueva. */
  readonly opiniones$ = this._opiniones$.asObservable();

  private readonly _nombres$ = new BehaviorSubject<NombresDisponibles | null>(null);
  /** Qué nombres se pudieron leer; `null` hasta la primera carga. */
  readonly nombres$ = this._nombres$.asObservable();

  /** Catálogos ya leídos. Uno que falló no se recuerda: la próxima carga lo vuelve a pedir. */
  private fichasLeidas: Catalogo<NombreDeFicha> | null = null;
  private organismosLeidos: Organismos | null = null;
  private readonly otraCarga$ = new Subject<void>();

  constructor(
    private feedback: FeedbackRepository,
    private fichas: FichasLocalesRepository,
    private adopciones: AdopcionesRepository,
    private plantillas: PlantillasRepository,
    private organismos: OrganismosRepository,
    private localidades: LocalidadesRepository,
    private auth: AuthTokenService,
  ) {}

  /** Las opiniones son de ejemplo (la fuente no es el backend): la pantalla lo avisa. */
  get fuenteSimulada(): boolean {
    return this.feedback.fuenteSimulada;
  }

  /**
   * Trae a `opiniones$` las que cumplen los filtros, con sus nombres. La vacía al empezar (no mezcla dos filtros) y
   * descarta la carga anterior si todavía no respondió. `releerNombres`: al entrar a la pantalla.
   */
  cargar(filtros: FiltrosDeOpiniones, releerNombres = false): Observable<OpinionVM[]> {
    return defer(() => {
      this.otraCarga$.next();
      this._opiniones$.next([]);
      if (releerNombres) {
        this.fichasLeidas = this.organismosLeidos = null;
        this._nombres$.next(null); // pudo haber entrado otra persona, con otros permisos
      }
      return forkJoin({
        opiniones: this.feedback.list(filtros),
        fichas: this.fichasLeidas ? of(this.fichasLeidas) : this.leerFichas(),
        organismos: this.organismosLeidos ? of(this.organismosLeidos) : this.leerOrganismos(),
      }).pipe(takeUntil(this.otraCarga$));
    }).pipe(
      tap(({ fichas, organismos }) => {
        this.fichasLeidas = fichas.estado === 'error' ? null : fichas;
        this.organismosLeidos = organismos.estado === 'error' ? null : organismos;
        this._nombres$.next({
          fichas: fichas.estado,
          organismos: organismos.estado,
          opcionesDeOrganismo: [...organismos.mapa.values()]
            .map(({ id, nombre }) => ({ id, nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR', { sensitivity: 'base' })),
        });
      }),
      map(({ opiniones, fichas, organismos }) => opiniones.map((o) => conNombres(o, fichas, organismos))),
      tap((opiniones) => this._opiniones$.next(opiniones)),
    );
  }

  /**
   * Aprueba o rechaza, y saca la opinión de `opiniones$` (dejó de estar en el estado filtrado). Antes relee si sigue
   * como se la trajo: el backend no rechaza una ya moderada, pisa la decisión anterior (la de otra persona, o la propia si su
   * respuesta se perdió). Si cambió, falla con
   * `OpinionYaModeradaError` sin tocar nada. Achica la ventana, no la cierra: dos pedidos simultáneos pasan igual.
   */
  moderar(opinion: OpinionVM, decision: DecisionDeModeracion): Observable<void> {
    return this.feedback.list({ estado: opinion.estado, fichaId: opinion.fichaId }).pipe(
      switchMap((vigentes) => (vigentes.some((o) => o.id === opinion.id)
        ? this.feedback.moderar(opinion.id, decision)
        : throwError(() => new OpinionYaModeradaError()))),
      tap(() => this.quitar(opinion.id)),
      map(() => void 0),
    );
  }

  /** Saca de `opiniones$` una que ya no corresponde (la moderó otra persona o dejó de existir). No llama al servidor. */
  quitar(id: string): void {
    this._opiniones$.next(this._opiniones$.value.filter((o) => o.id !== id));
  }

  /** Sin permiso para leer fichas no se pide ninguno de los catálogos de los que sale su nombre. */
  private leerFichas(): Observable<Catalogo<NombreDeFicha>> {
    if (!this.auth.can(LEER_FICHAS)) return of(sinPermiso<NombreDeFicha>());
    return forkJoin({
      fichas: this.leer(LEER_FICHAS, () => this.fichas.list()),
      adopciones: this.leer(LEER_ADOPCIONES, () => this.adopciones.list()),
      plantillas: this.leer(LEER_PLANTILLAS, () => this.plantillas.list()),
      localidades: this.leer(null, () => this.localidades.getLocalidades({ avisaLaPantalla: true })),
    }).pipe(map((c) => nombresDeFichas(c.fichas, c.adopciones, c.plantillas, c.localidades)));
  }

  /** Con los desactivados: también hay que nombrarlos. */
  private leerOrganismos(): Observable<Organismos> {
    return this.leer(LEER_ORGANISMOS, () => this.organismos.list({ avisaLaPantalla: true }));
  }

  /** Un catálogo que falla no tumba la bandeja ni abre el diálogo global: se puede moderar igual, y lo cuenta `nombres$`. */
  private leer<T extends { id: string }>(permiso: string | null, fuente: () => Observable<T[]>): Observable<Catalogo<T>> {
    if (permiso && !this.auth.can(permiso)) return of(sinPermiso<T>());
    return fuente().pipe(
      map((lista): Catalogo<T> => ({ estado: 'ok', mapa: new Map(lista.map((item) => [item.id, item])) })),
      catchError(() => of<Catalogo<T>>({ estado: 'error', mapa: new Map() })),
    );
  }
}
