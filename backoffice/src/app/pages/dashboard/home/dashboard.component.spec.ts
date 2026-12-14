import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { UserRole } from '@core/enums/user-role.enum';
import { AuthTokenService } from '@core/services/auth-token.service';
import { AnaliticaFacade } from '@features/analitica';
import { CuentaFacade } from '@features/cuenta';
import { DashboardFacade, DashboardHomeVM } from '@features/dashboard';
import { DashboardComponent } from './dashboard.component';

registerLocaleData(localeEsAr, 'es-AR');

const HOME: DashboardHomeVM = {
  queueItems: [], myQueueItems: [], pipelineSegments: [], mineItems: [], visitsTotal: 10, visitsAvgPerDay: 1, visitsDaily: [1],
  orgBars: [], searchesWithoutResults: [], activityItems: [],
};
const METRICA = { desde: new Date(2026, 10, 14, 21), organismo: null, filas: [] };

describe('DashboardComponent (Inicio)', () => {
  let permisos: string[];
  let alcanceDesconocido$: BehaviorSubject<boolean>;
  let cuenta: jasmine.SpyObj<CuentaFacade>;
  let router: jasmine.SpyObj<Router>;
  let home: () => Observable<DashboardHomeVM>;
  let analitica: jasmine.SpyObj<AnaliticaFacade>;
  let fixture: ComponentFixture<DashboardComponent>;
  let el: HTMLElement;

  beforeEach(() => {
    permisos = ['VIEW_ANALYTICS'];
    home = () => of(HOME);
    alcanceDesconocido$ = new BehaviorSubject(false);
    cuenta = jasmine.createSpyObj<CuentaFacade>('CuentaFacade', ['cerrarSesion']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    analitica = jasmine.createSpyObj<AnaliticaFacade>(
      'AnaliticaFacade', ['tramitesMasConsultados', 'busquedasFrecuentes', 'satisfaccion'], { fuenteSimulada: false, alcanceDesconocido$ },
    );
    analitica.tramitesMasConsultados.and.returnValue(of(METRICA));
    analitica.busquedasFrecuentes.and.returnValue(of(METRICA));
    analitica.satisfaccion.and.returnValue(of(METRICA));
  });

  async function crear(rol = UserRole.SUPERADMIN): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: LOCALE_ID, useValue: 'es-AR' },
        { provide: DashboardFacade, useValue: { rolDeSesion$: of(rol), loadHome: () => home() } },
        { provide: AnaliticaFacade, useValue: analitica },
        { provide: CuentaFacade, useValue: cuenta },
        { provide: Router, useValue: router },
        { provide: AuthTokenService, useValue: { getCurrentUser$: () => of(null), can: (p: string) => permisos.includes(p) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
    document.body.appendChild(el);
  }

  afterEach(() => el.remove());

  const paneles = (): HTMLElement[] => Array.from(el.querySelectorAll<HTMLElement>('app-dashboard-panel'));
  const titulos = (conRotulo: boolean): string[] => paneles()
    .filter((p) => !!p.querySelector('app-example-data-pill') === conRotulo)
    .map((p) => p.querySelector('h3')!.textContent!.trim());

  it('los paneles con endpoint van sin rótulo, y todos los demás dicen que son de ejemplo', async () => {
    await crear();
    expect(titulos(false)).toEqual(['Trámites más consultados', 'Búsquedas frecuentes', 'Satisfacción por trámite']);
    expect(titulos(true)).toEqual([
      'Cola de revisión', '¿Cómo está el contenido?', 'Consultas del portal', 'Trámites por organismo',
      'Búsquedas sin resultados', 'Actividad reciente',
    ]);
  });

  it('sin VIEW_ANALYTICS no pide las métricas ni dibuja sus paneles; los de ejemplo de su rol, sí', async () => {
    permisos = [];
    await crear(UserRole.AGENT);
    expect(el.querySelector('app-analitica-panel')).toBeNull();
    expect(titulos(false)).toEqual([]);
    expect(titulos(true)).toContain('Pendientes de completar');
    expect(analitica.tramitesMasConsultados).not.toHaveBeenCalled();
    expect(analitica.busquedasFrecuentes).not.toHaveBeenCalled();
    expect(analitica.satisfaccion).not.toHaveBeenCalled();
  });

  it('sin saber de qué organismo es la cuenta, un solo aviso en lugar de las métricas, sin pedirlas, y con salida', async () => {
    alcanceDesconocido$.next(true);
    await crear();
    expect(titulos(false)).toEqual([]);
    expect(titulos(true).length).withContext('los de ejemplo siguen').toBe(6);
    expect(analitica.satisfaccion).not.toHaveBeenCalled();
    const aviso = el.querySelector('[role=alert]')!;
    expect(aviso.textContent).toContain('No pudimos confirmar a qué organismo pertenece tu cuenta');

    aviso.querySelector('button')!.click();
    expect(cuenta.cerrarSesion).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/auth/login']);

    alcanceDesconocido$.next(false);
    fixture.detectChanges();
    expect(titulos(false).length).toBe(3);
  });

  it('si fallan los datos de ejemplo, las métricas siguen a la vista, y Reintentar no pierde el foco', async () => {
    const intentos: Subject<DashboardHomeVM>[] = [];
    home = () => {
      intentos.push(new Subject<DashboardHomeVM>());
      return intentos[intentos.length - 1];
    };
    await crear();
    intentos[0].error(new Error('sin red'));
    fixture.detectChanges();
    expect(titulos(false).length).toBe(3);

    const boton = el.querySelector<HTMLButtonElement>('.dashboard-state .state-panel__cta')!;
    boton.focus();
    boton.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('.dashboard-ejemplos'));

    intentos[1].next(HOME);
    fixture.detectChanges();
    expect(titulos(true).length).toBe(6);
    expect(analitica.satisfaccion).withContext('reintentar los ejemplos no vuelve a pedir las métricas').toHaveBeenCalledTimes(1);
  });
});
