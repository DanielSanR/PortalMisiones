import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { ExampleDataPillComponent } from '@shared/components/example-data-pill';
import { GateLabelComponent } from '@shared/components/gate-label';
import { UnavailableDirective } from '@shared/directives/unavailable.directive';

/**
 * Chrome común de los widgets del Home (screens-spec.md §4): ícono opcional + título (+ subtítulo
 * opcional, usado cuando el copy cambia por scope de rol) + badge/acción decorativos en el header,
 * cuerpo proyectado vía `<ng-content>` y, en los que no tienen endpoint, `app-gate-label` al pie (fuente + permiso
 * del dato real que reemplazará al placeholder). Presentacional: quien lo usa dice si sus datos son de ejemplo.
 *
 * Slots de proyección adicionales (para headers con contenido a medida, ej. la leyenda de
 * "Trámites por organismo" o el KPI de "Consultas del portal"):
 *   - `[panelHeaderBody]`  → debajo del título, dentro de la columna de texto del header.
 *   - `[panelHeaderExtra]` → alineado a la derecha del header (junto a `actionLabel`, si hay).
 *   - `[panelFooterExtra]` → alineado a la derecha del footer (junto a `app-gate-label`).
 */
@Component({
  selector: 'app-dashboard-panel',
  standalone: true,
  imports: [ExampleDataPillComponent, GateLabelComponent, UnavailableDirective],
  templateUrl: './dashboard-panel.component.html',
  styleUrl: './dashboard-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPanelComponent {
  /** Ícono del header (`ph-{{icon}}`). Vacío = sin ícono (ver "Consultas del portal"/"Trámites por organismo"). */
  @Input() icon = '';
  @Input({ required: true }) title = '';
  /** Obligatorio: en el Inicio conviven datos reales y de ejemplo, y cada panel dice cuál es el suyo. */
  @Input({ required: true }) deEjemplo!: boolean;
  @Input() subtitle = '';
  @Input() badgeCount?: number;
  /** Texto de una acción decorativa en el HEADER (ej. "Abrir bandeja"). Deshabilitada: el módulo aún no existe. */
  @Input() actionLabel = '';
  /** Motivo (tooltip) por el que la acción del header todavía no está disponible. */
  @Input() actionReason = 'Se habilita cuando el módulo esté disponible';
  /**
   * Layout del cuerpo: `rows` = filas a sangre (sin padding) con divisor en el header; `chart` = cuerpo con
   * padding y divisor; `card` = sin divisor, el contenido respira con el padding del panel.
   */
  @Input() variant: 'card' | 'rows' | 'chart' = 'card';
  /** Vacío = sin pie (el dato ya es real). */
  @Input() gateSource = '';
  @Input() gatePermission = '';
}
