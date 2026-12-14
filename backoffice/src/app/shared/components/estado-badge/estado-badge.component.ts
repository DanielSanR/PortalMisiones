import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { ClaveEstadoBadge, EstadoBadge, EstadoBadgePipe, claveDeEstado } from '@shared/pipes/estado-badge.pipe';

// Badge de estado de publicación (borrador/en revisión/rechazado/publicado/despublicado).
// Recibe el `PublicationStatus` del backend ('EN_REVISION') y lo pinta con su clave visual ('revision').
// Solo mapea el estado al tono de la pill global (`.pill--borrador|revision|rechazado|publicado|despublicado`, tokens
// --theme-estado-*). Un estado que el front no conoce sale neutro (`.pill--inactive`) y con su código legible.
@Component({
  selector: 'app-estado-badge',
  standalone: true,
  imports: [EstadoBadgePipe],
  templateUrl: './estado-badge.component.html',
  styleUrl: './estado-badge.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EstadoBadgeComponent {
  /** Con borde y un punto más grande: para membretes de detalle (en tablas va sin borde). */
  @Input() bordered = false;

  /** Tono de la pill (modificador `pill--<tono>`); neutro si el estado no es conocido. */
  tono: ClaveEstadoBadge | 'inactive' = 'inactive';
  private valor!: EstadoBadge;

  @Input({ required: true }) set estado(valor: EstadoBadge) {
    this.valor = valor;
    this.tono = claveDeEstado(valor) ?? 'inactive';
  }

  get estado(): EstadoBadge {
    return this.valor;
  }
}
