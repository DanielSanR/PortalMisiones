import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY, Observable, ReplaySubject, catchError, combineLatest, delay, endWith, filter, finalize, firstValueFrom, ignoreElements, map, share,
  startWith, switchMap, tap,
} from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
  ASIGNAR_PLANTILLA_ACCESS, EDITAR_ASIGNACION_ACCESS, REVOCAR_ASIGNACION_ACCESS,
} from '@core/constants/policy-overrides.constants';
import { NO_DISPONIBLE } from '@core/constants/textos.constants';
import { AsignacionOpcion, AsignacionVM, AsignacionesFacade, EstadoAsignacion } from '@features/asignaciones';
import { RUTA_DETALLE_ADOPCION } from '@pages/tramites/adopciones/adopciones.rutas';
import { ActiveFiltersComponent, FiltroActivo } from '@shared/components/active-filters';
import { ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { ListSearchComponent } from '@shared/components/list-search';
import { RowAction, RowActionsComponent } from '@shared/components/row-actions';
import { SharedTableComponent, TableCellDirective, TableColumn } from '@shared/components/table';
import { AtajoDirective } from '@shared/directives/atajo.directive';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import { PageActionsDirective } from '@shared/directives/page-actions.directive';
import { UnavailableDirective } from '@shared/directives/unavailable.directive';
import { abrirFormDialog } from '@shared/utils/abrir-form-dialog';
import { avisarExito } from '@shared/utils/avisos';
import { confirmarBaja } from '@shared/utils/confirmar-baja';
import { DialogoEnLista } from '@shared/utils/dialogo-en-lista';
import { enfocarTrasEliminar, indiceDeFilaActiva } from '@shared/utils/foco-lista';
import { ListaCliente, TextosDeVacio, compararTexto } from '@shared/utils/lista-cliente';
import { dialogoDeAsignacion } from '../asignacion-dialogo';
import {
  ESTADOS_DE_ASIGNACION, MOTIVO_SIN_ORGANISMOS, confirmAdoptar, confirmReactivar, confirmRevocar, motivoDeNoAdoptar, nombreDeAsignacion,
} from '../asignacion-textos';
import { PARAM_ASIGNACION, PARAM_PLANTILLA } from '../asignaciones.rutas';
import { EstadoAsignacionComponent } from '../components/estado-asignacion/estado-asignacion.component';
import { RangoVigenciaComponent } from '../components/rango-vigencia/rango-vigencia.component';

/** Lo que filtra la lista. `asignacionId` y `plantillaId` llegan por la URL, desde los enlaces de otras pantallas. */
interface FiltrosDeAsignaciones {
  estado: EstadoAsignacion | '';
  organismoId: string;
  asignacionId: string;
  plantillaId: string;
  soloDelOrganismo: boolean;
  organismos: AsignacionOpcion[];
}

const VACIO: TextosDeVacio = {
  emptyTitle: 'Todavía no hay asignaciones',
  emptyMessage: 'Al asignarle una plantilla provincial a un organismo, el organismo la puede adoptar y ofrecer como trámite.',
  emptyActionLabel: 'Asignar plantilla',
};
const VACIO_DE_ORGANISMO: TextosDeVacio = {
  emptyTitle: 'Tu organismo no tiene plantillas asignadas',
  emptyMessage: 'Cuando le asignen una plantilla provincial a tu organismo, aparece acá para adoptarla mientras esté vigente.',
  emptyActionLabel: '',
};
const SIN_RESULTADOS: TextosDeVacio = {
  emptyTitle: 'Sin resultados',
  emptyMessage: 'Ninguna asignación coincide con la búsqueda o los filtros aplicados.',
  emptyActionLabel: 'Limpiar filtros',
};

/**
 * Asignaciones de plantillas a organismos. Quien asigna (rol y permiso) las crea, les cambia la vigencia, las revoca y las
 * reactiva; quien adopta (`CREATE_ADOPTION`) las convierte en un trámite del organismo. Con alcance de organismo el backend
 * solo lista las vigentes del propio. Búsqueda, filtros, orden y paginado son client-side sobre `asignaciones$`.
 */
@Component({
  selector: 'app-asignaciones-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatSelectModule, MatSnackBarModule,
    SharedTableComponent, TableCellDirective, RowActionsComponent, ListSearchComponent, ActiveFiltersComponent, AtajoDirective,
    HasPermissionDirective, PageActionsDirective, UnavailableDirective, EstadoAsignacionComponent, RangoVigenciaComponent,
  ],
  templateUrl: './asignaciones-list.component.html',
  styleUrl: './asignaciones-list.component.scss',
})
export class AsignacionesListComponent implements OnInit {
  private readonly facade = inject(AsignacionesFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly asignarAccess = ASIGNAR_PLANTILLA_ACCESS;
  readonly noDisponible = NO_DISPONIBLE;
  readonly estados = ESTADOS_DE_ASIGNACION;
  /** Por qué no se puede asignar, o `false` si se puede. */
  readonly asignarBloqueado$ = this.facade.puedeElegirOrganismo$.pipe(map((puede) => (puede ? false : MOTIVO_SIN_ORGANISMOS)));

  /** '' = todos. */
  readonly estadoCtrl = new FormControl<EstadoAsignacion | ''>('', { nonNullable: true });
  readonly organismoCtrl = new FormControl('', { nonNullable: true });

  /** Organismos con nombre que aparecen en la lista (sin `READ_ORGANISM` no hay filtro que ofrecer). */
  readonly organismos$ = this.facade.asignaciones$.pipe(map(organismosDeFiltro));

  private readonly dialogo = new DialogoEnLista<AsignacionVM, AsignacionVM>({
    abrir: (asignacion) => abrirFormDialog(this.dialog, dialogoDeAsignacion(this.facade, asignacion)),
    buscar: async (id) => (await firstValueFrom(this.facade.asignaciones$)).find((fila) => fila.id === id),
    alGuardar: (_guardada, asignacion) => avisarExito(this.snackBar, asignacion ? 'Vigencia actualizada' : 'Plantilla asignada'),
    noEncontrada: 'No encontramos esa asignación. Puede que el enlace esté mal escrito.',
  });

  readonly lista = new ListaCliente<AsignacionVM, FiltrosDeAsignaciones>({
    fuente$: this.facade.asignaciones$,
    cargar: () => this.facade.loadAsignaciones(),
    buscarEn: (a) => [a.plantillaTitulo, a.organismoNombre],
    comparar,
    filtros$: combineLatest([
      this.estadoCtrl.valueChanges.pipe(startWith(this.estadoCtrl.value)),
      this.organismoCtrl.valueChanges.pipe(startWith(this.organismoCtrl.value)),
      this.route.queryParamMap,
      this.facade.soloDelOrganismo$,
      this.organismos$,
    ]).pipe(
      map(([estado, organismoId, params, soloDelOrganismo, organismos]): FiltrosDeAsignaciones => ({
        estado, organismoId, soloDelOrganismo, organismos,
        asignacionId: params.get(PARAM_ASIGNACION) ?? '', plantillaId: params.get(PARAM_PLANTILLA) ?? '',
      })),
    ),
    filtrar: (buscadas, f) => buscadas.filter((a) => (!f.estado || a.estado === f.estado)
      && (!f.organismoId || a.organismoId === f.organismoId)
      && (!f.asignacionId || a.id === f.asignacionId)
      && (!f.plantillaId || a.plantillaId === f.plantillaId)),
    filtrosActivos,
    limpiarFiltros: () => {
      this.estadoCtrl.setValue('');
      this.organismoCtrl.setValue('');
      this.quitarDeLaUrl(PARAM_ASIGNACION, PARAM_PLANTILLA);
    },
    quitarFiltro: (clave) => {
      if (clave === 'estado') this.estadoCtrl.setValue('');
      else if (clave === 'organismo') this.organismoCtrl.setValue('');
      else this.quitarDeLaUrl(clave);
    },
    extras: ({ hayFiltros, filtros }) => (hayFiltros ? SIN_RESULTADOS : filtros.soloDelOrganismo ? VACIO_DE_ORGANISMO : VACIO),
    alCargar: (lista) => this.dialogo.listaLista(lista),
  });

  readonly columns: TableColumn<AsignacionVM>[] = [
    { key: 'plantilla', label: 'Plantilla', sortable: true },
    { key: 'organismo', label: 'Organismo', sortable: true, hideOnMobile: true },
    { key: 'vigencia', label: 'Vigencia', sortable: true, hideOnMobile: true },
    { key: 'estado', label: 'Estado', sortable: true, width: '130px', hideOnMobile: true },
    { key: 'acciones', label: 'Acciones', width: '190px' },
  ];

  ngOnInit(): void {
    this.lista.cargar();
    // Un organismo elegido que ya no está en la lista deja de filtrar (el vacío de una recarga no cuenta).
    this.organismos$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((organismos) => {
        const elegido = this.organismoCtrl.value;
        if (!elegido || this.lista.cargando || !organismos.length) return;
        if (!organismos.some((o) => o.id === elegido)) this.organismoCtrl.setValue('');
      });
  }

  onCreate(): void {
    void this.dialogo.abrir(null);
  }

  onEmptyAction(): void {
    this.lista.accionDeVacio(() => this.onCreate());
  }

  /** Lo que sigue para esa asignación: adoptarla, ver el trámite que salió de ella, darle otra vigencia o reactivarla. */
  accionPrincipal(asignacion: AsignacionVM): RowAction | null {
    switch (asignacion.estado) {
      case 'pendiente':
      case 'programada': return this.accionAdoptar(asignacion);
      case 'adoptada': return this.accionVerTramite(asignacion);
      case 'vencida': return this.accionCambiarVigencia(asignacion);
      case 'revocada': return {
        label: 'Reactivar',
        icon: 'arrow-counter-clockwise',
        rule: EDITAR_ASIGNACION_ACCESS,
        ariaLabel: `Reactivar la asignación de ${nombreDeAsignacion(asignacion)}`,
        run: () => this.onReactivar(asignacion),
      };
    }
  }

  accionesDe(asignacion: AsignacionVM): RowAction[] {
    if (asignacion.estado === 'revocada') return [];
    // La acción que no es la principal: una vencida puede seguir adoptada.
    const otra = asignacion.estado === 'vencida' ? this.accionVerTramite(asignacion) : this.accionCambiarVigencia(asignacion);
    return [
      ...(otra ? [otra] : []),
      {
        label: 'Revocar',
        icon: 'prohibit',
        rule: REVOCAR_ASIGNACION_ACCESS,
        danger: true,
        ariaLabel: `Revocar la asignación de ${nombreDeAsignacion(asignacion)}`,
        run: () => this.onRevocar(asignacion),
      },
    ];
  }

  onAdoptar(asignacion: AsignacionVM): void {
    let tramiteId = '';
    const adoptar = (): Observable<string> => this.facade.adoptar(asignacion.id).pipe(tap((id) => { tramiteId = id; }));
    this.confirmar(asignacion, (accion) => confirmAdoptar(asignacion, accion), adoptar, 'Plantilla adoptada', () => {
      void this.router.navigate([RUTA_DETALLE_ADOPCION, tramiteId]);
    });
  }

  onRevocar(asignacion: AsignacionVM): void {
    this.confirmar(asignacion, (accion) => confirmRevocar(asignacion, accion), () => this.facade.revocar(asignacion.id), 'Asignación revocada');
  }

  onReactivar(asignacion: AsignacionVM): void {
    this.confirmar(asignacion, (accion) => confirmReactivar(asignacion, accion), () => this.facade.reactivar(asignacion.id), 'Asignación reactivada');
  }

  private accionAdoptar(asignacion: AsignacionVM): RowAction {
    const motivo = motivoDeNoAdoptar(asignacion);
    return {
      label: 'Adoptar',
      icon: 'check-circle',
      permission: 'CREATE_ADOPTION',
      ariaLabel: `Adoptar ${nombreDeAsignacion(asignacion)}`,
      ...(motivo ? { disabled: true, disabledReason: motivo } : {}),
      run: () => this.onAdoptar(asignacion),
    };
  }

  /** `null` si no está adoptada o no se pudo saber cuál es su trámite. */
  private accionVerTramite(asignacion: AsignacionVM): RowAction | null {
    const { tramiteId } = asignacion;
    if (!tramiteId) return null;
    return {
      label: 'Ver trámite',
      icon: 'eye',
      permission: 'READ_ADOPTION',
      ariaLabel: `Ver trámite del organismo: ${nombreDeAsignacion(asignacion)}`,
      run: () => void this.router.navigate([RUTA_DETALLE_ADOPCION, tramiteId]),
    };
  }

  private accionCambiarVigencia(asignacion: AsignacionVM): RowAction {
    return {
      label: 'Cambiar vigencia',
      icon: 'calendar-blank',
      rule: EDITAR_ASIGNACION_ACCESS,
      ariaLabel: `Cambiar vigencia de la asignación de ${nombreDeAsignacion(asignacion)}`,
      run: () => void this.dialogo.abrir(asignacion),
    };
  }

  /**
   * Confirma una acción sobre una fila que queda en la lista. Si se cierra sin éxito después de intentarla, la relee: un rechazo
   * dice que algo cambió, y una que se dejó de esperar el backend la termina igual (por eso se espera su respuesta).
   */
  private confirmar(
    asignacion: AsignacionVM, datos: (accion: () => Observable<unknown>) => ConfirmDialogData,
    accion: () => Observable<unknown>, aviso: string, alConfirmar?: () => void,
  ): void {
    const indice = indiceDeFilaActiva(this.host);
    const ocupado = this.lista.ocupar(asignacion.id);
    let intento$: Observable<unknown> | null = null;
    confirmarBaja({
      dialog: this.dialog,
      snackBar: this.snackBar,
      destroyRef: this.destroyRef,
      confirmacion: datos(() => (intento$ = unaSolaVez(accion()))),
      aviso,
      ocupado,
      foco: { host: this.host },
      alConfirmar,
      alCancelar: () => {
        if (!intento$) return;
        // Cancelar liberó la fila, pero el pedido sigue: hasta saber cómo quedó, no se ofrece repetirlo.
        ocupado(true);
        // El diálogo ya devolvió el foco a la fila; se lo busca solo si la relectura se llevó el control que lo tenía.
        intento$
          .pipe(
            ignoreElements(), catchError(() => EMPTY), endWith(null), switchMap(() => this.facade.releer(asignacion.id)),
            finalize(() => ocupado(false)), delay(0), filter(() => document.activeElement === document.body), takeUntilDestroyed(this.destroyRef),
          )
          .subscribe(() => enfocarTrasEliminar(this.host, indice, this.destroyRef));
      },
    });
  }

  private quitarDeLaUrl(...params: string[]): void {
    const { queryParamMap } = this.route.snapshot;
    if (!params.some((param) => queryParamMap.has(param))) return;
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: Object.fromEntries(params.map((param) => [param, null])), queryParamsHandling: 'merge',
    });
  }
}

/** Hace el pedido una sola vez y recuerda cómo terminó (también un rechazo): dejar de esperarlo no lo corta. */
function unaSolaVez<T>(pedido$: Observable<T>): Observable<T> {
  return pedido$.pipe(share({
    connector: () => new ReplaySubject<T>(1), resetOnError: false, resetOnComplete: false, resetOnRefCountZero: false,
  }));
}

const ordenDeEstado = (estado: EstadoAsignacion): number => ESTADOS_DE_ASIGNACION.findIndex((e) => e.valor === estado);

function comparar(a: AsignacionVM, b: AsignacionVM, columna: string): number {
  switch (columna) {
    case 'plantilla': return compararTexto(a.plantillaTitulo, b.plantillaTitulo);
    case 'organismo': return compararTexto(a.organismoNombre, b.organismoNombre);
    case 'vigencia': return a.vigenteDesde.getTime() - b.vigenteDesde.getTime();
    case 'estado': return ordenDeEstado(a.estado) - ordenDeEstado(b.estado);
    default: return 0;
  }
}

function filtrosActivos(filtros: FiltrosDeAsignaciones, items: AsignacionVM[]): FiltroActivo[] {
  const { estado, organismoId, asignacionId, plantillaId, organismos } = filtros;
  const activos: FiltroActivo[] = [];
  if (estado) activos.push({ clave: 'estado', etiqueta: `Estado: ${ESTADOS_DE_ASIGNACION[ordenDeEstado(estado)].etiqueta}` });
  if (organismoId) {
    activos.push({ clave: 'organismo', etiqueta: `Organismo: ${organismos.find((o) => o.id === organismoId)?.nombre ?? NO_DISPONIBLE}` });
  }
  if (asignacionId) activos.push({ clave: PARAM_ASIGNACION, etiqueta: 'Una sola asignación' });
  if (plantillaId) {
    const titulo = items.find((a) => a.plantillaId === plantillaId)?.plantillaTitulo;
    activos.push({ clave: PARAM_PLANTILLA, etiqueta: titulo ? `Plantilla: ${titulo}` : 'Una sola plantilla' });
  }
  return activos;
}

/** Organismos con nombre que tienen al menos una asignación, sin repetir y ordenados. */
function organismosDeFiltro(asignaciones: AsignacionVM[]): AsignacionOpcion[] {
  const organismos = new Map<string, string>();
  for (const a of asignaciones) {
    if (a.organismoNombre) organismos.set(a.organismoId, a.organismoNombre);
  }
  return [...organismos].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => compararTexto(a.nombre, b.nombre));
}
