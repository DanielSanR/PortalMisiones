import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, LOCALE_ID, OnInit, ViewChild, inject } from '@angular/core';
import { AsyncPipe, DatePipe, LowerCasePipe, formatDate } from '@angular/common';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, catchError, combineLatest, map, of, scan, shareReplay, startWith, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { SharedTableComponent, TableCellDirective, TableColumn, TablePageEvent } from '@shared/components/table';
import { ActiveFiltersComponent, FiltroActivo } from '@shared/components/active-filters';
import { provideFechaArDatepicker } from '@shared/adapters/fecha-ar-date-adapter';
import { conCarga } from '@shared/utils/carga';
import {
  AuditoriaFacade, ConsultaDeAuditoria, EventoDeAuditoriaVM, FiltrosDeAuditoria, PaginaDeAuditoriaVM,
} from '@features/auditoria';
import { CuentaFacade } from '@features/cuenta';
import { AccionLabelPipe } from '../components/accion-label/accion-label.pipe';
import { AuditoriaDetailDialogComponent, DetalleDeAuditoriaData } from '../dialog/auditoria-detail-dialog.component';
import {
  ACCIONES, DirectorioDeActores, TIPOS_DE_REGISTRO, nombreDeAccion, nombreDeActor, nombreDeRegistro, nombreDeTipo,
} from '../auditoria-textos';

type Filtro = keyof FiltrosDeAuditoria;

/** Un evento con los textos de su fila ya resueltos. */
interface FilaDeAuditoria extends EventoDeAuditoriaVM {
  tipoNombre: string;
  registro: string;
  actor: string;
}

interface Resultado extends PaginaDeAuditoriaVM {
  cargando: boolean;
  error: boolean;
}

const SIN_RESULTADO: Resultado = { eventos: [], total: 0, cargando: true, error: false };

/** "Desde" posterior a "Hasta": el backend lo rechaza (400), así que no se consulta. */
function rangoOrdenado(form: AbstractControl<{ desde: Date | null; hasta: Date | null }>): ValidationErrors | null {
  const { desde, hasta } = form.value;
  return desde && hasta && desde > hasta ? { rangoInvertido: true } : null;
}

/**
 * Auditoría: lista de solo lectura, con filtros y paginado del lado del servidor (no va sobre `ListaCliente`). La
 * consulta vigente es `consulta$`; la tabla, los chips y el contador muestran siempre lo aplicado, no lo que se está
 * escribiendo. Los filtros son los del endpoint: no hay búsqueda por texto.
 */
@Component({
  selector: 'app-auditoria-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFechaArDatepicker()],
  imports: [
    AsyncPipe,
    DatePipe,
    LowerCasePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
    ActiveFiltersComponent,
    SharedTableComponent,
    TableCellDirective,
    AccionLabelPipe,
  ],
  templateUrl: './auditoria-list.component.html',
  styleUrl: './auditoria-list.component.scss',
})
export class AuditoriaListComponent implements OnInit {
  private readonly facade = inject(AuditoriaFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  @ViewChild('resultados') private resultados?: ElementRef<HTMLElement>;

  readonly fuenteSimulada = this.facade.fuenteSimulada;
  readonly tipos = TIPOS_DE_REGISTRO;
  readonly acciones = ACCIONES;

  readonly columns: TableColumn<FilaDeAuditoria>[] = [
    { key: 'registro', label: 'Registro' },
    { key: 'accion', label: 'Acción', width: '180px' },
    { key: 'actor', label: 'Usuario', hideOnMobile: true },
    { key: 'fecha', label: 'Fecha y hora', width: '160px', hideOnMobile: true },
    { key: 'detalle', label: '', width: '56px' },
  ];

  readonly filterForm = new FormGroup({
    tipo: new FormControl('', { nonNullable: true }),
    accion: new FormControl('', { nonNullable: true }),
    actorId: new FormControl('', { nonNullable: true }),
    desde: new FormControl<Date | null>(null),
    hasta: new FormControl<Date | null>(null),
  }, { validators: rangoOrdenado });

  /** Consulta aplicada. Volver a emitirla la repite ("Reintentar"). El tamaño inicial es la preferencia "Filas por página". */
  private readonly consulta$ = new BehaviorSubject<ConsultaDeAuditoria>({
    filtros: {}, pagina: 0, tamano: inject(CuentaFacade).filasPorPagina,
  });

  /** `switchMap` descarta la respuesta de una consulta que ya no es la vigente. Al cambiar de página se sigue viendo la anterior. */
  private readonly resultado$ = this.consulta$.pipe(
    switchMap((consulta) => this.facade.buscar(consulta).pipe(
      map((pagina): Partial<Resultado> => ({ ...pagina, cargando: false, error: false })),
      catchError(() => of<Partial<Resultado>>({ ...SIN_RESULTADO, cargando: false, error: true })),
      startWith<Partial<Resultado>>({ cargando: true, error: false }),
    )),
    scan((previo, cambio): Resultado => ({ ...previo, ...cambio }), SIN_RESULTADO),
  );

  private readonly pedirActores$ = new BehaviorSubject<void>(undefined);
  readonly directorio$: Observable<DirectorioDeActores> = this.pedirActores$.pipe(
    switchMap(() => this.facade.getActores().pipe(conCarga())),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly vista$ = combineLatest([this.consulta$, this.resultado$, this.directorio$]).pipe(
    map(([{ filtros, pagina, tamano }, resultado, directorio]) => {
      const filtrosActivos = this.chips(filtros, directorio);
      return {
        ...resultado,
        filas: resultado.eventos.map((evento) => this.fila(evento, directorio)),
        pagina,
        tamano,
        filtrosActivos,
        contador: this.contador(resultado),
        hayFiltros: filtrosActivos.length > 0,
        actores: directorio.tipo === 'ok' ? directorio.valor : [],
        sinActores: directorio.tipo === 'error',
      };
    }),
  );

  ngOnInit(): void {
    this.filterForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.aplicarFiltros());
  }

  /** Otro filtro es otra lista: empieza por su primera página. */
  private aplicarFiltros(): void {
    const v = this.filterForm.getRawValue();
    const filtros: FiltrosDeAuditoria = {
      tipo: v.tipo || undefined,
      accion: v.accion || undefined,
      actorId: v.actorId || undefined,
      ...this.fechasAplicables(),
    };
    // Escribir una fecha emite en cada tecla, aunque el filtro siga siendo el mismo.
    if (JSON.stringify(filtros) === JSON.stringify(this.consulta$.value.filtros)) return;
    this.consulta$.next({ ...this.consulta$.value, filtros, pagina: 0 });
  }

  /**
   * Las fechas que se pueden consultar: una mal escrita conserva la ya aplicada, y si el rango queda invertido se
   * conservan las dos. Así un error de fechas no frena a los otros filtros.
   */
  private fechasAplicables(): Pick<FiltrosDeAuditoria, 'desde' | 'hasta'> {
    const { desde, hasta } = this.filterForm.controls;
    const aplicados = this.consulta$.value.filtros;
    const fechas = {
      desde: desde.invalid ? aplicados.desde : desde.value ?? undefined,
      hasta: hasta.invalid ? aplicados.hasta : hasta.value ?? undefined,
    };
    const invertido = fechas.desde && fechas.hasta && fechas.desde > fechas.hasta;
    return invertido ? { desde: aplicados.desde, hasta: aplicados.hasta } : fechas;
  }

  onPageChange({ pageIndex, pageSize }: TablePageEvent): void {
    this.consulta$.next({ ...this.consulta$.value, pagina: pageIndex, tamano: pageSize });
  }

  /** "Reintentar" desaparece al usarlo: el foco pasa a la zona de resultados, donde va a aparecer la respuesta. */
  reintentar(): void {
    this.resultados?.nativeElement.focus();
    this.consulta$.next(this.consulta$.value);
  }

  reintentarActores(): void {
    this.enfocarFiltro('actorId');
    this.pedirActores$.next();
  }

  /** El chip desaparece: el foco va al control de ese filtro. */
  quitarFiltro(clave: string): void {
    this.filterForm.get(clave)?.reset();
    this.enfocarFiltro(clave as Filtro);
  }

  limpiarFiltros(): void {
    this.filterForm.reset();
    this.enfocarFiltro('tipo');
  }

  onViewDetail(evento: EventoDeAuditoriaVM): void {
    this.dialog.open<AuditoriaDetailDialogComponent, DetalleDeAuditoriaData>(AuditoriaDetailDialogComponent, {
      data: { evento, directorio$: this.directorio$ },
      panelClass: 'custom-modal-panel',
    });
  }

  private enfocarFiltro(filtro: Filtro): void {
    this.host.querySelector<HTMLElement>(`#auditlist-${filtro}`)?.focus();
  }

  /** Sin respuesta todavía, o si falló, no hay total que contar: "0 registros" sería falso. */
  private contador({ cargando, error, total, eventos }: Resultado): string {
    if (error || (cargando && !eventos.length)) return '';
    return total === 1 ? '1 registro' : `${total} registros`;
  }

  private fila(evento: EventoDeAuditoriaVM, directorio: DirectorioDeActores): FilaDeAuditoria {
    return {
      ...evento,
      tipoNombre: nombreDeTipo(evento.tipo),
      registro: nombreDeRegistro(evento, directorio) ?? 'Sin nombre',
      actor: nombreDeActor(evento.actorId, directorio),
    };
  }

  private chips(f: FiltrosDeAuditoria, directorio: DirectorioDeActores): FiltroActivo[] {
    const fecha = (dia: Date): string => formatDate(dia, 'dd/MM/yyyy', this.locale);
    const chips: (FiltroActivo & { clave: Filtro } | undefined | '')[] = [
      f.tipo && { clave: 'tipo', etiqueta: `Tipo: ${nombreDeTipo(f.tipo)}` },
      f.accion && { clave: 'accion', etiqueta: `Acción: ${nombreDeAccion(f.accion)}` },
      f.actorId && { clave: 'actorId', etiqueta: `Usuario: ${nombreDeActor(f.actorId, directorio)}` },
      f.desde && { clave: 'desde', etiqueta: `Desde: ${fecha(f.desde)}` },
      f.hasta && { clave: 'hasta', etiqueta: `Hasta: ${fecha(f.hasta)}` },
    ];
    return chips.filter((chip): chip is FiltroActivo & { clave: Filtro } => !!chip);
  }
}
