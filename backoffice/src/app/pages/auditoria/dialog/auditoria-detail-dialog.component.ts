import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { AsyncPipe, DatePipe, LowerCasePipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { Observable, map } from 'rxjs';
import { EventoDeAuditoriaVM } from '@features/auditoria';
import { AccionLabelPipe } from '../components/accion-label/accion-label.pipe';
import { DirectorioDeActores, nombreDeActor, nombreDeRegistro, nombreDeTipo } from '../auditoria-textos';
import { cambiosDeAuditoria } from './auditoria-campos';

export interface DetalleDeAuditoriaData {
  evento: EventoDeAuditoriaVM;
  /** Puede seguir cargando al abrir el detalle: los emails aparecen cuando llegan. */
  directorio$: Observable<DirectorioDeActores>;
}

/** Detalle de un evento, de solo lectura. Muestra lo que ya trajo la lista: el backend no tiene consulta por id. */
@Component({
  selector: 'app-auditoria-detail-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, DatePipe, LowerCasePipe, MatDialogModule, MatButtonModule, AccionLabelPipe],
  templateUrl: './auditoria-detail-dialog.component.html',
  styleUrl: './auditoria-detail-dialog.component.scss',
})
export class AuditoriaDetailDialogComponent {
  readonly dialogRef = inject<MatDialogRef<AuditoriaDetailDialogComponent>>(MatDialogRef);
  private readonly data = inject<DetalleDeAuditoriaData>(MAT_DIALOG_DATA);

  readonly evento = this.data.evento;
  readonly tipo = nombreDeTipo(this.evento.tipo);
  readonly vista$ = this.data.directorio$.pipe(
    map((directorio) => {
      const cambios = cambiosDeAuditoria(this.evento.antes, this.evento.despues, directorio);
      const comparado = cambios.tipo === 'comparado';
      return {
        cambios,
        registro: nombreDeRegistro(this.evento, directorio),
        actor: nombreDeActor(this.evento.actorId, directorio),
        // Con un solo lado no hay "antes" ni "después" contra qué comparar.
        tituloAntes: comparado ? 'Antes' : 'Datos que tenía',
        tituloDespues: comparado ? 'Después' : 'Datos registrados',
      };
    }),
  );
}
