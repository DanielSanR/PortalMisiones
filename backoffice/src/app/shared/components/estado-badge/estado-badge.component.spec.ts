import { TestBed } from '@angular/core/testing';
import { ESTADOS_PUBLICACION, EstadoPublicacion, etiquetaDeEstado } from '@core/models/estado-publicacion.model';
import { EstadoBadgeComponent } from './estado-badge.component';

function pillDe(estado: string): HTMLElement {
  const fixture = TestBed.createComponent(EstadoBadgeComponent);
  fixture.componentRef.setInput('estado', estado as EstadoPublicacion);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).querySelector('.pill')!;
}

describe('EstadoBadgeComponent', () => {
  it('cada estado tiene su etiqueta y su tono', () => {
    const vistos = ESTADOS_PUBLICACION.map((estado) => {
      const pill = pillDe(estado);
      return [pill.textContent!.trim(), Array.from(pill.classList).find((c) => c.startsWith('pill--'))];
    });
    expect(vistos).toEqual([
      ['Borrador', 'pill--borrador'], ['En revisión', 'pill--revision'], ['Rechazado', 'pill--rechazado'],
      ['Publicado', 'pill--publicado'], ['Despublicado', 'pill--despublicado'],
    ]);
  });

  it('un estado que el front no conoce sale neutro y legible', () => {
    const pill = pillDe('EN_OBSERVACION');
    expect(pill.textContent!.trim()).toBe('En observacion');
    expect(pill.classList).toContain('pill--inactive');
  });

  it('sin estado no queda vacío', () => {
    expect(etiquetaDeEstado(null)).toBe('Sin estado');
    expect(etiquetaDeEstado('')).toBe('Sin estado');
  });
});
