import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { Observable, Subject, defer, startWith, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { AnaliticaFacade, MetricaVM } from '@features/analitica';
import { LoadingComponent } from '@shared/components/loading/loading.component';
import { Carga, conCarga } from '@shared/utils/carga';
import { DashboardPanelComponent } from '../dashboard-panel/dashboard-panel.component';
import { FilaDeAnalitica, PanelDeAnalitica } from './analitica-paneles';

/**
 * Un panel de métricas del portal (ver `PANELES_DE_ANALITICA`): pide lo suyo al dibujarse y resuelve acá su carga, su
 * error y su vacío, sin afectar a los demás. Quien lo usa decide si corresponde mostrarlo (`VIEW_ANALYTICS`).
 */
@Component({
  selector: 'app-analitica-panel',
  standalone: true,
  imports: [AsyncPipe, DatePipe, MatButtonModule, LoadingComponent, DashboardPanelComponent],
  templateUrl: './analitica-panel.component.html',
  styleUrl: './analitica-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnaliticaPanelComponent {
  @Input({ required: true }) panel!: PanelDeAnalitica;

  @ViewChild('cuerpo') private cuerpo?: ElementRef<HTMLElement>;

  private readonly facade = inject(AnaliticaFacade);
  private readonly reintentar$ = new Subject<void>();

  readonly fuenteSimulada = this.facade.fuenteSimulada;

  readonly estado$: Observable<Carga<MetricaVM<FilaDeAnalitica>>> = defer(() => this.reintentar$.pipe(
    startWith(undefined),
    switchMap(() => this.panel.leer(this.facade).pipe(conCarga())),
  ));

  /** El botón desaparece al volver a cargar: el foco pasa al cuerpo del panel, donde va a estar la respuesta. */
  reintentar(): void {
    this.cuerpo?.nativeElement.focus();
    this.reintentar$.next();
  }
}
