import { Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject, Observable, catchError, defer, distinctUntilChanged, forkJoin, map, of, skip, switchMap, tap, throwError,
} from 'rxjs';
import { API_CODES } from '@core/constants/api-codes.constants';
import { extractErrorCode } from '@core/models/api-response.model';
import { AuthTokenService } from '@core/services/auth-token.service';
import { tipoDeErrorHttp } from '@core/utils/http-error-text.utils';
import { NombresDeTramites } from '@core/utils/nombres-de-tramites.utils';
import { CambiosDeVigencia, VigenciaInvertidaError, conCambiosDeVigencia } from '@core/utils/vigencia.utils';
import { AdopcionesRepository } from '@features/adopciones';
import { OrganismosRepository } from '@features/organismos';
import { PlantillasRepository } from '@features/plantillas';
import { AsignacionesRepository } from '../repositories/asignaciones.repository';
import {
  Asignacion, AsignacionFormValue, AsignacionNueva, AsignacionOpciones, AsignacionVM,
} from '../models/asignacion.vm';
import { AsignacionSolapadaError, seSolapan } from '../domain/asignacion-solapada';
import { estadoDeAsignacion } from '../domain/estado-asignacion';
import { SinPermisoDeOrganismosError } from '../domain/sin-permiso-de-organismos';

/**
 * Facade de asignaciones de plantillas a organismos. Expone Observables (async pipe; NO signals). Depende solo de
 * repositorios: el propio, los de plantillas y organismos para los nombres, y el de adopciones para saber a qué trámite lleva
 * una asignación adoptada. Nombres y trámite degradan a `null` en vez de tumbar la pantalla (`NombresDeTramites`).
 */
@Injectable({ providedIn: 'root' })
export class AsignacionesFacade {
  private readonly _asignaciones$ = new BehaviorSubject<AsignacionVM[]>([]);
  readonly asignaciones$ = this._asignaciones$.asObservable();

  /**
   * ¿La sesión puede elegir a qué organismo asignar? Exige leer el catálogo (`READ_ORGANISM`), que ADMIN_BACKOFFICE no
   * tiene. Sigue a la sesión: cuando el backend se lo dé, se habilita solo.
   */
  readonly puedeElegirOrganismo$: Observable<boolean>;

  /** Con alcance de organismo, el backend solo lista las vigentes del propio: ni programadas, ni vencidas, ni revocadas. */
  readonly soloDelOrganismo$: Observable<boolean>;

  private readonly nombres: NombresDeTramites;

  constructor(
    private asignaciones: AsignacionesRepository,
    private adopciones: AdopcionesRepository,
    private plantillas: PlantillasRepository,
    private organismos: OrganismosRepository,
    private auth: AuthTokenService,
  ) {
    this.nombres = new NombresDeTramites(auth, plantillas, organismos);
    this.puedeElegirOrganismo$ = auth.getCurrentUser$().pipe(map(() => auth.can('READ_ORGANISM')), distinctUntilChanged());
    this.soloDelOrganismo$ = auth.getCurrentUser$().pipe(map((usuario) => usuario?.scope === 'organismo'), distinctUntilChanged());
    // Cambio de sesión: nada de lo leído con la anterior sirve.
    auth.getCurrentUser$()
      .pipe(map((usuario) => `${usuario?.id ?? ''}|${usuario?.organismoId ?? ''}`), distinctUntilChanged(), skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.nombres.olvidar();
        this._asignaciones$.next([]);
      });
  }

  /** Carga el listado y lo publica en `asignaciones$`. Lo vacía al empezar (singleton: si no, se verían filas viejas). */
  loadAsignaciones(): Observable<AsignacionVM[]> {
    return defer(() => {
      this._asignaciones$.next([]);
      return this.asignaciones.list();
    }).pipe(
      switchMap((lista) => this.aVMs(lista, true)),
      tap((lista) => this._asignaciones$.next(lista)),
    );
  }

  /** Asignaciones de una plantilla, para su detalle. No toca `asignaciones$`. */
  getDePlantilla(plantillaId: string): Observable<AsignacionVM[]> {
    return this.asignaciones.list({ plantillaId }).pipe(switchMap((lista) => this.aVMs(lista)));
  }

  getDetalle(id: string): Observable<AsignacionVM> {
    return this.asignaciones.getById(id).pipe(switchMap((asignacion) => this.aVM(asignacion)));
  }

  /**
   * Opciones de "Asignar plantilla": solo lo activo. Si algo falla, falla entero y el diálogo ofrece reintentar; sin permiso para
   * ver los organismos falla sin pedir nada (`SinPermisoDeOrganismosError`).
   */
  getOpciones(): Observable<AsignacionOpciones> {
    if (!this.auth.can('READ_ORGANISM')) return throwError(() => new SinPermisoDeOrganismosError());
    return forkJoin({
      plantillas: this.plantillas.list().pipe(
        map((lista) => lista.filter((p) => p.activa).map((p) => ({ id: p.id, nombre: p.titulo })).sort(porNombre)),
      ),
      organismos: this.organismos.list({ avisaLaPantalla: true }).pipe(
        map((lista) => lista.filter((o) => o.activo).map((o) => ({ id: o.id, nombre: o.nombre })).sort(porNombre)),
      ),
    });
  }

  asignar(nueva: AsignacionNueva): Observable<AsignacionVM> {
    const form = { ...nueva, activa: true };
    return this.guardar(this.asignaciones.create(form), form);
  }

  /**
   * El PUT es total: lo que no se tocó se relee, para no reactivar una que otra persona revocó ni pisar la fecha que cambió
   * mientras tanto. Si las fechas quedan invertidas no se guarda (`VigenciaInvertidaError`) y la fila pasa a mostrar las actuales.
   */
  cambiarVigencia(id: string, cambios: CambiosDeVigencia): Observable<AsignacionVM> {
    return this.actualizar(id, (actual) => ({ ...actual, ...conCambiosDeVigencia(actual, cambios) })).pipe(
      catchError((err: unknown) => {
        const fila$: Observable<unknown> = err instanceof VigenciaInvertidaError ? this.releer(id) : of(null);
        return fila$.pipe(switchMap(() => throwError(() => err)));
      }),
    );
  }

  /** Vuelve a estar activa con las fechas que tenga hoy. El trámite que se deshabilitó al revocarla no vuelve. */
  reactivar(id: string): Observable<AsignacionVM> {
    return this.actualizar(id, (actual) => ({ ...actual, activa: true }));
  }

  /** La fila queda, revocada: el backend deshabilita su trámite y despublica las fichas. */
  revocar(id: string): Observable<void> {
    return this.asignaciones.revocar(id).pipe(
      tap(() => this.reemplazar(id, (fila) => ({
        ...fila, activa: false, estadoDeAdopcion: 'REVOCADA', estado: 'revocada', tramiteId: null,
      }))),
    );
  }

  /** Crea el trámite del organismo y devuelve su id. */
  adoptar(id: string): Observable<string> {
    return this.asignaciones.adoptar(id).pipe(
      tap((tramiteId) => this.reemplazar(id, (fila) => ({ ...fila, estadoDeAdopcion: 'ADOPTADA', estado: 'adoptada', tramiteId }))),
    );
  }

  /**
   * Vuelve a leer una fila tras una acción que no terminó bien (la rechazaron, o se dejó de esperar). Si esta sesión ya no la ve, sale de la lista;
   * si la lectura falla por otra cosa, queda como estaba.
   */
  releer(id: string): Observable<void> {
    return this.asignaciones.getById(id).pipe(
      tap((asignacion) => this.nombres.releerPlantilla(asignacion.plantillaId)),
      switchMap((asignacion) => this.aVM(asignacion)),
      tap((actual) => this.reemplazar(id, () => actual)),
      catchError((err: unknown) => {
        if (tipoDeErrorHttp(err) === 'inexistente') {
          this._asignaciones$.next(this._asignaciones$.value.filter((a) => a.id !== id));
        }
        return of(null);
      }),
      map(() => void 0),
    );
  }

  private actualizar(id: string, cambiar: (actual: AsignacionFormValue) => AsignacionFormValue): Observable<AsignacionVM> {
    return this.asignaciones.getById(id).pipe(
      switchMap(({ plantillaId, organismoId, activa, vigenteDesde, vigenteHasta }) => {
        const form = cambiar({ plantillaId, organismoId, activa, vigenteDesde, vigenteHasta });
        return this.guardar(this.asignaciones.update(id, form), form, id);
      }),
    );
  }

  private guardar(peticion$: Observable<Asignacion>, form: AsignacionFormValue, id?: string): Observable<AsignacionVM> {
    return peticion$.pipe(
      catchError((err: unknown) => this.conLaSolapada(err, form, id)),
      switchMap((guardada) => this.aVM(guardada)),
      tap((guardada) => {
        if (this._asignaciones$.value.some((a) => a.id === guardada.id)) this.reemplazar(guardada.id, () => guardada);
        else this._asignaciones$.next([...this._asignaciones$.value, guardada]);
      }),
    );
  }

  /** Ante un `4080` busca con cuál se pisa, para poder decirlo. Si no se encuentra, el rechazo sigue como vino. */
  private conLaSolapada(err: unknown, form: AsignacionFormValue, id?: string): Observable<never> {
    if (extractErrorCode((err as { error?: unknown } | null)?.error) !== API_CODES.ADOPTION_OVERLAP) return throwError(() => err);
    return this.asignaciones.list({ plantillaId: form.plantillaId, organismoId: form.organismoId }).pipe(
      catchError(() => of<Asignacion[]>([])),
      switchMap((lista) => {
        const solapada = lista.find((a) => a.id !== id && a.activa && seSolapan(form, a));
        return throwError(() => (solapada ? new AsignacionSolapadaError(err, solapada) : err));
      }),
    );
  }

  private reemplazar(id: string, cambiar: (fila: AsignacionVM) => AsignacionVM): void {
    this._asignaciones$.next(this._asignaciones$.value.map((a) => (a.id === id ? cambiar(a) : a)));
  }

  private aVM(asignacion: Asignacion): Observable<AsignacionVM> {
    return this.aVMs([asignacion]).pipe(map(([vm]) => vm));
  }

  private aVMs(lista: Asignacion[], refrescar = false): Observable<AsignacionVM[]> {
    if (!lista.length) return of([]);
    return forkJoin({ nombrar: this.nombres.de(lista, refrescar), tramites: this.tramitesPorAsignacion() }).pipe(
      map(({ nombrar, tramites }) => {
        const ahora = new Date();
        const propio = this.auth.getUserOrganismoId();
        return lista.map((a): AsignacionVM => ({
          ...a,
          ...nombrar(a),
          estado: estadoDeAsignacion(a.estadoDeAdopcion, a.vigenteDesde, ahora),
          esDelOrganismoPropio: a.organismoId === propio,
          tramiteId: tramites.get(a.id) ?? null,
        }));
      }),
    );
  }

  /** El listado de adopciones trae solo las habilitadas: a lo sumo una por asignación. Sin él se pierde el enlace, no la pantalla. */
  private tramitesPorAsignacion(): Observable<Map<string, string>> {
    return this.adopciones.list().pipe(
      map((lista) => new Map(lista.map((adopcion) => [adopcion.asignacionId, adopcion.id]))),
      catchError(() => of(new Map<string, string>())),
    );
  }
}

const porNombre = (a: { nombre: string }, b: { nombre: string }): number =>
  a.nombre.localeCompare(b.nombre, 'es-AR', { sensitivity: 'base' });
