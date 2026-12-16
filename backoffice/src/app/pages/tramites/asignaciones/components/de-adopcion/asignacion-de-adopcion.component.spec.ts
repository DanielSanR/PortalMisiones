import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Observable, defer, of, throwError } from 'rxjs';
import { AsignacionVM, AsignacionesFacade } from '@features/asignaciones';
import { AsignacionDeAdopcionComponent } from './asignacion-de-adopcion.component';

const ASIGNACION = {
  id: 'as-1', estado: 'adoptada', vigenteDesde: new Date(2026, 0, 10), vigenteHasta: null,
} as AsignacionVM;

describe('AsignacionDeAdopcionComponent', () => {
  let fixture: ComponentFixture<AsignacionDeAdopcionComponent>;

  function crear(detalle$: Observable<AsignacionVM>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [AsignacionDeAdopcionComponent],
      providers: [provideRouter([]), { provide: AsignacionesFacade, useValue: { getDetalle: () => detalle$ } }],
    });
    fixture = TestBed.createComponent(AsignacionDeAdopcionComponent);
    fixture.componentRef.setInput('asignacionId', 'as-1');
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('muestra estado y vigencia, y enlaza a esa asignación en la lista', () => {
    const el = crear(of(ASIGNACION));
    expect(el.textContent).toContain('Adoptada');
    expect(el.textContent).toContain('10/01/2026');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/dashboard/tramites/asignaciones?asignacion=as-1');
  });

  it('si la sesión no la puede leer lo dice sin afirmar por qué, sin enlace ni reintento', () => {
    const el = crear(throwError(() => new HttpErrorResponse({ status: 404 })));
    expect(el.textContent).toContain('Tu cuenta no la puede ver en este momento');
    expect(el.textContent).not.toContain('vigente');
    expect(el.querySelector('a, button')).toBeNull();
  });

  it('otro fallo se puede reintentar', () => {
    let intentos = 0;
    const el = crear(defer(() => {
      intentos += 1;
      return intentos === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(ASIGNACION);
    }));
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('No pudimos cargar la asignación.');
    el.querySelector('button')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Adoptada');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });
});
