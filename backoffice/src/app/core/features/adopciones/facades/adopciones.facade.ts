import { Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, defer, distinctUntilChanged, map, of, skip, switchMap, tap } from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { NombresDeTramites } from '@core/utils/nombres-de-tramites.utils';
import { conCambiosDeVigencia } from '@core/utils/vigencia.utils';
import { PlantillasRepository } from '@features/plantillas';
import { OrganismosRepository } from '@features/organismos';
import { AdopcionesRepository } from '../repositories/adopciones.repository';
import { Adopcion, AdopcionVM, CambiosDeAdopcion } from '../models/adopcion.vm';
import { estadoDeVigencia } from '../domain/vigencia';

/**
 * Facade de adopciones — "Trámites del organismo" (`/api/organism-procedure` real o mock según
 * `featureOverrides`). Expone Observables (async pipe; NO signals). Depende solo de repositorios: el
 * propio y, para los nombres que el backend no devuelve, los de plantillas y organismos (vía su barrel,
 * nunca sus facades).
 *
 * Los nombres (`NombresDeTramites`) degradan a `null` en vez de tumbar la pantalla: sin `READ_ORGANISM` (AB) el organismo
 * queda sin nombre, salvo el de la propia sesión; con alcance de organismo, el trámite cuya asignación venció o se revocó se
 * sigue viendo con el título en `null`.
 *
 * `vigente`/`estadoVigencia` se calculan con la fecha actual en cada lectura.
 */
@Injectable({ providedIn: 'root' })
export class AdopcionesFacade {
  private readonly _adopciones$ = new BehaviorSubject<AdopcionVM[]>([]);
  /** Solo las habilitadas: el backend no lista las deshabilitadas (decisión P-4: no se muestran). */
  readonly adopciones$ = this._adopciones$.asObservable();

  private readonly nombres: NombresDeTramites;

  constructor(
    private adopciones: AdopcionesRepository,
    plantillas: PlantillasRepository,
    organismos: OrganismosRepository,
    auth: AuthTokenService,
  ) {
    this.nombres = new NombresDeTramites(auth, plantillas, organismos);
    // Cambio de sesión (logout/login, otro usuario): nada de lo leído con la sesión anterior sirve.
    // Singleton `root`: vive lo mismo que el injector raíz, y se corta con él (`takeUntilDestroyed`).
    auth.getCurrentUser$()
      // El organismo va en la clave: sus nombres se resuelven con él (mismo usuario, otra asignación).
      .pipe(map((usuario) => `${usuario?.id ?? ''}|${usuario?.organismoId ?? ''}`), distinctUntilChanged(), skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.nombres.olvidar();
        this._adopciones$.next([]);
      });
  }

  /**
   * Carga el listado con los nombres resueltos y lo publica en `adopciones$`. Vacía el stream al
   * empezar (singleton: si no, mientras carga o si falla se verían filas viejas) y refresca los nombres.
   */
  loadAdopciones(): Observable<AdopcionVM[]> {
    return defer(() => {
      this._adopciones$.next([]);
      return this.adopciones.list();
    }).pipe(
      switchMap((lista) => this.aVMs(lista, true)),
      tap((lista) => this._adopciones$.next(lista)),
    );
  }

  /**
   * Una adopción (habilitada o no) con los nombres resueltos. La plantilla se vuelve a leer siempre: con la app abierta pueden
   * haber renovado la asignación (aparece el título) o haberla revocado (no se ofrece una plantilla que daría 404).
   */
  getDetalle(id: string): Observable<AdopcionVM> {
    return this.adopciones.getById(id).pipe(
      tap((adopcion) => this.nombres.releerPlantilla(adopcion.plantillaId)),
      switchMap((adopcion) => this.aVMs([adopcion])),
      map(([vm]) => vm),
    );
  }

  /**
   * Adopciones (habilitadas) de una plantilla, para "Organismos que la adoptaron". El backend no filtra
   * por plantilla: se pide el listado completo del alcance y se filtra acá. No toca `adopciones$`.
   */
  getDePlantilla(plantillaId: string): Observable<AdopcionVM[]> {
    return this.adopciones.list().pipe(
      map((lista) => lista.filter((a) => a.plantillaId === plantillaId)),
      switchMap((lista) => this.aVMs(lista)),
    );
  }

  /**
   * El PUT es total: se relee y se cambia solo lo tocado, para no pisar lo que otra persona guardó mientras tanto. Si las fechas
   * quedan invertidas no se guarda (`VigenciaInvertidaError`).
   */
  update(id: string, cambios: CambiosDeAdopcion): Observable<AdopcionVM> {
    return this.adopciones.getById(id).pipe(
      switchMap(({ asignacionId, plantillaId, organismoId, organismoTitularId, habilitada, vigenteDesde, vigenteHasta }) =>
        this.adopciones.update(id, {
          asignacionId, plantillaId, organismoId, organismoTitularId, habilitada: cambios.habilitada ?? habilitada,
          ...conCambiosDeVigencia({ vigenteDesde, vigenteHasta }, cambios),
        })),
      switchMap((adopcion) => this.aVMs([adopcion])),
      map(([vm]) => vm),
      tap((actualizada) => {
        const resto = this._adopciones$.value.filter((a) => a.id !== id);
        // El listado solo trae habilitadas: una deshabilitada no entra aunque se edite; rehabilitarla la vuelve a poner.
        if (!actualizada.habilitada) {
          this._adopciones$.next(resto);
          return;
        }
        const existia = resto.length !== this._adopciones$.value.length;
        this._adopciones$.next(existia
          ? this._adopciones$.value.map((a) => (a.id === id ? actualizada : a))
          : [...resto, actualizada]);
      }),
    );
  }

  /**
   * Borrado lógico (`enabled=false`): deja de listarse y el backend despublica sus fichas publicadas. No hace falta
   * avisarle al feature de fichas (ya depende de este: sería un ciclo): sus pantallas leen de nuevo al abrirse y
   * `loadFichas` vacía `fichas$` antes de pedir, así que nunca muestran las publicadas de antes.
   */
  deshabilitar(id: string): Observable<void> {
    return this.adopciones.deshabilitar(id).pipe(
      tap(() => this._adopciones$.next(this._adopciones$.value.filter((a) => a.id !== id))),
    );
  }

  /** Completa nombres y vigencia. */
  private aVMs(lista: Adopcion[], refrescar = false): Observable<AdopcionVM[]> {
    if (!lista.length) return of([]);
    return this.nombres.de(lista, refrescar).pipe(
      map((nombrar) => {
        const ahora = new Date();
        return lista.map((a): AdopcionVM => {
          const estadoVigencia = estadoDeVigencia(a.vigenteDesde, a.vigenteHasta, ahora);
          const { plantillaTitulo, organismoNombre } = nombrar(a);
          return { ...a, plantillaTitulo, organismoNombre, vigente: estadoVigencia === 'vigente', estadoVigencia };
        });
      }),
    );
  }
}
