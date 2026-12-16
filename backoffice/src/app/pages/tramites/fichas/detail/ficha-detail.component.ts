import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, ViewChild, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, combineLatest, distinctUntilChanged, filter, map, of, shareReplay, switchMap, take, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { confirmarBaja } from '@shared/utils/confirmar-baja';
import { Carga, cargaLista, conCarga } from '@shared/utils/carga';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga.component';
import { EstadoBadgeComponent } from '@shared/components/estado-badge/estado-badge.component';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import { PageActionsDirective } from '@shared/directives/page-actions.directive';
import { UnavailableDirective } from '@shared/directives/unavailable.directive';
import { AccionWorkflow, FichaLocalVM, FichasLocalesFacade } from '@features/fichas-locales';
import { RUTA_DETALLE_ADOPCION } from '@pages/tramites/adopciones/adopciones.rutas';
import {
  ACCIONES_UI, AccionUI, MOTIVO_NO_VIGENTE, TEXTO_FUENTE_SIMULADA, avisoDeDesactivada, ayudaDeEstado, confirmAccion,
  confirmDesactivar, confirmDespublicarInactiva, esPublicadaInactiva, motivoDeBloqueo, textoExito,
} from '../ficha-textos';
import {
  TEXTOS_FICHA_ERROR_CARGA, TEXTOS_FICHA_INEXISTENTE, TEXTO_FICHA_SIN_CONTENIDO, esFichaInexistente,
} from '../ficha-save-error';
import { rechazarFicha } from '../ficha-rechazo-dialogo';
import { FRAGMENTO_PUNTOS, RUTA_EDITAR_FICHA, RUTA_LISTA_FICHAS } from '../fichas.rutas';
import { HistorialVersionesComponent } from '../components/historial-versiones/historial-versiones.component';
import { PuntosAtencionPanelComponent } from '../components/puntos-atencion-panel/puntos-atencion-panel.component';
import { MembreteComponent } from '@shared/components/membrete/membrete.component';
import { NO_DISPONIBLE } from '@core/constants/textos.constants';

type EstadoDetalle = Carga<FichaLocalVM>;

interface AccionVista {
  accion: AccionWorkflow;
  ui: AccionUI;
  /** La única acción del header con botón primario (la primera no destructiva). */
  primaria: boolean;
  /** Por qué hoy no se puede hacer (`motivoDeBloqueo`); `false` = se puede. */
  bloqueo: string | false;
}

/**
 * Detalle de una ficha por localidad, en el mismo lenguaje que su formulario: membrete + una tarjeta de dos
 * paneles (datos | puntos de atención) en modo lectura. Muestra los datos, requisitos y costos, el workflow de
 * publicación (botones según estado y permiso, nunca rol: D-3), "Desactivar" (en el membrete, como Plantilla),
 * "Vista previa pública" (solo `PUBLICADO`, activa y con el trámite del organismo vigente: es lo que exige la API
 * pública; si no está vigente se dice por qué no hay vista previa) y el panel de puntos de atención (componente hijo con su propio
 * facade, con cabecera propia). Una rechazada muestra el motivo arriba; debajo de la tarjeta, el historial de versiones. Con `#puntos-atencion` el foco va al título de ese panel. El resumen de
 * feedback se oculta hasta que exista la API (P-7).
 *
 * COMPATIBILIDAD TEMPORAL: si el servidor entrega la ficha sin su contenido (`sinContenido`, backend anterior a
 * `586b670`), se avisa, no se muestran datos vacíos como si fueran reales y "Editar" queda no disponible.
 */
@Component({
  selector: 'app-ficha-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe, RouterLink, MatButtonModule, MatSnackBarModule, EstadoBadgeComponent, EstadoCargaComponent, HasPermissionDirective,
    PageActionsDirective, PuntosAtencionPanelComponent, HistorialVersionesComponent, UnavailableDirective, MembreteComponent,
  ],
  templateUrl: './ficha-detail.component.html',
  styleUrl: './ficha-detail.component.scss',
})
export class FichaDetailComponent {
  private readonly facade = inject(FichasLocalesFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild(MembreteComponent) private membrete?: MembreteComponent;

  readonly noDisponible = NO_DISPONIBLE;
  readonly textosInexistente = TEXTOS_FICHA_INEXISTENTE;
  readonly textosErrorCarga = TEXTOS_FICHA_ERROR_CARGA;
  readonly rutaAdopcion = RUTA_DETALLE_ADOPCION;
  readonly rutaEditar = RUTA_EDITAR_FICHA;
  readonly motivoNoVigente = MOTIVO_NO_VIGENTE;
  readonly textoSinContenido = TEXTO_FICHA_SIN_CONTENIDO;
  readonly fragmentoPuntos = FRAGMENTO_PUNTOS;
  /** La fuente es simulada: aviso persistente, nada de lo que se haga llega al servidor. */
  readonly fuenteSimulada = this.facade.fuenteSimulada;
  readonly textoFuenteSimulada = TEXTO_FUENTE_SIMULADA;

  /**
   * `#puntos-atencion`: el panel de puntos recibe el foco al dibujarse, UNA sola vez por navegación. Se prende
   * cuando cambia la ficha o el fragmento y se apaga en cuanto el panel avisa que enfocó (`puntosEnfocados`):
   * así el panel puede recrearse (tras "Desactivar" o "Reintentar") sin robar el foco que devuelve un diálogo.
   */
  private readonly _enfocarPuntos$ = new BehaviorSubject<boolean>(false);
  readonly enfocarPuntos$: Observable<boolean> = this._enfocarPuntos$.asObservable();

  constructor() {
    combineLatest([this.route.paramMap.pipe(map((params) => params.get('id'))), this.route.fragment])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([, fragmento]) => this._enfocarPuntos$.next(fragmento === FRAGMENTO_PUNTOS));
  }

  /** El panel de puntos ya tomó el foco: no se le vuelve a pedir en esta navegación. */
  puntosEnfocados(): void {
    this._enfocarPuntos$.next(false);
  }

  /**
   * `null` = leer del backend; una ficha = la que devolvió la última acción (se muestra sin volver a
   * pedirla y sin pasar por "cargando").
   */
  private readonly fuente$ = new BehaviorSubject<FichaLocalVM | null>(null);

  /** Compartido: lo leen el contenido y las acciones del header. Sigue a `paramMap`. */
  readonly estado$: Observable<EstadoDetalle> = this.route.paramMap.pipe(
    map((params) => params.get('id') ?? ''),
    distinctUntilChanged(),
    switchMap((id) => {
      // Otra ficha (o volver a esta): lo que dejó una acción anterior no sirve, se relee.
      this.fuente$.next(null);
      return this.fuente$.pipe(
        switchMap((actual) => actual?.id === id
          ? of(cargaLista(actual))
          : this.facade.getDetalle(id).pipe(conCarga(esFichaInexistente))),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Acciones del workflow para el estado actual y los permisos de la sesión (reactivo a ambos). */
  readonly acciones$: Observable<AccionVista[]> = combineLatest([this.estado$, this.facade.accionesWorkflow$]).pipe(
    map(([estado, accionesWorkflow]) => {
      if (estado.tipo !== 'ok') return [];
      const vistas = accionesWorkflow(estado.valor).map((accion) => ({
        accion, ui: ACCIONES_UI[accion], bloqueo: motivoDeBloqueo(estado.valor, accion) ?? (false as const),
      }));
      const primaria = vistas.find((v) => !v.ui.danger);
      return vistas.map((v): AccionVista => ({ ...v, primaria: v === primaria }));
    }),
  );

  /** Qué significa el estado de la ficha y qué sigue. */
  readonly ayuda = ayudaDeEstado;
  readonly avisoDesactivada = avisoDeDesactivada;
  readonly publicadaInactiva = esPublicadaInactiva;

  /** Dirección pública de la ficha publicada (`null` si la fuente no tiene: mock). */
  urlPublica(ficha: FichaLocalVM): string | null {
    return this.facade.urlPublica(ficha.slug);
  }

  reintentar(): void {
    this.fuente$.next(null);
  }

  volverAlListado(): void {
    this.router.navigate([RUTA_LISTA_FICHAS]);
  }

  ejecutar(ficha: FichaLocalVM, accion: AccionWorkflow): void {
    if (accion === 'rechazar') {
      this.rechazar(ficha);
      return;
    }
    let resultado: FichaLocalVM | null = null;
    let fallo = false;
    const data = confirmAccion(ficha, accion, () => this.facade.ejecutar(ficha.id, accion).pipe(
      tap({ next: (actualizada) => { resultado = actualizada; }, error: () => { fallo = true; } }),
    ));
    this.confirmar(data, ACCIONES_UI[accion].exito, () => this.mostrar(resultado), () => {
      // Canceló después de un error: la ficha pudo cambiar (o quedar a mitad de un atajo de dos pasos).
      if (fallo) this.mostrar(null);
    });
  }

  private rechazar(ficha: FichaLocalVM): void {
    void rechazarFicha({
      dialog: this.dialog, snackBar: this.snackBar, destroyRef: this.destroyRef, fuenteSimulada: this.fuenteSimulada,
      ficha, rechazar: (motivo) => this.facade.rechazar(ficha.id, motivo),
      alRechazar: (rechazada) => {
        this.fuente$.next(rechazada);
        // El botón que abrió el diálogo ya no está: el foco va al motivo, que es lo que cambió (WCAG 2.4.3).
        this.cdr.detectChanges();
        this.host.nativeElement.querySelector<HTMLElement>('[data-aviso="rechazada"]')?.focus();
      },
      alDesistirTrasFallo: () => this.mostrar(null),
    });
  }

  desactivar(ficha: FichaLocalVM): void {
    // Se relee: el backend decide el estado final (despublica si estaba publicada).
    this.confirmar(confirmDesactivar(ficha, () => this.facade.desactivar(ficha.id)), 'Ficha desactivada', () => this.mostrar(null));
  }

  /** Publicada pero desactivada: el workflow no la puede despublicar (409 `4077`); el `DELETE` sí. */
  despublicarInactiva(ficha: FichaLocalVM): void {
    this.confirmar(
      confirmDespublicarInactiva(ficha, () => this.facade.desactivar(ficha.id)), ACCIONES_UI.despublicar.exito, () => this.mostrar(null),
    );
  }

  /**
   * Muestra la ficha que dejó una acción (`null` = releerla) y, cuando está dibujada, lleva el foco a su título: el
   * botón que abrió el diálogo ya no está y el foco caería en `body` (WCAG 2.4.3). Si la relectura falla, a "Reintentar".
   */
  private mostrar(ficha: FichaLocalVM | null): void {
    this.fuente$.next(ficha);
    this.estado$
      .pipe(filter((estado) => estado.tipo !== 'cargando'), take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.cdr.detectChanges();
        if (this.membrete) this.membrete.enfocarTitulo();
        else this.host.nativeElement.querySelector<HTMLElement>('.load-state button')?.focus();
      });
  }

  private confirmar(confirmacion: ConfirmDialogData, exito: string, alConfirmar: () => void, alCancelar?: () => void): void {
    confirmarBaja({
      dialog: this.dialog,
      snackBar: this.snackBar,
      destroyRef: this.destroyRef,
      confirmacion,
      aviso: textoExito(exito, this.fuenteSimulada),
      alConfirmar,
      alCancelar,
    });
  }
}
