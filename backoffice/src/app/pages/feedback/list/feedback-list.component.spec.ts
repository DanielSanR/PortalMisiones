import { HttpErrorResponse } from '@angular/common/http';
import { fakeAsync, flush } from '@angular/core/testing';
import { BehaviorSubject, NEVER, Observable, defer, of, tap, throwError } from 'rxjs';
import { UserRole } from '@core/enums/user-role.enum';
import {
  DecisionDeModeracion, FeedbackFacade, FiltrosDeOpiniones, NombresDisponibles, OpinionVM, OpinionYaModeradaError,
} from '@features/feedback';
import { FuenteDePrueba, ListaPO, desmontarLista, montarLista } from '@shared/utils/testing/lista.testing';
import { TEXTO_OPINION_YA_MODERADA } from '../feedback-accion-error';
import { FeedbackListComponent } from './feedback-list.component';

const opinion = (n: number, cambios: Partial<OpinionVM> = {}): OpinionVM => ({
  id: `fb-${n}`, fichaId: 'fl-1', organismoId: 'org-1', esUtil: n % 2 === 1, comentario: `Comentario ${n}`, estado: 'PENDING',
  recibida: new Date(2026, 11, n, 10, 30), revisada: null, tramiteTitulo: 'Obtener el carnet', fichaSlug: 'carnet-posadas',
  localidadNombre: 'Posadas', organismoNombre: 'IPS', ...cambios,
});
const CON_NOMBRES: NombresDisponibles = {
  fichas: 'ok', organismos: 'ok', opcionesDeOrganismo: [{ id: 'org-1', nombre: 'IPS' }, { id: 'org-2', nombre: 'Rentas' }],
};
const SIN_NOMBRES: NombresDisponibles = { fichas: 'sin-permiso', organismos: 'sin-permiso', opcionesDeOrganismo: [] };

describe('FeedbackListComponent', () => {
  let po: ListaPO<FeedbackListComponent>;
  let fuente: FuenteDePrueba<OpinionVM>;
  let cargas: [FiltrosDeOpiniones, boolean][];
  let moderar: jasmine.Spy<(o: OpinionVM, d: DecisionDeModeracion) => Observable<void>>;

  const texto = (selector: string): string => (po.host.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function montar(datos: OpinionVM[], { nombres = CON_NOMBRES, fuenteSimulada = false, rol = UserRole.SUPERADMIN, falla = false } = {}): void {
    fuente = new FuenteDePrueba(datos);
    if (falla) fuente.modo = 'error';
    cargas = [];
    const nombres$ = new BehaviorSubject<NombresDisponibles | null>(null);
    const quitar = (id: string): void => fuente.filas$.next(fuente.filas$.value.filter((o) => o.id !== id));
    moderar = jasmine.createSpy('moderar').and.callFake((o: OpinionVM) => defer(() => of(void 0)).pipe(tap(() => quitar(o.id))));
    const cargar = (filtros: FiltrosDeOpiniones, releer = false): Observable<OpinionVM[]> => {
      cargas.push([filtros, releer]);
      nombres$.next(nombres);
      return fuente.cargar();
    };
    po = montarLista({
      componente: FeedbackListComponent, rol, permisos: ['MODERATE_FEEDBACK'],
      providers: [{ provide: FeedbackFacade, useValue: { opiniones$: fuente.filas$, nombres$, cargar, moderar, quitar, fuenteSimulada } }],
    });
    po.asentar();
  }

  afterEach(() => desmontarLista(po));

  it('al entrar pide las pendientes y muestra valoración, comentario, trámite, organismo, localidad y fecha', fakeAsync(() => {
    montar([opinion(1)]);
    expect(cargas).toEqual([[{ estado: 'PENDING', organismoId: undefined }, true]]);
    const fila = po.filas()[0].textContent!.replace(/\s+/g, ' ');
    for (const dato of ['Útil', 'Comentario 1', 'Obtener el carnet', 'IPS · Posadas', '01/12/2026 10:30']) expect(fila).toContain(dato);
    expect(fila).not.toContain('Moderada');
    expect(po.contador()).toBe('1 opinión');
    expect(po.host.querySelector('.form-aviso')).toBeNull();
    flush();
  }));

  it('cambiar de bandeja o de organismo le pide la lista al servidor, sin releer los nombres', fakeAsync(() => {
    montar([opinion(1)]);
    po.elegirTab('Aprobadas');
    po.fixture.componentInstance.organismoCtrl.setValue('org-2');
    po.asentar();
    expect(cargas.slice(1)).toEqual([
      [{ estado: 'APPROVED', organismoId: undefined }, false], [{ estado: 'APPROVED', organismoId: 'org-2' }, false],
    ]);
    expect(po.chips()[0]).toContain('Organismo: Rentas');
    po.quitarChip(0);
    expect(cargas.length).toBe(4);
    expect(document.activeElement?.id).toBe('feedlist-organismo');
    flush();
  }));

  it('la valoración y la búsqueda se resuelven acá, sobre todo lo traído y no solo la página', fakeAsync(() => {
    montar(Array.from({ length: 25 }, (_, i) => opinion(i + 1)));
    po.fixture.componentInstance.valoracionCtrl.setValue('no-util');
    po.asentar();
    expect(po.contador()).toBe('12 opiniones');
    po.buscar('comentario 24');
    expect(po.contador()).toBe('1 opinión');
    expect(cargas.length).toBe(1);
    po.limpiarTodo();
    expect(po.contador()).toBe('25 opiniones');
    expect(document.activeElement).toBe(po.buscador());
    flush();
  }));

  it('cada bandeja tiene su vacío; con filtros, dice que no hay resultados y deja limpiarlos', fakeAsync(() => {
    montar([]);
    expect(po.vacio()?.titulo).toBe('No hay opiniones pendientes');
    expect(po.vacio()?.cta).toBeNull();
    po.elegirTab('Rechazadas');
    expect(po.vacio()?.titulo).toBe('Todavía no hay opiniones rechazadas');
    po.buscar('zzz');
    expect(po.vacio()?.titulo).toBe('Sin resultados');
    po.pulsar(po.vacio()!.cta!);
    po.asentar(250);
    expect(po.vacio()?.titulo).toBe('Todavía no hay opiniones rechazadas');
    expect(document.activeElement).toBe(po.buscador());
    flush();
  }));

  it('el marcado de un comentario se ve literal y uno largo se puede leer entero', fakeAsync(() => {
    const largo = `<img src=x onerror="alert(1)"> <b>negrita</b> ${'muy largo '.repeat(30)}fin`;
    montar([opinion(1, { comentario: largo }), opinion(2, { comentario: 'a\nb\nc' }), opinion(3, { comentario: null })]);
    const celda = po.host.querySelector('.feedlist-comentario__texto')!;
    expect(celda.textContent).toBe(largo);
    expect(celda.children.length).toBe(0);
    expect(celda.classList).toContain('is-recortado');

    const botones = po.host.querySelectorAll<HTMLButtonElement>('.feedlist-comentario__alternar');
    expect(botones.length).withContext('el largo y el de varios renglones').toBe(2);
    expect(botones[0].getAttribute('aria-expanded')).toBe('false');
    botones[0].click();
    po.asentar();
    expect(celda.classList).not.toContain('is-recortado');
    expect(botones[0].getAttribute('aria-expanded')).toBe('true');
    expect(po.filas()[2].textContent).toContain('Sin comentario');
    flush();
  }));

  it('en cada bandeja ofrece solo la decisión que cambia algo, y en las moderadas dice cuándo', fakeAsync(() => {
    const revisada = new Date(2026, 11, 14, 9, 5);
    montar([
      opinion(1), opinion(2, { estado: 'APPROVED', revisada }), opinion(3, { estado: 'REJECTED', revisada }),
    ]);
    expect([0, 1, 2].map((i) => po.accionPrincipal(i)?.textContent?.trim())).toEqual(['Aprobar', 'Rechazar', 'Aprobar']);
    expect(po.opcionesDelMenu(0)).toEqual(['Rechazar']);
    expect(po.disparadorDelMenu(1)).toBeNull();
    expect(po.filas()[1].textContent).toContain('Moderada 14/12/2026 09:05');
    flush();
  }));

  it('aprobar pide confirmación, la saca de la lista, avisa y deja el foco en la fila que sigue', fakeAsync(() => {
    montar([opinion(1), opinion(2)]);
    po.accionPrincipal(0)!.focus();
    po.pulsar(po.accionPrincipal(0)!);
    expect(po.confirmacion()?.titulo).toBe('¿Aprobar la opinión?');
    expect(moderar).not.toHaveBeenCalled();
    po.pulsar(po.confirmacion()!.confirmar);
    po.asentar(300);
    expect(moderar.calls.mostRecent().args[1]).toBe('aprobar');
    expect(po.filas().length).toBe(1);
    expect(po.mensajesDeAviso()).toEqual(['Opinión aprobada']);
    expect(document.activeElement).toBe(po.accionPrincipal(0));
    flush();
  }));

  it('dos opiniones sin comentario tienen botones con nombres distintos', fakeAsync(() => {
    montar([opinion(1, { comentario: null }), opinion(3, { comentario: null })]);
    expect([0, 1].map((i) => po.accionPrincipal(i)?.getAttribute('aria-label'))).toEqual([
      'Aprobar la opinión «Útil», sin comentario (Obtener el carnet, 01/12/2026 10:30)',
      'Aprobar la opinión «Útil», sin comentario (Obtener el carnet, 03/12/2026 10:30)',
    ]);
    flush();
  }));

  it('cancelar sin haber confirmado no vuelve a pedir la lista', fakeAsync(() => {
    montar([opinion(1)]);
    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.cancelar);
    po.asentar(300);
    expect(cargas.length).toBe(1);
    flush();
  }));

  it('cancelar con el pedido en vuelo relee la lista: el servidor pudo haberla moderado igual', fakeAsync(() => {
    montar([opinion(1), opinion(2)]);
    moderar.and.returnValue(NEVER);
    po.accionPrincipal(0)!.focus();
    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.confirmar);
    fuente.datos = [opinion(2)];
    po.pulsar(po.confirmacion()!.cancelar);
    po.asentar(300);
    expect(cargas.slice(1)).toEqual([[{ estado: 'PENDING', organismoId: undefined }, false]]);
    expect(po.contador()).toBe('1 opinión');
    expect((document.activeElement as HTMLElement).classList).toContain('feedlist-resultados');
    flush();
  }));

  it('si la respuesta se pierde, cerrar relee la lista', fakeAsync(() => {
    montar([opinion(1), opinion(2)]);
    moderar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.confirmar);
    expect(po.confirmacion()?.error).not.toBe('');
    fuente.datos = [opinion(2)];
    po.pulsar(po.confirmacion()!.cancelar);
    po.asentar(300);
    expect(cargas.length).toBe(2);
    expect(po.filas().length).toBe(1);
    flush();
  }));

  it('reintentar tras una respuesta perdida no le echa la culpa a otra persona, y la saca de la lista', fakeAsync(() => {
    montar([opinion(1), opinion(2)]);
    moderar.and.returnValues(throwError(() => new HttpErrorResponse({ status: 0 })), throwError(() => new OpinionYaModeradaError()));
    po.pulsar(po.accionPrincipal(0)!);
    po.pulsar(po.confirmacion()!.confirmar);
    po.pulsar(po.confirmacion()!.confirmar);
    expect(moderar).toHaveBeenCalledTimes(2);
    expect(po.confirmacion()?.error).toContain('Esta opinión ya estaba moderada');
    expect(po.confirmacion()?.error).not.toContain('persona');
    po.pulsar(po.confirmacion()!.cancelar);
    po.asentar(300);
    expect(po.filas().length).toBe(1);
    flush();
  }));

  it('si ya estaba moderada lo dice, y al cerrar sale de la lista sin soltar el foco', fakeAsync(() => {
    montar([opinion(1), opinion(2)]);
    po.fixture.autoDetectChanges(); // la fila sale recién al cerrar: en la app se redibuja antes de mover el foco
    moderar.and.returnValue(throwError(() => new OpinionYaModeradaError()));
    po.elegirDelMenu(0, 'Rechazar');
    po.pulsar(po.confirmacion()!.confirmar);
    expect(po.confirmacion()?.error).toContain(TEXTO_OPINION_YA_MODERADA);
    expect(po.filas().length).toBe(2);
    po.pulsar(po.confirmacion()!.cancelar);
    po.asentar(300);
    expect(po.filas().length).toBe(1);
    expect(po.mensajesDeAviso()).toEqual([]);
    expect(document.activeElement).toBe(po.filas()[0].querySelector('button'));
    flush();
  }));

  it('sin permiso para ver trámites ni organismos lo avisa, no ofrece ese filtro y deja moderar', fakeAsync(() => {
    const anonima = { tramiteTitulo: null, fichaSlug: null, localidadNombre: null, organismoNombre: null };
    montar([opinion(1, anonima)], { nombres: SIN_NOMBRES, rol: UserRole.ADMIN_BACKOFFICE });
    expect(texto('.feedlist-aviso')).toContain('Con tus permisos no se puede ver de qué trámite habla');
    expect(po.host.querySelector('.feedlist-aviso button')).toBeNull();
    expect(po.host.querySelector('#feedlist-organismo')).toBeNull();
    expect(po.filas()[0].textContent).toContain('Trámite no disponible');
    expect(po.accionPrincipal(0)?.textContent).toContain('Aprobar');
    flush();
  }));

  it('si fallaron los nombres, reintentar vuelve a cargar y el foco no se pierde', fakeAsync(() => {
    montar([opinion(1)], { nombres: { ...CON_NOMBRES, fichas: 'error' } });
    po.host.querySelector<HTMLButtonElement>('.feedlist-aviso button')!.click();
    po.asentar();
    expect(cargas.length).toBe(2);
    expect((document.activeElement as HTMLElement).classList).toContain('feedlist-resultados');
    flush();
  }));

  it('si la lista falla muestra su error sin un total inventado, y reintentar la recupera', fakeAsync(() => {
    montar([opinion(1)], { falla: true });
    expect(po.error()?.titulo).toBe('No pudimos cargar las opiniones');
    expect(po.contador()).toBe('');
    fuente.modo = 'ok';
    po.pulsar(po.error()!.reintentar);
    expect(po.filas().length).toBe(1);
    expect((document.activeElement as HTMLElement).classList).toContain('feedlist-resultados');
    flush();
  }));

  it('con la fuente simulada avisa que son de ejemplo', fakeAsync(() => {
    montar([], { fuenteSimulada: true });
    expect(texto('.form-aviso')).toContain('son de ejemplo');
    flush();
  }));
});
