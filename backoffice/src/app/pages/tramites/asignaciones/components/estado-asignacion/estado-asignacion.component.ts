import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { EstadoAsignacion } from '@features/asignaciones';
import { ESTADOS_DE_ASIGNACION } from '@pages/tramites/asignaciones/asignacion-textos';

/** Estado de una asignación como pill global (`.pill`), igual que `app-vigencia-badge` para los trámites del organismo. */
@Component({
  selector: 'app-estado-asignacion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './estado-asignacion.component.html',
  styleUrl: './estado-asignacion.component.scss',
})
export class EstadoAsignacionComponent {
  @Input({ required: true }) set estado(valor: EstadoAsignacion) {
    const { tono, etiqueta } = ESTADOS_DE_ASIGNACION.find((e) => e.valor === valor)!;
    this.tono = tono;
    this.etiqueta = etiqueta;
  }

  tono = '';
  etiqueta = '';
}
