import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { BehaviorSubject, Observable, combineLatest, distinctUntilChanged, filter, scan, startWith, switchMap } from 'rxjs';
import { FichasLocalesFacade, VersionDeFicha } from '@features/fichas-locales';
import { EstadoBadgeComponent } from '@shared/components/estado-badge/estado-badge.component';
import { Carga, conCarga } from '@shared/utils/carga';

type CargaDeHistorial = Carga<VersionDeFicha[]>;

/**
 * Historial de versiones de una ficha, de la más nueva a la más vieja: número, estado, fecha y hora (locales) y, si esa versión fue
 * rechazada, el motivo. Se lee al abrir el detalle y cada vez que cambia `version` (toda acción suma una); al releer
 * se sigue viendo la lista anterior, sin volver a "cargando". Su fallo no tumba la pantalla: ofrece reintentar.
 *
 * Quién hizo el cambio no se muestra: el backend entrega un id sin nombre.
 */
@Component({
  selector: 'app-historial-versiones',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, DatePipe, MatButtonModule, EstadoBadgeComponent],
  templateUrl: './historial-versiones.component.html',
  styleUrl: './historial-versiones.component.scss',
})
export class HistorialVersionesComponent {
  @ViewChild('cuerpo') private cuerpo?: ElementRef<HTMLElement>;

  private readonly facade = inject(FichasLocalesFacade);

  private readonly fichaId$ = new BehaviorSubject('');
  private readonly version$ = new BehaviorSubject(0);
  private readonly recargar$ = new BehaviorSubject<void>(undefined);

  @Input({ required: true }) set fichaId(valor: string) {
    this.fichaId$.next(valor);
  }

  /** Versión actual de la ficha: cuando cambia, el historial se vuelve a leer. */
  @Input({ required: true }) set version(valor: number) {
    this.version$.next(valor);
  }

  readonly estado$: Observable<CargaDeHistorial> = this.fichaId$.pipe(
    filter(Boolean),
    distinctUntilChanged(),
    switchMap((id) => combineLatest([this.version$.pipe(distinctUntilChanged()), this.recargar$]).pipe(
      switchMap(() => this.facade.getVersiones(id).pipe(conCarga())),
      scan((previo: CargaDeHistorial, actual: CargaDeHistorial) =>
        (actual.tipo === 'cargando' && previo.tipo === 'ok' ? previo : actual), { tipo: 'cargando' }),
      startWith<CargaDeHistorial>({ tipo: 'cargando' }),
    )),
  );

  /** El botón desaparece al volver a cargar: el foco pasa al cuerpo, donde va a estar la respuesta. */
  reintentar(): void {
    this.cuerpo?.nativeElement.focus();
    this.recargar$.next();
  }
}
