import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, combineLatest, distinctUntilChanged, map, skip, startWith } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MODERAR_FEEDBACK_ACCESS } from '@core/constants/policy-overrides.constants';
import { SharedTableComponent, TableCellDirective, TableColumn } from '@shared/components/table';
import { ActiveFiltersComponent, FiltroActivo } from '@shared/components/active-filters';
import { FilterTabsComponent, FilterTabOption } from '@shared/components/filter-tabs';
import { ListSearchComponent } from '@shared/components/list-search';
import { RowAction, RowActionsComponent } from '@shared/components/row-actions';
import { confirmarBaja } from '@shared/utils/confirmar-baja';
import { enfocarTrasEliminar, indiceDeFilaActiva } from '@shared/utils/foco-lista';
import { ListaCliente, TextosDeVacio, compararTexto } from '@shared/utils/lista-cliente';
import { DecisionDeModeracion, EstadoDeOpinion, FeedbackFacade, OpinionVM } from '@features/feedback';
import { errorDeModerar, esOpinionDesactualizada } from '../feedback-accion-error';
import { BANDEJAS, DECISIONES_DE, DECISIONES_UI, avisoDeNombres, citaDe, confirmacionDeModerar, datosDe } from './feedback-moderacion';

/** Un comentario que pasa de esto se muestra recortado, con un botón para leerlo entero. Uno más corto nunca se recorta. */
const LARGO_COLAPSADO = 150;
const RENGLONES_COLAPSADO = 2;

type Valoracion = '' | 'util' | 'no-util';

interface FiltrosDeBandeja {
  /** Los resuelve el servidor: cambiarlos vuelve a pedir la lista. */
  estado: EstadoDeOpinion;
  organismoId: string;
  /** Se resuelve acá, sobre todo lo que trajo el servidor. */
  valoracion: Valoracion;
  organismos: { id: string; nombre: string }[];
}

/**
 * Feedback ciudadano: bandeja de moderación. El servidor devuelve completas (sin paginar) las opiniones de un estado y,
 * si se elige, de un organismo; la búsqueda, la valoración, el orden y el paginado se resuelven sobre todo eso.
 *
 * Quien no puede leer fichas u organismos (hoy, ADMIN_BACKOFFICE) modera igual, sin esos nombres: la pantalla lo avisa.
 * Quién moderó no se muestra: el backend entrega un id sin nombre.
 */
@Component({
  selector: 'app-feedback-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSnackBarModule,
    SharedTableComponent,
    TableCellDirective,
    RowActionsComponent,
    FilterTabsComponent,
    ActiveFiltersComponent,
    ListSearchComponent,
  ],
  templateUrl: './feedback-list.component.html',
  styleUrl: './feedback-list.component.scss',
})
export class FeedbackListComponent implements OnInit {
  private readonly facade = inject(FeedbackFacade);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  @ViewChild('resultados') private resultados?: ElementRef<HTMLElement>;

  readonly fuenteSimulada = this.facade.fuenteSimulada;
  readonly tabs: FilterTabOption[] = BANDEJAS.map(({ estado, nombre }) => ({ value: estado, label: nombre }));

  readonly estado$ = new BehaviorSubject<EstadoDeOpinion>('PENDING');
  readonly organismoCtrl = new FormControl('', { nonNullable: true });
  readonly valoracionCtrl = new FormControl<Valoracion>('', { nonNullable: true });

  private readonly organismo$ = this.organismoCtrl.valueChanges.pipe(startWith(''), distinctUntilChanged());
  private readonly valoracion$ = this.valoracionCtrl.valueChanges.pipe(startWith<Valoracion>(''));
  /** Los nombres se leen al entrar; cambiar de bandeja o de organismo no los vuelve a pedir. */
  private entrando = true;

  readonly lista = new ListaCliente<OpinionVM, FiltrosDeBandeja>({
    fuente$: this.facade.opiniones$,
    cargar: () => {
      const releerNombres = this.entrando;
      this.entrando = false;
      return this.facade.cargar(
        { estado: this.estado$.value, organismoId: this.organismoCtrl.value || undefined }, releerNombres,
      );
    },
    buscarEn: (o) => [o.comentario, o.tramiteTitulo, o.fichaSlug, o.localidadNombre, o.organismoNombre],
    comparar: (a, b, columna) => (columna === 'fecha'
      ? (a.recibida?.getTime() ?? 0) - (b.recibida?.getTime() ?? 0)
      : compararTexto(a.tramiteTitulo ?? a.fichaSlug, b.tramiteTitulo ?? b.fichaSlug)),
    filtros$: combineLatest([this.estado$, this.organismo$, this.valoracion$, this.facade.nombres$]).pipe(
      map(([estado, organismoId, valoracion, nombres]): FiltrosDeBandeja =>
        ({ estado, organismoId, valoracion, organismos: nombres?.opcionesDeOrganismo ?? [] })),
    ),
    filtrar: (opiniones, { valoracion }) =>
      (valoracion ? opiniones.filter((o) => o.esUtil === (valoracion === 'util')) : opiniones),
    filtrosActivos: (filtros) => this.chips(filtros),
    quitarFiltro: (clave) => (clave === 'organismo' ? this.organismoCtrl : this.valoracionCtrl).reset(),
    limpiarFiltros: () => {
      this.organismoCtrl.reset();
      this.valoracionCtrl.reset();
    },
    extras: ({ hayFiltros, filtros }) => this.textosDeVacio(hayFiltros, filtros.estado),
  });

  readonly vista$ = combineLatest([this.lista.vista$, this.facade.nombres$]).pipe(
    map(([vista, nombres]) => ({
      ...vista,
      // Sin respuesta todavía, o si falló, no hay total que contar: "0 opiniones" sería falso.
      contador: vista.cargando || vista.error ? '' : vista.total === 1 ? '1 opinión' : `${vista.total} opiniones`,
      avisoNombres: avisoDeNombres(nombres),
    })),
  );

  readonly columns: TableColumn<OpinionVM>[] = [
    { key: 'valoracion', label: 'Valoración', width: '110px', hideOnMobile: true },
    { key: 'comentario', label: 'Comentario' },
    { key: 'tramite', label: 'Trámite', sortable: true, hideOnMobile: true },
    { key: 'fecha', label: 'Recibida', sortable: true, width: '150px', hideOnMobile: true },
    { key: 'acciones', label: 'Acciones', width: '140px' },
  ];

  /** Comentarios que se abrieron para leer enteros (por id de opinión). */
  private readonly expandidos = new Set<string>();

  ngOnInit(): void {
    this.lista.cargar();
    combineLatest([this.estado$, this.organismo$])
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.lista.cargar());
  }

  cambiarBandeja(estado: string): void {
    if (estado !== this.estado$.value) this.estado$.next(estado as EstadoDeOpinion);
  }

  /** Lo que tenía el foco ("Reintentar", el botón de una fila) desaparece: pasa a la zona de resultados, donde va a aparecer la respuesta. */
  reintentar(): void {
    this.resultados?.nativeElement.focus();
    this.lista.cargar();
  }

  /** El chip desaparece: el foco va al control de ese filtro. */
  quitarFiltro(clave: string): void {
    this.lista.quitar(clave);
    this.enfocar(clave === 'search' ? '.list-search__input' : `#feedlist-${clave}`);
  }

  limpiarFiltros(): void {
    this.lista.limpiar();
    this.enfocar('.list-search__input');
  }

  accionPrincipal(opinion: OpinionVM): RowAction {
    return this.accion(opinion, DECISIONES_DE[opinion.estado][0]);
  }

  otrasAcciones(opinion: OpinionVM): RowAction[] {
    return DECISIONES_DE[opinion.estado].slice(1).map((decision) => this.accion(opinion, decision));
  }

  moderar(opinion: OpinionVM, decision: DecisionDeModeracion): void {
    const indice = indiceDeFilaActiva(this.host);
    let intentada = false;
    let desactualizada = false;
    confirmarBaja({
      dialog: this.dialog,
      snackBar: this.snackBar,
      destroyRef: this.destroyRef,
      confirmacion: {
        ...confirmacionDeModerar(opinion, decision),
        confirmAction: () => {
          intentada = true;
          return this.facade.moderar(opinion, decision);
        },
        errorDeAccion: (err) => {
          desactualizada ||= esOpinionDesactualizada(err);
          return errorDeModerar(err);
        },
      },
      aviso: DECISIONES_UI[decision].aviso,
      ocupado: this.lista.ocupar(opinion.id),
      foco: { host: this.host },
      alCancelar: () => {
        if (desactualizada) {
          this.facade.quitar(opinion.id);
          enfocarTrasEliminar(this.host, indice, this.destroyRef);
        } else if (intentada) {
          // Canceló con el pedido en vuelo, o falló: el servidor pudo haberla moderado igual. La lista lo dice.
          this.reintentar();
        }
      },
    });
  }

  esLargo(comentario: string): boolean {
    return comentario.length > LARGO_COLAPSADO || comentario.split('\n').length > RENGLONES_COLAPSADO;
  }

  estaExpandido({ id }: OpinionVM): boolean {
    return this.expandidos.has(id);
  }

  alternarComentario({ id }: OpinionVM): void {
    if (!this.expandidos.delete(id)) this.expandidos.add(id);
  }

  private accion(opinion: OpinionVM, decision: DecisionDeModeracion): RowAction {
    const { label, icon } = DECISIONES_UI[decision];
    return {
      label,
      icon,
      danger: decision === 'rechazar',
      rule: MODERAR_FEEDBACK_ACCESS,
      ariaLabel: `${label} la opinión ${citaDe(opinion)}${datosDe(opinion)}`,
      run: () => this.moderar(opinion, decision),
    };
  }

  private enfocar(selector: string): void {
    this.host.querySelector<HTMLElement>(selector)?.focus();
  }

  /** La bandeja elegida no es un filtro que se pueda quitar: siempre hay una. */
  private chips({ organismoId, valoracion, organismos }: FiltrosDeBandeja): FiltroActivo[] {
    const chips: FiltroActivo[] = [];
    if (organismoId) {
      chips.push({ clave: 'organismo', etiqueta: `Organismo: ${organismos.find((o) => o.id === organismoId)?.nombre ?? 'elegido'}` });
    }
    if (valoracion) chips.push({ clave: 'valoracion', etiqueta: `Valoración: ${valoracion === 'util' ? 'Útil' : 'No útil'}` });
    return chips;
  }

  private textosDeVacio(hayFiltros: boolean, estado: EstadoDeOpinion): TextosDeVacio {
    const bandeja = BANDEJAS.find((b) => b.estado === estado)!;
    return hayFiltros
      ? {
        emptyTitle: 'Sin resultados',
        emptyMessage: `Ninguna opinión de «${bandeja.nombre}» coincide con la búsqueda o los filtros.`,
        emptyActionLabel: 'Limpiar filtros',
      }
      : { emptyTitle: bandeja.vacio, emptyMessage: bandeja.detalle, emptyActionLabel: '' };
  }
}
