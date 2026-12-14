import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ActorVM, AuditoriaFacade, ConsultaDeAuditoria, EventoDeAuditoriaVM, PaginaDeAuditoriaVM } from '@features/auditoria';
import { CuentaFacade } from '@features/cuenta';
import { AuditoriaListComponent } from './auditoria-list.component';

const evento = (cambios: Partial<EventoDeAuditoriaVM> = {}): EventoDeAuditoriaVM => ({
  id: 'e-1', tipo: 'PROCEDURE_TEMPLATE', entidadId: 'p-1', accion: 'UPDATE', actorId: 'u-1',
  antes: { titleBase: 'Obtener el carnet' }, despues: { titleBase: 'Obtener el carnet 2' },
  fecha: new Date(2026, 11, 14, 18, 34), ...cambios,
});
const PAGINA: PaginaDeAuditoriaVM = { eventos: [evento()], total: 120 };
const ACTORES: ActorVM[] = [{ id: 'u-1', email: 'ana@misiones.gov.ar' }];

/** Paginado y filtros en servidor: no va sobre `ListaCliente`. */
describe('AuditoriaListComponent', () => {
  let fixture: ComponentFixture<AuditoriaListComponent>;
  let buscar: jasmine.Spy<(c: ConsultaDeAuditoria) => Observable<PaginaDeAuditoriaVM>>;
  let getActores: jasmine.Spy<() => Observable<ActorVM[]>>;

  const el = (): HTMLElement => fixture.nativeElement;
  const texto = (selector: string): string => (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const ultima = (): ConsultaDeAuditoria => buscar.calls.mostRecent().args[0];
  const boton = (contiene: string): HTMLButtonElement =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.includes(contiene) || b.getAttribute('aria-label')?.includes(contiene))!;
  const filtrar = (valores: Record<string, unknown>): void => {
    fixture.componentInstance.filterForm.patchValue(valores);
    fixture.detectChanges();
  };

  function montar({ pagina = of(PAGINA), actores = of(ACTORES), filas = 10, fuenteSimulada = false }: {
    pagina?: Observable<PaginaDeAuditoriaVM>; actores?: Observable<ActorVM[]>; filas?: number; fuenteSimulada?: boolean;
  } = {}): void {
    buscar = jasmine.createSpy('buscar').and.returnValue(pagina);
    getActores = jasmine.createSpy('getActores').and.returnValue(actores);
    TestBed.configureTestingModule({
      imports: [AuditoriaListComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuditoriaFacade, useValue: { buscar, getActores, fuenteSimulada } },
        { provide: CuentaFacade, useValue: { filasPorPagina: filas } },
      ],
    });
    fixture = TestBed.createComponent(AuditoriaListComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  afterEach(() => fixture.nativeElement.remove());

  it('pide la primera página con la preferencia "Filas por página", y los usuarios una sola vez', () => {
    montar({ filas: 20 });
    expect(buscar).toHaveBeenCalledOnceWith({ filtros: {}, pagina: 0, tamano: 20 });
    expect(getActores).toHaveBeenCalledTimes(1);
  });

  it('cada fila dice qué registro, qué acción, quién y cuándo', () => {
    montar();
    const fila = texto('tr.mat-mdc-row');
    for (const dato of ['Obtener el carnet 2', 'Plantilla provincial', 'Edición', 'ana@misiones.gov.ar', '14/12/2026 18:34']) {
      expect(fila).toContain(dato);
    }
    expect(texto('.list-toolbar__count')).toBe('120 registros');
  });

  it('cambiar de página conserva los filtros; cambiar un filtro vuelve a la primera', () => {
    montar();
    filtrar({ tipo: 'ROLE' });
    boton('Página siguiente').click();
    fixture.detectChanges();
    expect(ultima()).toEqual({ filtros: jasmine.objectContaining({ tipo: 'ROLE' }), pagina: 1, tamano: 10 });
    filtrar({ accion: 'CREATE' });
    expect(ultima()).toEqual({ filtros: jasmine.objectContaining({ tipo: 'ROLE', accion: 'CREATE' }), pagina: 0, tamano: 10 });
  });

  it('una respuesta vieja que llega tarde no pisa a la del filtro nuevo', () => {
    montar();
    const vieja$ = new Subject<PaginaDeAuditoriaVM>();
    buscar.and.returnValue(vieja$);
    filtrar({ tipo: 'ROLE' });
    buscar.and.returnValue(of({ eventos: [], total: 7 }));
    filtrar({ tipo: 'USER' });
    vieja$.next({ eventos: [evento()], total: 99 });
    fixture.detectChanges();
    expect(texto('.list-toolbar__count')).toBe('7 registros');
  });

  it('con "Desde" posterior a "Hasta" no consulta, lo dice, y sigue mostrando lo aplicado', () => {
    montar();
    filtrar({ hasta: new Date(2026, 11, 10) });
    const pedidos = buscar.calls.count();
    filtrar({ desde: new Date(2026, 11, 14) });
    expect(buscar.calls.count()).toBe(pedidos);
    expect(texto('#auditlist-rango')).toContain('«Desde» no puede ser posterior a «Hasta»');
    expect(texto('app-active-filters')).not.toContain('Desde');
    filtrar({ hasta: new Date(2026, 11, 14) });
    expect(texto('#auditlist-rango')).toBe('');
    expect(texto('app-active-filters')).toContain('Desde: 14/12/2026');
  });

  it('con el rango invertido, los otros filtros se aplican y se quitan igual, con las fechas ya aplicadas', () => {
    montar();
    const hasta = new Date(2026, 11, 10);
    filtrar({ tipo: 'ROLE', hasta });
    filtrar({ desde: new Date(2026, 11, 14) });
    filtrar({ accion: 'CREATE' });
    expect(ultima().filtros).toEqual({ tipo: 'ROLE', accion: 'CREATE', actorId: undefined, desde: undefined, hasta });
    boton('Quitar filtro — Tipo').click();
    fixture.detectChanges();
    expect(ultima().filtros).toEqual({ tipo: undefined, accion: 'CREATE', actorId: undefined, desde: undefined, hasta });
    expect(texto('app-active-filters')).not.toContain('Tipo');
    expect(texto('app-active-filters')).toContain('Hasta: 10/12/2026');
  });

  it('con una fecha mal escrita vale la ya aplicada, y los otros filtros y chips siguen funcionando', () => {
    montar();
    const desde = new Date(2026, 11, 1);
    const hasta = new Date(2026, 11, 10);
    filtrar({ tipo: 'ROLE', desde, hasta });
    const input = el().querySelector<HTMLInputElement>('#auditlist-hasta')!;
    input.value = '99/99';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.filterForm.controls.hasta.invalid).toBeTrue();
    for (const chip of ['Tipo', 'Desde']) {
      boton(`Quitar filtro — ${chip}`).click();
      fixture.detectChanges();
    }
    expect(ultima().filtros).toEqual({ tipo: undefined, accion: undefined, actorId: undefined, desde: undefined, hasta });
    boton('Quitar filtro — Hasta').click();
    fixture.detectChanges();
    expect(ultima().filtros.hasta).toBeUndefined();
    expect(input.value).toBe('');
  });

  it('quitar un chip limpia solo ese filtro y deja el foco en su control', () => {
    montar();
    filtrar({ tipo: 'ROLE', actorId: 'u-1' });
    expect(texto('app-active-filters')).toContain('Usuario: ana@misiones.gov.ar');
    boton('Quitar filtro — Usuario').click();
    fixture.detectChanges();
    expect(ultima().filtros).toEqual(jasmine.objectContaining({ tipo: 'ROLE', actorId: undefined }));
    expect(document.activeElement?.id).toBe('auditlist-actorId');
  });

  it('vacío por filtros: lo dice y ofrece limpiarlos; vacío sin filtros: no ofrece nada', () => {
    montar({ pagina: of({ eventos: [], total: 0 }) });
    expect(texto('.state-panel')).toContain('Todavía no hay registros');
    expect(boton('Limpiar filtros')).toBeUndefined();
    filtrar({ tipo: 'ROLE', accion: 'PUBLISH' });
    expect(texto('.state-panel')).toContain('Sin resultados');
    boton('Limpiar filtros').click();
    fixture.detectChanges();
    expect(Object.values(ultima().filtros).filter(Boolean)).toEqual([]);
    expect(document.activeElement?.id).toBe('auditlist-tipo');
  });

  it('si falla lo distingue del vacío, no cuenta registros, y al reintentar repite la misma consulta', () => {
    montar();
    buscar.and.returnValue(throwError(() => ({ status: 500 })));
    filtrar({ tipo: 'ROLE' });
    expect(texto('[role="alert"]')).toContain('No pudimos cargar la auditoría');
    expect(texto('.list-toolbar__count')).toBe('');
    const fallida = ultima();
    buscar.and.returnValue(of(PAGINA));
    boton('Reintentar').click();
    fixture.detectChanges();
    expect(ultima()).toEqual(fallida);
    expect(texto('.list-toolbar__count')).toBe('120 registros');
    expect(document.activeElement).toBe(el().querySelector('.auditlist-resultados'));
  });

  it('sin el listado de usuarios la auditoría se ve igual, avisa y deja reintentar', () => {
    montar({ actores: throwError(() => ({ status: 403 })) });
    expect(texto('tr.mat-mdc-row')).toContain('Usuario no disponible');
    expect(texto('.auditlist-aviso')).toContain('No pudimos cargar los usuarios');
    getActores.and.returnValue(of(ACTORES));
    boton('Reintentar').click();
    fixture.detectChanges();
    expect(texto('tr.mat-mdc-row')).toContain('ana@misiones.gov.ar');
    expect(el().querySelector('.auditlist-aviso')).toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('un tipo y una acción que no conoce se ven legibles', () => {
    montar({ pagina: of({ eventos: [evento({ tipo: 'ATTENTION_POINT', accion: 'BULK_IMPORT', despues: null, antes: null, fecha: null })], total: 1 }) });
    const fila = texto('tr.mat-mdc-row');
    for (const dato of ['Sin nombre', 'Attention point', 'Bulk import', 'Sin fecha']) expect(fila).toContain(dato);
    expect(texto('.list-toolbar__count')).toBe('1 registro');
  });

  it('el detalle muestra el cambio, y el autor aunque los usuarios lleguen después de abrirlo', () => {
    const actores$ = new Subject<ActorVM[]>();
    montar({ actores: actores$ });
    boton('Ver detalle de edición').click();
    // El diálogo cuelga de la aplicación, no del fixture.
    TestBed.inject(ApplicationRef).tick();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    expect(overlay.textContent).toContain('Buscando usuario…');
    expect(overlay.textContent).toContain('Obtener el carnet 2');
    actores$.next(ACTORES);
    TestBed.inject(ApplicationRef).tick();
    expect(overlay.textContent).toContain('ana@misiones.gov.ar');
  });

  it('avisa cuando los registros son de ejemplo, y solo entonces', () => {
    montar({ fuenteSimulada: true });
    expect(texto('.form-aviso')).toContain('Estos registros son de ejemplo');
    fixture.nativeElement.remove();
    TestBed.resetTestingModule();
    montar();
    expect(el().querySelector('.form-aviso')).toBeNull();
  });
});
