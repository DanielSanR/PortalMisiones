import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, distinctUntilChanged, filter, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { tipoDeErrorHttp } from '@core/utils/http-error-text.utils';
import { AsignacionVM, AsignacionesFacade } from '@features/asignaciones';
import { Carga, conCarga } from '@shared/utils/carga';
import { RUTA_LISTA_ASIGNACIONES, soloLaAsignacion } from '@pages/tramites/asignaciones/asignaciones.rutas';
import { EstadoAsignacionComponent } from '../estado-asignacion/estado-asignacion.component';
import { RangoVigenciaComponent } from '../rango-vigencia/rango-vigencia.component';

/**
 * De qué asignación salió un trámite del organismo, para su detalle: estado, vigencia y enlace. El organismo solo puede leer las
 * vigentes: si el backend no se la muestra, se dice (sin afirmar por qué: no lo informa) en vez de enlazar a una lista vacía.
 */
@Component({
  selector: 'app-asignacion-de-adopcion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, RouterLink, MatButtonModule, EstadoAsignacionComponent, RangoVigenciaComponent],
  templateUrl: './asignacion-de-adopcion.component.html',
  styleUrl: './asignacion-de-adopcion.component.scss',
})
export class AsignacionDeAdopcionComponent {
  private readonly facade = inject(AsignacionesFacade);
  private readonly asignacionId$ = new BehaviorSubject<string>('');
  private readonly recargar$ = new BehaviorSubject<void>(undefined);

  @Input({ required: true }) set asignacionId(valor: string) {
    this.asignacionId$.next(valor ?? '');
  }

  readonly rutaLista = RUTA_LISTA_ASIGNACIONES;
  readonly soloLaAsignacion = soloLaAsignacion;

  readonly estado$: Observable<Carga<AsignacionVM>> = combineLatest([
    this.asignacionId$.pipe(filter(Boolean), distinctUntilChanged()),
    this.recargar$,
  ]).pipe(
    switchMap(([id]) => this.facade.getDetalle(id).pipe(conCarga((err) => tipoDeErrorHttp(err) === 'inexistente'))),
  );

  reintentar(): void {
    this.recargar$.next();
  }
}
