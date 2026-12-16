import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AsignacionVM, AsignacionesFacade } from '@features/asignaciones';
import { AsignacionesDePlantillaComponent } from './asignaciones-de-plantilla.component';

const asignacion = (id: string, organismoNombre: string | null, estado: string): AsignacionVM => ({
  id, organismoNombre, estado, organismoId: `o-${id}`, vigenteDesde: new Date(2026, 0, 1), vigenteHasta: null,
}) as AsignacionVM;

describe('AsignacionesDePlantillaComponent', () => {
  let fixture: ComponentFixture<AsignacionesDePlantillaComponent>;
  let getDePlantilla: jasmine.Spy;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    getDePlantilla = jasmine.createSpy('getDePlantilla');
    TestBed.configureTestingModule({
      imports: [AsignacionesDePlantillaComponent],
      providers: [provideRouter([]), { provide: AsignacionesFacade, useValue: { getDePlantilla } }],
    });
  });

  function crear(): void {
    fixture = TestBed.createComponent(AsignacionesDePlantillaComponent);
    fixture.componentRef.setInput('plantillaId', 'p-1');
    fixture.detectChanges();
  }

  it('lista los organismos por nombre con su estado y el enlace a la asignación', () => {
    getDePlantilla.and.returnValue(of([asignacion('2', 'Rentas', 'programada'), asignacion('1', 'IPS', 'adoptada')]));
    crear();
    const filas = Array.from(el().querySelectorAll('li'));
    expect(filas.map((f) => f.querySelector('a')!.textContent!.trim())).toEqual(['IPS', 'Rentas']);
    expect(filas.map((f) => f.querySelector('.pill__label')!.textContent)).toEqual(['Adoptada', 'Programada']);
    expect(filas[0].querySelector('a')!.getAttribute('href')).toBe('/dashboard/tramites/asignaciones?asignacion=1');
    expect(getDePlantilla).toHaveBeenCalledOnceWith('p-1');
  });

  it('un organismo que no se puede leer se dice, sin su id', () => {
    getDePlantilla.and.returnValue(of([asignacion('1', null, 'pendiente')]));
    crear();
    expect(el().querySelector('a')!.textContent!.trim()).toBe('Organismo no disponible');
    expect(el().textContent).not.toContain('o-1');
  });

  it('un fallo no se confunde con "no hay": ofrece reintentar y reintenta', () => {
    getDePlantilla.and.returnValues(throwError(() => new Error('x')), of([]));
    crear();
    expect(el().querySelector('[role="alert"]')!.textContent).toContain('No pudimos cargar');
    el().querySelector('button')!.click();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')).toBeNull();
    expect(el().textContent).toContain('No está asignada a ningún organismo que puedas ver');
  });
});
