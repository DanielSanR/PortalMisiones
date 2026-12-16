import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, distinctUntilChanged, filter, map, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { NO_DISPONIBLE } from '@core/constants/textos.constants';
import { AsignacionVM, AsignacionesFacade } from '@features/asignaciones';
import { Carga, conCarga } from '@shared/utils/carga';
import { compararTexto } from '@shared/utils/lista-cliente';
import { RUTA_LISTA_ASIGNACIONES, soloLaAsignacion } from '@pages/tramites/asignaciones/asignaciones.rutas';
import { EstadoAsignacionComponent } from '../estado-asignacion/estado-asignacion.component';
import { RangoVigenciaComponent } from '../rango-vigencia/rango-vigencia.component';

/**
 * "Organismos asignados" del detalle de plantilla: quién la puede adoptar y en qué quedó. Componente hijo con su propio facade,
 * como `app-adopciones-de-plantilla` (quién ya la ofrece). El padre lo muestra solo con `READ_ADOPTION`.
 */
@Component({
  selector: 'app-asignaciones-de-plantilla',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, RouterLink, MatButtonModule, EstadoAsignacionComponent, RangoVigenciaComponent],
  templateUrl: './asignaciones-de-plantilla.component.html',
  styleUrl: './asignaciones-de-plantilla.component.scss',
})
export class AsignacionesDePlantillaComponent {
  private readonly facade = inject(AsignacionesFacade);
  private readonly plantillaId$ = new BehaviorSubject<string>('');
  private readonly recargar$ = new BehaviorSubject<void>(undefined);

  @Input({ required: true }) set plantillaId(valor: string) {
    this.plantillaId$.next(valor ?? '');
  }

  readonly rutaLista = RUTA_LISTA_ASIGNACIONES;
  readonly soloLaAsignacion = soloLaAsignacion;
  readonly sinOrganismo = `Organismo ${NO_DISPONIBLE.toLowerCase()}`;

  readonly estado$: Observable<Carga<AsignacionVM[]>> = combineLatest([
    this.plantillaId$.pipe(filter(Boolean), distinctUntilChanged()),
    this.recargar$,
  ]).pipe(
    switchMap(([id]) => this.facade.getDePlantilla(id).pipe(map(ordenar), conCarga())),
  );

  reintentar(): void {
    this.recargar$.next();
  }
}

/** Por organismo y, dentro de cada uno, por inicio de vigencia. */
function ordenar(asignaciones: AsignacionVM[]): AsignacionVM[] {
  return [...asignaciones].sort((a, b) =>
    compararTexto(a.organismoNombre, b.organismoNombre) || a.vigenteDesde.getTime() - b.vigenteDesde.getTime());
}
