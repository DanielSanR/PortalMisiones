import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AnaliticaFacade, BusquedaFrecuenteVM, MetricaVM } from '@features/analitica';
import { PANELES_DE_ANALITICA } from './analitica-paneles';
import { AnaliticaPanelComponent } from './analitica-panel.component';

registerLocaleData(localeEsAr, 'es-AR');

const DESDE = new Date(2026, 10, 14, 21, 0);
const metrica = (filas: BusquedaFrecuenteVM[], organismo: string | null = null): MetricaVM<BusquedaFrecuenteVM> => ({ desde: DESDE, organismo, filas });

describe('AnaliticaPanelComponent', () => {
  let respuestas: Subject<MetricaVM<BusquedaFrecuenteVM>>[];
  let fixture: ComponentFixture<AnaliticaPanelComponent>;
  let host: HTMLElement;

  async function crear(fuenteSimulada = false): Promise<void> {
    respuestas = [];
    await TestBed.configureTestingModule({
      imports: [AnaliticaPanelComponent],
      providers: [
        { provide: LOCALE_ID, useValue: 'es-AR' },
        {
          provide: AnaliticaFacade,
          useValue: {
            fuenteSimulada,
            busquedasFrecuentes: () => {
              const respuesta = new Subject<MetricaVM<BusquedaFrecuenteVM>>();
              respuestas.push(respuesta);
              return respuesta;
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AnaliticaPanelComponent);
    fixture.componentInstance.panel = PANELES_DE_ANALITICA.find((p) => p.titulo === 'Búsquedas frecuentes')!;
    fixture.detectChanges();
    host = fixture.nativeElement;
    document.body.appendChild(host);
  }

  afterEach(() => host.remove());

  const texto = (): string => host.textContent!.replace(/\s+/g, ' ');
  const reintentar = (): HTMLButtonElement | null => host.querySelector('.state-panel__cta');

  it('dice qué está cargando y, con la respuesta, muestra período, alcance y cada valor en texto', async () => {
    await crear();
    expect(host.querySelector('[role=status]')?.textContent).toContain('Cargando Búsquedas frecuentes');

    respuestas[0].next(metrica([{ termino: 'dni', busquedas: 3 }]));
    fixture.detectChanges();
    expect(texto()).toContain('Desde el 14/11/2026 a las 21:00 hasta ahora · Todos los organismos');
    expect(host.querySelector('li')?.textContent).toContain('«dni»');
    expect(host.querySelector('li')?.textContent).toContain('3 búsquedas');
    expect(host.querySelector('[role=status]')).toBeNull();
  });

  it('nombra el organismo cuando se filtró por él', async () => {
    await crear();
    respuestas[0].next(metrica([], 'IPS'));
    fixture.detectChanges();
    expect(texto()).toContain('hasta ahora · IPS');
    expect(texto()).toContain('No hay búsquedas asociadas a tu organismo');
  });

  it('el vacío no es un error: no ofrece reintentar', async () => {
    await crear();
    respuestas[0].next(metrica([]));
    fixture.detectChanges();
    expect(texto()).toContain('No hay búsquedas en este período');
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(reintentar()).toBeNull();
  });

  it('si falla lo dice, y Reintentar vuelve a pedir sin perder el foco', async () => {
    await crear();
    respuestas[0].error(new Error('500'));
    fixture.detectChanges();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('No pudimos cargar este panel');

    reintentar()!.focus();
    reintentar()!.click();
    fixture.detectChanges();
    expect(respuestas.length).toBe(2);
    expect(document.activeElement).toBe(host.querySelector('.analitica-panel'));

    respuestas[1].next(metrica([{ termino: 'dni', busquedas: 1 }]));
    fixture.detectChanges();
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(texto()).toContain('1 búsqueda');
    expect(document.activeElement).toBe(host.querySelector('.analitica-panel'));
  });

  for (const simulada of [true, false]) {
    it(`con fuente ${simulada ? 'simulada lleva' : 'real no lleva'} el rótulo de ejemplo`, async () => {
      await crear(simulada);
      expect(!!host.querySelector('app-example-data-pill')).toBe(simulada);

      respuestas[0].next(metrica([{ termino: 'dni', busquedas: 3 }]));
      fixture.detectChanges();
      expect(texto().includes('Números de ejemplo')).toBe(simulada);
      expect(texto().includes('Desde el')).withContext('período real').toBe(!simulada);
      expect(texto().includes('Todos los organismos')).withContext('alcance real').toBe(!simulada);
    });
  }
});
