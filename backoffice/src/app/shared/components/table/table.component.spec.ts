import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { VentanaEscritorio, abrirVentanaEscritorio } from '@shared/utils/testing/ventana-escritorio.testing';
import { SharedTableComponent, TableCellDirective } from './table.component';
import { TableColumn } from './table-column.model';

interface Fila { id: string; nombre: string }

const FILAS: Fila[] = [{ id: 'o-1', nombre: 'Ministerio de Salud' }];

/** Una tabla con avatar de 30px en la celda (como Organismos y Usuarios) y otra solo de texto. */
@Component({
  standalone: true,
  imports: [SharedTableComponent, TableCellDirective],
  template: `
    <app-shared-table class="con-avatar" [columns]="columnas" [data]="filas">
      <ng-template appTableCell="nombre" let-row>
        <div class="cell-person">
          <span class="cell-avatar" aria-hidden="true">MS</span>
          <div class="cell-name"><span class="cell-name__principal">{{ row.nombre }}</span></div>
        </div>
      </ng-template>
    </app-shared-table>
    <app-shared-table class="solo-texto" [columns]="columnas" [data]="filas"></app-shared-table>
  `,
})
class TablasHost {
  readonly columnas: TableColumn<Fila>[] = [{ key: 'nombre', label: 'Nombre' }];
  readonly filas = FILAS;
}

/** Alto real de las filas según la densidad de Preferencias (clase `densidad-compacta` en `<html>`). */
describe('SharedTableComponent — densidad', () => {
  let fixture: ComponentFixture<TablasHost>;
  let ventana: VentanaEscritorio | null;

  const altoDeFila = (tabla: string): number =>
    (fixture.nativeElement as HTMLElement).querySelector(`.${tabla} .mat-mdc-row`)!.getBoundingClientRect().height;

  beforeEach(() => {
    ventana = null;
    TestBed.configureTestingModule({
      imports: [TablasHost, NoopAnimationsModule],
      providers: [{
        provide: AuthTokenService,
        useValue: { getCurrentUser$: () => of(null), can: () => true, canAccess: () => true },
      }],
    });
    fixture = TestBed.createComponent(TablasHost);
    fixture.detectChanges();
  });

  afterEach(() => {
    ventana?.cerrar();
    document.documentElement.classList.remove('densidad-compacta');
  });

  describe('en escritorio', () => {
    beforeEach(async () => {
      ventana = await abrirVentanaEscritorio(fixture.nativeElement);
    });

    it('en cómoda la fila con avatar de 30px mide 56px, igual que la de solo texto', () => {
      expect(altoDeFila('con-avatar')).toBe(56);
      expect(altoDeFila('solo-texto')).toBe(56);
    });

    it('en compacta la fila con avatar de 30px mide 44px: el padding vertical de la celda también se achica', () => {
      ventana!.densidadCompacta(true);

      expect(altoDeFila('con-avatar')).toBe(44);
      expect(altoDeFila('solo-texto')).toBe(44);
    });
  });

  // En mobile (<768) la fila queda en 48px para el toque, con cualquier densidad (`_responsive.scss`). Se mide en
  // una ventana de 375px para no depender del tamaño de la ventana de Karma.
  it('en mobile la fila sigue en 48px aunque la densidad sea compacta', async () => {
    ventana = await abrirVentanaEscritorio(fixture.nativeElement, 375);
    ventana.densidadCompacta(true);

    expect(altoDeFila('con-avatar')).toBe(48);
    expect(altoDeFila('solo-texto')).toBe(48);
  });
});

@Component({
  standalone: true,
  imports: [SharedTableComponent],
  template: `
    <app-shared-table [columns]="columnas" [data]="filas" [paginated]="true" [totalItems]="total" [pageSize]="1"
      [pageIndex]="pagina" (pageChange)="pagina = $event.pageIndex"></app-shared-table>
  `,
})
class PaginadorHost {
  readonly columnas: TableColumn<Fila>[] = [{ key: 'nombre', label: 'Nombre' }];
  readonly filas = FILAS;
  total = 2;
  pagina = 0;
}

/** El botón que se usa para paginar no puede perder el foco (WCAG 2.4.3), tampoco al llegar a un extremo. */
describe('SharedTableComponent — foco del paginador', () => {
  let fixture: ComponentFixture<PaginadorHost>;

  const boton = (etiqueta: string): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[aria-label="${etiqueta}"]`)!;
  const usar = (etiqueta: string): void => {
    boton(etiqueta).focus();
    boton(etiqueta).click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PaginadorHost, NoopAnimationsModule],
      providers: [{
        provide: AuthTokenService,
        useValue: { getCurrentUser$: () => of(null), can: () => true, canAccess: () => true },
      }],
    });
    fixture = TestBed.createComponent(PaginadorHost);
    document.body.appendChild(fixture.nativeElement);
  });

  afterEach(() => fixture.nativeElement.remove());

  it('en la última página "siguiente" queda no disponible, con el foco, y ya no avanza', () => {
    fixture.detectChanges();
    usar('Página siguiente');
    expect(fixture.componentInstance.pagina).toBe(1);
    expect(boton('Página siguiente').getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(boton('Página siguiente'));
    usar('Página siguiente');
    expect(fixture.componentInstance.pagina).toBe(1);
  });

  it('con elipsis, elegir una página por su número conserva el foco en ese número', () => {
    fixture.componentInstance.total = 20;
    fixture.detectChanges();
    for (const pagina of ['Página 2', 'Página 3', 'Página 4', 'Página 20', 'Página 19', 'Página 18', 'Página 1']) {
      usar(pagina);
      expect(document.activeElement).withContext(pagina).toBe(boton(pagina));
    }
  });
});
