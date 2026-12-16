import { TemplateRef } from '@angular/core';
import { fakeAsync, flush, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, defer, map, of, take, throwError } from 'rxjs';
import { UserRole } from '@core/enums/user-role.enum';
import { AuthTokenService } from '@core/services/auth-token.service';
import { LayoutChromeService } from '@core/services/layout-chrome.service';
import { AsignacionVM, AsignacionesFacade, EstadoAsignacion } from '@features/asignaciones';
import {
  FuenteDePrueba, ListaPO, describeDialogoDeLista, describeLista, desmontarLista, montarLista,
} from '@shared/utils/testing/lista.testing';
import { AsignacionesListComponent } from './asignaciones-list.component';

const PLANTILLAS = [
  'Obtener licencia de conducir', 'Inscribirse al monotributo', 'Renovar el DNI', 'Solicitar partida de nacimiento',
  'Obtener certificado de residencia', 'Inscribirse en la escuela', 'Pedir turno médico', 'Tramitar la jubilación',
  'Habilitar un comercio', 'Registrar un automotor', 'Obtener certificado de antecedentes', 'Solicitar una beca',
];
function asignacion(i: number, estado: EstadoAsignacion, extra: Partial<AsignacionVM> = {}): AsignacionVM {
  return {
    id: `as-${i}`, plantillaId: `p-${i}`, organismoId: i >= 10 ? 'o-2' : 'o-1', activa: estado !== 'revocada', estado,
    estadoDeAdopcion: 'PENDIENTE', vigenteDesde: new Date(2026, 0, 1), vigenteHasta: null, plantillaTitulo: PLANTILLAS[i], plantillaActiva: true,
    organismoNombre: i >= 10 ? 'Rentas' : 'IPS', esDelOrganismoPropio: false, tramiteId: estado === 'adoptada' ? `op-${i}` : null, ...extra,
  };
}
const ASIGNACIONES = PLANTILLAS.map((_, i) => asignacion(i, 'pendiente'));
const PERMISOS = ['READ_ADOPTION', 'CREATE_ADOPTION', 'UPDATE_ADOPTION', 'DELETE_ADOPTION', 'READ_PROCEDURE', 'READ_ORGANISM'];

/** El facade de la prueba; `puedeElegirOrganismo$` sigue a la sesión, como el real. */
function facadeDePrueba(fuente: FuenteDePrueba<AsignacionVM>, extra: object = {}) {
  return [{
    provide: AsignacionesFacade,
    useFactory: (auth: AuthTokenService) => ({
      asignaciones$: fuente.filas$, loadAsignaciones: fuente.cargar, revocar: fuente.eliminar, releer: () => of(undefined),
      puedeElegirOrganismo$: auth.getCurrentUser$().pipe(map(() => auth.can('READ_ORGANISM'))),
      soloDelOrganismo$: auth.getCurrentUser$().pipe(map((u) => u?.scope === 'organismo')), ...extra,
    }),
    deps: [AuthTokenService],
  }];
}

describeLista<AsignacionVM>({
  titulo: 'AsignacionesListComponent',
  componente: AsignacionesListComponent,
  facade: facadeDePrueba,
  filas: ASIGNACIONES,
  nombre: (a) => a.plantillaTitulo ?? '',
  permisos: PERMISOS,
  contador: (n) => `${n} asignaciones`,
  errorTitulo: 'No pudimos cargar las asignaciones',
  vacio: { titulo: 'Todavía no hay asignaciones', cta: 'Asignar plantilla' },
  sinCrear: { permisos: PERMISOS, rol: UserRole.ADMIN_ORGANIZATION },
  sinResultados: { texto: 'Ninguna asignación coincide con la búsqueda o los filtros aplicados.', cta: 'Limpiar filtros' },
  busqueda: { termino: 'obtener', esperadas: (a) => (a.plantillaTitulo ?? '').includes('Obtener') },
  ordenPorNombre: 'Plantilla',
  acciones: { principal: 'Adoptar', menu: ['Cambiar vigencia', 'Revocar'] },
  soloLectura: { permisos: ['READ_ADOPTION'], rol: UserRole.AGENT, principal: null, menu: [] },
  baja: {
    opcion: 'Revocar', titulo: '¿Revocar la asignación?', confirmar: 'Sí, revocar', aviso: 'Asignación revocada', foco: true, conservaFila: true,
  },
});

describeDialogoDeLista<AsignacionVM, AsignacionesListComponent>({
  titulo: 'AsignacionesListComponent',
  componente: AsignacionesListComponent,
  facade: facadeDePrueba,
  filas: PLANTILLAS.map((_, i) => asignacion(i, 'vencida')),
  permisos: PERMISOS,
  crear: (componente) => componente.onCreate(),
  nuevo: { titulo: 'Asignar plantilla', aviso: 'Plantilla asignada' },
  editar: { titulo: 'Cambiar vigencia', aviso: 'Vigencia actualizada' },
});

describe('AsignacionesListComponent · estados, filtros y rechazos', () => {
  let po: ListaPO<AsignacionesListComponent>;
  let navegar: jasmine.Spy;

  interface Opciones { permisos?: string[]; rol?: UserRole; alcance?: 'global' | 'organismo'; facade?: object; params?: Record<string, string> }

  function montar(filas: AsignacionVM[], { permisos = PERMISOS, rol, alcance, facade, params = {} }: Opciones = {}): void {
    const mapa = convertToParamMap(params);
    po = montarLista({
      componente: AsignacionesListComponent, permisos, rol, alcance,
      providers: [
        ...facadeDePrueba(new FuenteDePrueba(filas), facade),
        { provide: ActivatedRoute, useValue: { queryParamMap: new BehaviorSubject(mapa), snapshot: { queryParamMap: mapa } } },
      ],
    });
    navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    po.asentar();
  }

  afterEach(() => desmontarLista(po));

  /** El botón de la cabecera, dibujado como lo hace el shell. `null` si la sesión no lo tiene. */
  function botonAsignar(): HTMLButtonElement | null {
    let plantilla: TemplateRef<unknown> | null = null;
    TestBed.inject(LayoutChromeService).actions$.pipe(take(1)).subscribe((t) => { plantilla = t; });
    const vista = plantilla!.createEmbeddedView({});
    vista.detectChanges();
    const nodos = vista.rootNodes as Node[];
    const contenedor = document.createElement('div');
    contenedor.append(...nodos);
    return contenedor.querySelector('button');
  }

  it('"Asignar plantilla" está disponible para quien asigna y puede ver los organismos', fakeAsync(() => {
    montar(ASIGNACIONES);
    expect(botonAsignar()!.textContent).toContain('Asignar plantilla');
    expect(botonAsignar()!.getAttribute('aria-disabled')).toBeNull();
    flush();
  }));

  it('"Asignar plantilla" queda a la vista, no disponible, sin el permiso de ver organismos', fakeAsync(() => {
    montar(ASIGNACIONES, { rol: UserRole.ADMIN_BACKOFFICE, permisos: PERMISOS.filter((p) => p !== 'READ_ORGANISM') });
    expect([botonAsignar()!.getAttribute('aria-disabled'), botonAsignar()!.disabled]).toEqual(['true', false]);
    flush();
  }));

  it('"Asignar plantilla" no está para un rol que no asigna, aunque tenga los permisos', fakeAsync(() => {
    montar(ASIGNACIONES, { rol: UserRole.ADMIN_ORGANIZATION });
    expect(botonAsignar()).toBeNull();
    flush();
  }));

  it('cada estado ofrece lo que sigue, y nada que el backend vaya a rechazar', fakeAsync(() => {
    montar([
      asignacion(0, 'pendiente'), asignacion(1, 'programada'), asignacion(2, 'adoptada'), asignacion(3, 'vencida'),
      asignacion(4, 'vencida', { tramiteId: 'op-4' }), asignacion(5, 'revocada'),
    ]);
    const principal = po.filas().map((_, i) => po.accionPrincipal(i)!.textContent!.trim());
    expect(principal).toEqual(['Adoptar', 'Adoptar', 'Ver trámite', 'Cambiar vigencia', 'Cambiar vigencia', 'Reactivar']);
    expect([0, 1, 2, 3, 4].map((i) => po.opcionesDelMenu(i))).toEqual([
      ['Cambiar vigencia', 'Revocar'], ['Cambiar vigencia', 'Revocar'], ['Cambiar vigencia', 'Revocar'], ['Revocar'], ['Ver trámite', 'Revocar'],
    ]);
    expect(po.disparadorDelMenu(5)).toBeNull();
    flush();
  }));

  it('una programada muestra "Adoptar" no disponible, sigue enfocable y al pulsarla no abre nada', fakeAsync(() => {
    montar([asignacion(0, 'programada'), asignacion(1, 'pendiente')]);
    const boton = po.accionPrincipal(0)!;
    expect([boton.getAttribute('aria-disabled'), boton.disabled]).toEqual(['true', false]);
    po.pulsar(boton);
    expect(po.confirmacion()).toBeNull();
    // Control: en una pendiente el mismo clic sí abre la confirmación.
    po.pulsar(po.accionPrincipal(1)!);
    expect(po.confirmacion()!.titulo).toBe('¿Adoptar la plantilla?');
    flush();
  }));

  it('con la plantilla desactivada, "Adoptar" queda no disponible', fakeAsync(() => {
    montar([asignacion(0, 'pendiente', { plantillaActiva: false }), asignacion(1, 'pendiente', { plantillaActiva: null })]);
    expect([0, 1].map((i) => po.accionPrincipal(i)!.getAttribute('aria-disabled'))).toEqual(['true', null]);
    flush();
  }));

  it('el organismo (CREATE_ADOPTION, sin rol que asigna) adopta, pero no asigna, edita ni revoca', fakeAsync(() => {
    montar([asignacion(0, 'pendiente', { esDelOrganismoPropio: true }), asignacion(1, 'adoptada')], { rol: UserRole.ADMIN_ORGANIZATION, alcance: 'organismo' });
    expect(po.accionPrincipal(0)!.textContent).toContain('Adoptar');
    expect(po.accionPrincipal(1)!.textContent).toContain('Ver trámite');
    expect([po.disparadorDelMenu(0), po.disparadorDelMenu(1)]).toEqual([null, null]);
    flush();
  }));

  it('adoptar confirma y lleva al trámite creado', fakeAsync(() => {
    const adoptar = jasmine.createSpy('adoptar').and.returnValue(of('op-nueva'));
    montar([asignacion(0, 'pendiente')], { facade: { adoptar } });
    po.pulsar(po.accionPrincipal(0)!);
    expect(po.confirmacion()!.texto).toContain('en nombre de IPS');
    expect(adoptar).not.toHaveBeenCalled();
    po.pulsar(po.confirmacion()!.confirmar);
    expect(adoptar).toHaveBeenCalledOnceWith('as-0');
    expect(navegar).toHaveBeenCalledOnceWith(['/dashboard/tramites/adopciones/detalle', 'op-nueva']);
    expect(po.mensajesDeAviso()).toEqual(['Plantilla adoptada']);
    flush();
  }));

  it('si ya estaba adoptada, lo dice, no navega y al cerrar relee la fila sin repetir el pedido; cancelar sin intentarlo no relee', fakeAsync(() => {
    const releer = jasmine.createSpy('releer').and.returnValue(of(undefined));
    let pedidos = 0;
    const adoptar = (): Observable<string> => defer(() => {
      pedidos += 1;
      return throwError(() => new HttpErrorResponse({ status: 409, error: { code: 4080 } }));
    });
    montar([asignacion(0, 'pendiente')], { facade: { adoptar, releer } });

    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.cancelar);
    expect(releer).not.toHaveBeenCalled();

    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.confirmar);
    expect(po.confirmacion()!.error).toContain('No se creó otro trámite');
    po.pulsar(po.confirmacion()!.cancelar);
    expect(releer).toHaveBeenCalledOnceWith('as-0');
    expect(pedidos).toBe(1);
    expect(navegar).not.toHaveBeenCalled();
    flush();
  }));

  it('cancelar con la acción en vuelo no la corta: cuando el backend responde, relee la fila, sin avisar ni navegar', fakeAsync(() => {
    const releer = jasmine.createSpy('releer').and.returnValue(of(undefined));
    const respuesta$ = new Subject<string>();
    montar([asignacion(0, 'pendiente')], { facade: { adoptar: () => respuesta$, releer } });
    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.confirmar);
    po.pulsar(po.confirmacion()!.cancelar);
    expect(releer).not.toHaveBeenCalled();
    expect(respuesta$.observed).toBeTrue();
    po.fixture.detectChanges();
    expect(po.accionPrincipal(0)!.disabled).withContext('la fila sigue ocupada').toBeTrue();

    respuesta$.next('op-nueva');
    respuesta$.complete();
    expect(releer).toHaveBeenCalledOnceWith('as-0');
    expect([navegar.calls.count(), po.mensajesDeAviso()]).toEqual([0, []]);
    flush();
    po.fixture.detectChanges();
    expect(po.accionPrincipal(0)!.disabled).withContext('la fila se libera').toBeFalse();
  }));

  it('los filtros por estado y organismo dejan su chip', fakeAsync(() => {
    montar([...ASIGNACIONES.slice(0, 11), asignacion(11, 'vencida')]);
    po.fixture.componentInstance.organismoCtrl.setValue('o-2');
    po.fixture.componentInstance.estadoCtrl.setValue('vencida');
    po.asentar();
    expect(po.chips()).toEqual(['Estado: Vencida', 'Organismo: Rentas']);
    expect(po.nombres('.cell-name__principal')).toEqual(['Solicitar una beca']);
    po.quitarChip(0);
    expect(po.contador()).toBe('2 asignaciones');
    flush();
  }));

  it('desde otra pantalla abre acotada por la URL, y quitar el chip saca el parámetro', fakeAsync(() => {
    montar(ASIGNACIONES, { params: { plantilla: 'p-3' } });
    expect(po.nombres('.cell-name__principal')).toEqual(['Solicitar partida de nacimiento']);
    expect(po.chips()).toEqual(['Plantilla: Solicitar partida de nacimiento']);
    po.quitarChip(0);
    expect(navegar.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({
      queryParams: { plantilla: null }, queryParamsHandling: 'merge',
    }));
    flush();
  }));

  it('con ?asignacion= muestra solo esa', fakeAsync(() => {
    montar(ASIGNACIONES, { params: { asignacion: 'as-7' } });
    expect(po.nombres('.cell-name__principal')).toEqual(['Tramitar la jubilación']);
    expect(po.chips()).toEqual(['Una sola asignación']);
    flush();
  }));

  it('sin nombres legibles lo dice y nunca muestra ids; sin organismos no ofrece ese filtro', fakeAsync(() => {
    montar([asignacion(0, 'pendiente', { plantillaTitulo: null, organismoNombre: null })]);
    expect(po.nombres('.cell-name__principal')).toEqual(['No disponible']);
    expect(po.host.textContent).not.toMatch(/p-0|o-1|as-0/);
    expect(po.host.querySelector('[aria-label="Filtrar por organismo"]')).toBeNull();
    expect(po.host.querySelector('[aria-label="Filtrar por estado"]')).not.toBeNull();
    flush();
  }));

  it('con alcance de organismo el vacío habla de su organismo', fakeAsync(() => {
    montar([], { rol: UserRole.ADMIN_ORGANIZATION, alcance: 'organismo' });
    expect(po.vacio()!.titulo).toBe('Tu organismo no tiene plantillas asignadas');
    expect(po.vacio()!.cta).toBeNull();
    flush();
  }));
});
