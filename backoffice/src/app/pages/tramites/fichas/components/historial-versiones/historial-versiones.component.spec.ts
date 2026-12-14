import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { FichasLocalesFacade, VersionDeFicha } from '@features/fichas-locales';
import { HistorialVersionesComponent } from './historial-versiones.component';

const version = (numero: number, cambios: Partial<VersionDeFicha> = {}): VersionDeFicha => ({
  id: `v-${numero}`, numero, estado: 'BORRADOR', activa: true, fecha: new Date(2026, 11, numero, 22, 5), motivoRechazo: null, ...cambios,
});

describe('HistorialVersionesComponent', () => {
  let fixture: ComponentFixture<HistorialVersionesComponent>;
  let getVersiones: jasmine.Spy<(id: string) => Observable<VersionDeFicha[]>>;

  const el = (): HTMLElement => fixture.nativeElement;
  const items = (): string[] => Array.from(el().querySelectorAll('li')).map((li) => li.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());

  function crear(respuesta: Observable<VersionDeFicha[]>): void {
    getVersiones = jasmine.createSpy('getVersiones').and.returnValue(respuesta);
    TestBed.configureTestingModule({
      imports: [HistorialVersionesComponent],
      providers: [{ provide: FichasLocalesFacade, useValue: { getVersiones } }],
    });
    fixture = TestBed.createComponent(HistorialVersionesComponent);
    fixture.componentRef.setInput('fichaId', 'f-1');
    fixture.componentRef.setInput('version', 1);
    fixture.detectChanges();
  }

  it('lista número, estado, fecha y hora, y el motivo de las rechazadas, y marca la desactivada', () => {
    crear(of([
      version(3, { activa: false, estado: 'DESPUBLICADO' }),
      version(2, { estado: 'RECHAZADO', motivoRechazo: 'Faltan los costos.' }),
      version(1, { fecha: null }),
    ]));
    expect(getVersiones).toHaveBeenCalledOnceWith('f-1');
    expect(items()).toEqual([
      'Versión 3 Despublicado Desactivada 03/12/2026 22:05',
      'Versión 2 Rechazado 02/12/2026 22:05 Motivo: Faltan los costos.',
      'Versión 1 Borrador Sin fecha',
    ]);
    expect(el().querySelector('.ficha-paneles__total')!.textContent).toBe('3 versiones');
  });

  it('mientras carga lo dice, y vacío también', () => {
    const respuesta$ = new Subject<VersionDeFicha[]>();
    crear(respuesta$);
    expect(el().querySelector('[role="status"]')!.textContent).toContain('Cargando el historial');
    respuesta$.next([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Todavía no hay versiones registradas');
  });

  it('si falla ofrece reintentar, y al reintentar lo muestra', () => {
    crear(throwError(() => ({ status: 500 })));
    const error = el().querySelector('[role="alert"]')!;
    expect(error.textContent).toContain('No pudimos cargar el historial');
    getVersiones.and.returnValue(of([version(1)]));
    error.querySelector('button')!.click();
    fixture.detectChanges();
    expect(items().length).toBe(1);
  });

  it('al reintentar el foco queda en el historial, no en la página, mientras carga y después', () => {
    crear(throwError(() => ({ status: 500 })));
    document.body.appendChild(el());
    const respuesta$ = new Subject<VersionDeFicha[]>();
    getVersiones.and.returnValue(respuesta$);
    const boton = el().querySelector<HTMLButtonElement>('[role="alert"] button')!;
    boton.focus();
    boton.click();
    fixture.detectChanges();

    const cuerpo = el().querySelector('.historial-versiones');
    expect(el().querySelector('[role="alert"]')).toBeNull();
    expect(cuerpo).not.toBeNull();
    expect(document.activeElement).withContext('mientras carga').toBe(cuerpo);

    respuesta$.next([version(1)]);
    fixture.detectChanges();
    expect(items().length).toBe(1);
    expect(document.activeElement).withContext('con la respuesta').toBe(cuerpo);
  });

  it('al cambiar la versión de la ficha lo relee, sin volver a "cargando" ni perder la lista', () => {
    crear(of([version(1)]));
    const respuesta$ = new Subject<VersionDeFicha[]>();
    getVersiones.and.returnValue(respuesta$);

    fixture.componentRef.setInput('version', 2);
    fixture.detectChanges();
    expect(getVersiones).toHaveBeenCalledTimes(2);
    expect(items().length).toBe(1);

    respuesta$.next([version(2, { estado: 'EN_REVISION' }), version(1)]);
    fixture.detectChanges();
    expect(items()[0]).toContain('Versión 2 En revisión');
  });
});
