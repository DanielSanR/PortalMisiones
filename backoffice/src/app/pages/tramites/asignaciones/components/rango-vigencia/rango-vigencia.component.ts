import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DatePipe } from '@angular/common';

/** Una vigencia como "01/03/2026 → 31/12/2026" o "01/03/2026 → sin fin". La flecha se lee "hasta". */
@Component({
  selector: 'app-rango-vigencia',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  templateUrl: './rango-vigencia.component.html',
  styleUrl: './rango-vigencia.component.scss',
})
export class RangoVigenciaComponent {
  @Input({ required: true }) desde!: Date;
  @Input({ required: true }) hasta!: Date | null;
}
