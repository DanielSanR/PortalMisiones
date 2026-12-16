import { ApplicationRef, Component, Directive, EventEmitter, Input, Output, TemplateRef, ViewContainerRef, inject } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, Observable, Subject, firstValueFrom, of, throwError } from 'rxjs';
import { LayoutChromeService } from '@core/services/layout-chrome.service';
import { AccionWorkflow, FichaLocalVM, FichasLocalesFacade } from '@features/fichas-locales';
import type { FormDialogData } from '@shared/components/form-dialog';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import {
  confirmacionAbierta, errorDeConfirmacion, pulsarEnConfirmacion, tituloDeConfirmacion, dibujarDialogos,
} from '@shared/components/confirm-dialog/testing/confirmacion.testing';
import { PuntosAtencionPanelComponent } from '../components/puntos-atencion-panel/puntos-atencion-panel.component';
import { HistorialVersionesComponent } from '../components/historial-versiones/historial-versiones.component';
import { FichaDetailComponent } from './ficha-detail.component';

/** Reemplaza al panel real (trae su propio facade): solo importa dónde se dibuja y con qué inputs. */
@Component({ selector: 'app-puntos-atencion-panel', standalone: true, template: '<p class="puntos-stub">puntos</p>' })
class PuntosPanelStub {
  @Input() fichaId = '';
  @Input() localidad: string | null = null;
  @Input() fichaActiva = true;
  @Input() cabecera = false;
  @Input() tituloId = '';
  @Input() enfocarTitulo = false;
  @Output() tituloEnfocado = new EventEmitter<void>();
}

/** Reemplaza al historial (pide sus versiones por el facade): tiene su propio spec. */
@Component({ selector: 'app-historial-versiones', standalone: true, template: '{{ fichaId }} v{{ version }}' })
class HistorialStub {
  @Input() fichaId = '';
  @Input() version = 0;
}

let SIMULADA = false;
/** Transiciones que ofrece el facade en el test en curso. */
let ACCIONES: AccionWorkflow[] = [];
/** Lo que devuelve `FichasLocalesFacade.urlPublica` en el test en curso (`null` = la fuente no tiene). */
let URL_PUBLICA: string | null = null;

/** Gating por permiso: dibuja solo si el permiso está en `PERMISOS`. */
let PERMISOS: string[] = [];
@Directive({ selector: '[appHasPermission]', standalone: true })
class HasPermissionStub {
  private readonly tpl = inject(TemplateRef<unknown>);
  private readonly vc = inject(ViewContainerRef);
  @Input() set appHasPermission(valor: string | string[]) {
    const lista = Array.isArray(valor) ? valor : [valor];
    this.vc.clear();
    if (lista.some((p) => PERMISOS.includes(p))) this.vc.createEmbeddedView(this.tpl);
  }
}

const FICHA: FichaLocalVM = {
  id: 'f-1', slug: 'obtener-licencia-posadas', estado: 'BORRADOR', activa: true, version: 3,
  adopcionId: 'a-1', localidadId: 'l-1', url: 'https://licencias.posadas.gob.ar',
  requisitos: 'DNI vigente', costos: 'Gratis',
  plantillaId: 'p-1', plantillaTitulo: 'Obtener la licencia de conducir',
  organismoId: 'o-1', organismoNombre: 'Municipalidad de Posadas', localidadNombre: 'Posadas',
};

describe('FichaDetailComponent', () => {
  beforeEach(() => { URL_PUBLICA = null; });

  let fixture: ComponentFixture<FichaDetailComponent>;
  let fragment$: BehaviorSubject<string | null>;
  let facade: jasmine.SpyObj<FichasLocalesFacade>;

  const el = (): HTMLElement => fixture.nativeElement;

  async function crear(ficha: FichaLocalVM | Error, permisos = ['UPDATE_VARIANT', 'READ_ADOPTION', 'READ_ATTENTION_POINT'], fragmento: string | null = null): Promise<void> {
    PERMISOS = permisos;
    fragment$ = new BehaviorSubject<string | null>(fragmento);
    facade = jasmine.createSpyObj<FichasLocalesFacade>('FichasLocalesFacade', ['getDetalle', 'urlPublica', 'ejecutar', 'rechazar', 'desactivar']);
    facade.getDetalle.and.returnValue(ficha instanceof Error ? throwError(() => ficha) : of(ficha));
    facade.urlPublica.and.returnValue(URL_PUBLICA);
    Object.assign(facade, { accionesWorkflow$: of(() => ACCIONES), fuenteSimulada: SIMULADA });

    await TestBed.configureTestingModule({
      imports: [FichaDetailComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: FichasLocalesFacade, useValue: facade },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'f-1' })), fragment: fragment$ } },
        { provide: MatDialog, useValue: jasmine.createSpyObj<MatDialog>('MatDialog', ['open']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']) },
      ],
    })
      .overrideComponent(FichaDetailComponent, {
        remove: { imports: [PuntosAtencionPanelComponent, HistorialVersionesComponent, HasPermissionDirective] },
        add: { imports: [PuntosPanelStub, HistorialStub, HasPermissionStub] },
      })
      .compileComponents();

    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(FichaDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  describe('ficha cargada', () => {
    beforeEach(() => crear(FICHA));

    it('usa el lenguaje del formulario: membrete de ficha y tarjeta de dos paneles en modo lectura, sin las cards viejas', () => {
      expect(el().querySelector('header.detail-header--flush.detail-header--ficha')).not.toBeNull();
      expect(el().querySelector('.ficha-paneles.ficha-paneles--lectura')).not.toBeNull();
      expect(el().querySelectorAll('.ficha-paneles__panel').length).toBe(2);
      expect(el().querySelector('.ficha-paneles--separados')).toBeNull();
      expect(el().querySelector('app-form-actions')).toBeNull();
    });

    it('el membrete trae el trámite, el slug, la localidad, el organismo y la versión', () => {
      const membrete = el().querySelector('header.detail-header')!.textContent!;
      for (const texto of ['Obtener la licencia de conducir', 'obtener-licencia-posadas', 'Posadas', 'Municipalidad de Posadas', 'Versión 3']) {
        expect(membrete).toContain(texto);
      }
    });

    it('"Desactivar" va al membrete (con UPDATE_VARIANT) y lleva al enlace de la adopción', () => {
      const acciones = el().querySelector('.detail-header__actions')!;
      expect(acciones.textContent).toContain('Desactivar');
      expect(acciones.querySelector('a.detail-link')!.getAttribute('href')).toBe('/dashboard/tramites/adopciones/detalle/a-1');
    });

    it('los datos se muestran como el formulario los pide: localidad, URL, slug, requisitos y costos', () => {
      const panel = el().querySelector('.ficha-paneles__panel')!.textContent!;
      for (const texto of ['Localidad', 'https://licencias.posadas.gob.ar', 'obtener-licencia-posadas', 'DNI vigente', 'Gratis']) {
        expect(panel).toContain(texto);
      }
    });

    it('los puntos de atención son un panel de primer nivel con cabecera propia y sin foco forzado', () => {
      const lateral = el().querySelector('.ficha-paneles__panel--lateral')!;
      expect(lateral.id).toBe('puntos-atencion');
      expect(lateral.getAttribute('aria-labelledby')).toBe('fichadet-puntos');
      const panel = lateral.querySelector('app-puntos-atencion-panel')!;
      expect(panel).not.toBeNull();
    });

    it('una ficha borrador no ofrece vista previa pública', () => {
      expect(el().textContent).not.toContain('Vista previa pública');
    });
  });

  describe('con #puntos-atencion', () => {
    it('le pide al panel de puntos que lleve el foco a su título', async () => {
      await crear(FICHA, undefined, 'puntos-atencion');
      const stub = fixture.debugElement.query((d) => d.name === 'app-puntos-atencion-panel').componentInstance as PuntosPanelStub;
      expect(stub.cabecera).toBeTrue();
      expect(stub.tituloId).toBe('fichadet-puntos');
      // La localidad de la ficha: el diálogo del punto la usa para ubicar la dirección y centrar el mapa.
      expect(stub.localidad).toBe(FICHA.localidadNombre);
      expect(stub.enfocarTitulo).toBeTrue();
    });

    it('sin fragmento no pide foco', async () => {
      await crear(FICHA);
      const stub = fixture.debugElement.query((d) => d.name === 'app-puntos-atencion-panel').componentInstance as PuntosPanelStub;
      expect(stub.enfocarTitulo).toBeFalse();
    });
  });

  describe('foco por fragmento: una sola vez por navegación', () => {
    const stub = (): PuntosPanelStub =>
      fixture.debugElement.query((d) => d.name === 'app-puntos-atencion-panel').componentInstance as PuntosPanelStub;

    it('se apaga cuando el panel avisa que ya enfocó, y un panel recreado no lo recibe de nuevo', async () => {
      await crear(FICHA, undefined, 'puntos-atencion');
      expect(stub().enfocarTitulo).toBeTrue();

      stub().tituloEnfocado.emit();
      fixture.detectChanges();
      expect(stub().enfocarTitulo).toBeFalse();

      // Como tras "Desactivar" o "Reintentar": el detalle relee y el panel se crea de nuevo.
      fixture.componentInstance.reintentar();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(stub().enfocarTitulo).toBeFalse();
    });

    it('una nueva navegación al fragmento lo vuelve a prender', async () => {
      await crear(FICHA, undefined, 'puntos-atencion');
      stub().tituloEnfocado.emit();
      fixture.detectChanges();

      fragment$.next(null);
      fragment$.next('puntos-atencion');
      fixture.detectChanges();
      expect(stub().enfocarTitulo).toBeTrue();
    });
  });

  describe('fuente simulada', () => {
    it('avisa de forma persistente', async () => {
      SIMULADA = true;
      await crear(FICHA);
      SIMULADA = false;
      const aviso = el().querySelector('.form-aviso[role="note"]')!;
      expect(aviso.textContent).toContain('Datos de ejemplo');
    });

    it('con fuente real no avisa', async () => {
      await crear(FICHA);
      expect(el().querySelector('.form-aviso[role="note"]')).toBeNull();
    });
  });

  describe('permisos', () => {
    it('sin READ_ATTENTION_POINT no dibuja el panel de puntos y los datos ocupan toda la tarjeta', async () => {
      await crear(FICHA, ['UPDATE_VARIANT']);
      expect(el().querySelector('app-puntos-atencion-panel')).toBeNull();
      expect(el().querySelectorAll('.ficha-paneles__panel').length).toBe(1);
    });

    it('sin UPDATE_VARIANT no ofrece "Desactivar" y sin READ_ADOPTION no enlaza a la adopción', async () => {
      await crear(FICHA, ['READ_ATTENTION_POINT']);
      expect(el().querySelector('.detail-header__actions')!.textContent).not.toContain('Desactivar');
      expect(el().querySelector('.detail-header__actions a')).toBeNull();
    });
  });

  describe('estados particulares', () => {
    it('desactivada: lo dice en el membrete y no ofrece "Desactivar"', async () => {
      await crear({ ...FICHA, activa: false });
      expect(el().querySelector('.pill--inactive')!.textContent).toContain('Desactivada');
      expect(el().querySelector('.detail-header__notice')!.textContent).toContain('Está desactivada');
      expect(el().querySelector('.detail-header__actions')!.textContent).not.toContain('Desactivar');
    });

    it('desactivada: los puntos de atención se ven pero no se pueden agregar ni editar', async () => {
      await crear({ ...FICHA, activa: false });
      const stub = fixture.debugElement.query((d) => d.name === 'app-puntos-atencion-panel').componentInstance as PuntosPanelStub;
      expect(stub.fichaActiva).toBeFalse();
    });

    it('rechazada: muestra el motivo y dice que hay que corregirla y reenviarla', async () => {
      await crear({ ...FICHA, estado: 'RECHAZADO', motivoRechazo: 'Faltan los costos.' });
      expect(el().querySelector('[data-aviso="rechazada"]')!.textContent).toContain('Faltan los costos.');
      expect(el().querySelector('.fichadet-ayuda')!.textContent).toContain('volvé a enviarla a revisión');
    });

    it('sin rechazo vigente no hay aviso de motivo', async () => {
      await crear({ ...FICHA, estado: 'EN_REVISION', motivoRechazo: null });
      expect(el().querySelector('[data-aviso="rechazada"]')).toBeNull();
    });

    it('despublicada: explica la salida (desactivar y crear otra) y no promete republicar', async () => {
      await crear({ ...FICHA, estado: 'DESPUBLICADO' });
      const ayuda = el().querySelector('.fichadet-ayuda')!.textContent!;
      expect(ayuda).toContain('no se puede volver a publicar');
      expect(ayuda).toContain('desactivá esta ficha y creá otra');
      expect(el().textContent).not.toContain('Republicar');
    });

    it('despublicada y desactivada: invita a crear otra, no a reactivarla', async () => {
      await crear({ ...FICHA, estado: 'DESPUBLICADO', activa: false });
      expect(el().querySelector('.fichadet-ayuda')!.textContent).toContain('creá otra ficha');
      expect(el().querySelector('.detail-header__notice')!.textContent).not.toContain('Para reactivarla');
    });

    it('un estado que el front no conoce no rompe la pantalla', async () => {
      await crear({ ...FICHA, estado: 'EN_OBSERVACION' as FichaLocalVM['estado'] });
      expect(el().querySelector('header.detail-header')!.textContent).toContain('En observacion');
      expect(el().querySelector('.fichadet-ayuda')!.textContent).toContain('Este estado es nuevo');
    });

    it('publicada y activa: muestra la vista previa pública (sin URL de la fuente, lo aclara)', async () => {
      await crear({ ...FICHA, estado: 'PUBLICADO' });
      expect(el().textContent).toContain('Vista previa pública');
      expect(el().textContent).toContain('La vista previa todavía no está disponible');
    });

    it('publicada pero con el trámite del organismo no vigente: no ofrece el enlace y dice que no se ve en el portal (M6)', async () => {
      URL_PUBLICA = 'https://api/procedure/obtener-licencia-posadas';
      await crear({ ...FICHA, estado: 'PUBLICADO', adopcionNoVigente: 'vencida' });

      const aviso = el().querySelector('[data-aviso="vista-previa-no-vigente"]')!;
      expect(aviso.textContent).toContain('el trámite del organismo ya venció');
      expect(el().querySelector('.fichadet-publicacion a')).toBeNull();
      expect(el().querySelector('.fichadet-ayuda')!.textContent).toContain('hoy no se ve en el portal');
      expect(el().querySelector('.fichadet-ayuda')!.textContent).not.toContain('Se ve en el portal.');
    });

    it('publicada, activa y con el trámite vigente: ofrece el enlace de la fuente', async () => {
      URL_PUBLICA = 'https://api/procedure/obtener-licencia-posadas';
      await crear({ ...FICHA, estado: 'PUBLICADO', adopcionNoVigente: null });

      expect(el().querySelector<HTMLAnchorElement>('.fichadet-publicacion a')!.getAttribute('href')).toBe('https://api/procedure/obtener-licencia-posadas');
      expect(el().querySelector('[data-aviso="vista-previa-no-vigente"]')).toBeNull();
    });

    describe('publicar según la vigencia del trámite', () => {
      /** Los botones de la cabecera viven en el shell: acá se dibuja el template que la pantalla le pasa. */
      async function botones(ficha: FichaLocalVM): Promise<(texto: string) => HTMLButtonElement> {
        ACCIONES = ['publicar', 'rechazar'];
        await crear(ficha);
        const vista = (await firstValueFrom(TestBed.inject(LayoutChromeService).actions$))!.createEmbeddedView({});
        TestBed.inject(ApplicationRef).attachView(vista);
        vista.detectChanges();
        const nodos = vista.rootNodes.filter((n): n is HTMLButtonElement => n instanceof HTMLButtonElement);
        nodos.forEach((n) => el().appendChild(n)); // que el motivo y el clic se comporten como en la pantalla
        return (texto) => nodos.find((n) => n.textContent!.trim() === texto)!;
      }
      afterEach(() => { ACCIONES = []; });

      it('vencido: "Publicar" se ve no disponible y no abre la confirmación; "Rechazar" sigue disponible', async () => {
        const boton = await botones({ ...FICHA, estado: 'EN_REVISION', adopcionNoVigente: 'vencida' });
        expect(boton('Publicar').getAttribute('aria-disabled')).toBe('true');
        expect(boton('Publicar').disabled).toBeFalse();
        expect(boton('Rechazar').getAttribute('aria-disabled')).not.toBe('true');
        boton('Publicar').click();
        expect(TestBed.inject(MatDialog).open).not.toHaveBeenCalled();
        expect(el().querySelector('.fichadet-ayuda')!.textContent)
          .toContain('No se puede publicar porque el trámite del organismo ya venció.');
      });

      it('vigente: "Publicar" está disponible', async () => {
        const boton = await botones({ ...FICHA, estado: 'EN_REVISION', adopcionNoVigente: null });
        expect(boton('Publicar').getAttribute('aria-disabled')).not.toBe('true');
      });
    });

    it('backend viejo, ficha sin contenido (B1): lo avisa, no muestra campos vacíos como reales ni enlaza a una adopción sin id', async () => {
      await crear({ ...FICHA, adopcionId: '', localidadId: '', url: null, requisitos: null, costos: null, localidadNombre: null, sinContenido: true });

      expect(el().querySelector('[data-aviso="sin-contenido"]')!.textContent)
        .toContain('El servidor todavía no entrega el contenido de la ficha; no se puede editar hasta que se actualice.');
      expect(el().querySelector('[data-aviso="datos-sin-contenido"]')).not.toBeNull();
      expect(el().textContent).not.toContain('Sin requisitos cargados.');
      expect(el().querySelector('.detail-header__actions')!.textContent).not.toContain('Ver trámite del organismo');
    });

    it('sin URL, requisitos ni costos cargados lo dice campo por campo (no "no disponible")', async () => {
      await crear({ ...FICHA, url: null, requisitos: null, costos: null });
      const panel = el().querySelector('.ficha-paneles__panel')!.textContent!;
      expect(panel).toContain('Sin URL');
      expect(panel).toContain('Sin requisitos cargados.');
      expect(panel).toContain('Sin costos cargados.');
      expect(panel).not.toContain('No disponible');
      expect(el().querySelector('.detail-header__notice')).toBeNull();
    });

    it('si no se pudo resolver el nombre de la localidad, solo eso figura como no disponible', async () => {
      await crear({ ...FICHA, localidadNombre: null });
      const panel = el().querySelector('.ficha-paneles__panel')!.textContent!;
      expect(panel).toContain('No disponible');
      expect(panel).toContain(FICHA.requisitos!);
    });

    it('si la ficha no existe muestra el estado "no existe" con salida al listado y sin reintentar', async () => {
      await crear(Object.assign(new Error('x'), { status: 404 }));
      const estado = el().querySelector('.load-state[role="alert"]')!;
      expect(estado).not.toBeNull();
      expect(el().querySelector('.ficha-paneles')).toBeNull();
      expect(estado.textContent).toContain('Ir al listado');
    });
  });
});

/**
 * Caracterización de la carga (cargando / error con reintento) y de las confirmaciones (acción de workflow y
 * desactivar) con el `MatDialog` real: el `describe` de arriba lo reemplaza por un espía.
 */
describe('FichaDetailComponent · carga y confirmaciones', () => {
  let fixture: ComponentFixture<FichaDetailComponent>;
  let facade: jasmine.SpyObj<FichasLocalesFacade>;
  let avisos: jasmine.Spy;

  const el = (): HTMLElement => fixture.nativeElement;
  const botones = (raiz: Element): string[] =>
    Array.from(raiz.querySelectorAll('button')).map((b) => b.textContent!.trim());
  const dialog = (): MatDialog => fixture.debugElement.injector.get(MatDialog);

  function crear(detalle$: Observable<FichaLocalVM>, permisos: string[] = []): void {
    PERMISOS = permisos;
    facade = jasmine.createSpyObj<FichasLocalesFacade>('FichasLocalesFacade', ['getDetalle', 'urlPublica', 'ejecutar', 'rechazar', 'desactivar']);
    facade.getDetalle.and.returnValue(detalle$);
    facade.urlPublica.and.returnValue(null);
    Object.assign(facade, { accionesWorkflow$: of(() => []), fuenteSimulada: false });
    TestBed.configureTestingModule({
      imports: [FichaDetailComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: FichasLocalesFacade, useValue: facade },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'f-1' })), fragment: of(null) } },
      ],
    }).overrideComponent(FichaDetailComponent, {
      remove: { imports: [PuntosAtencionPanelComponent, HistorialVersionesComponent, HasPermissionDirective] },
      add: { imports: [PuntosPanelStub, HistorialStub, HasPermissionStub] },
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(FichaDetailComponent);
    // El componente importa `MatSnackBarModule`: su `MatSnackBar` es el de su propio injector.
    avisos = spyOn(fixture.debugElement.injector.get(MatSnackBar), 'open');
    fixture.detectChanges();
  }

  afterEach(() => dialog().closeAll());

  describe('carga', () => {
    it('mientras carga lo dice, sin dibujar la ficha', () => {
      crear(new Subject<FichaLocalVM>());

      const cargando = el().querySelector('.loading-inline[role="status"]')!;
      expect(cargando.textContent).toContain('Cargando la ficha…');
      expect(cargando.querySelector('i.ph-spinner-gap.spin')).not.toBeNull();
      expect(el().querySelector('.fichadet')).toBeNull();
      expect(el().querySelector('.load-state')).toBeNull();
    });

    it('si la carga falla ofrece reintentar o ir al listado, con el texto propio de la ficha', () => {
      crear(throwError(() => new HttpErrorResponse({ status: 500 })));

      const error = el().querySelector('.load-state[role="alert"]')!;
      expect(error.querySelector('.load-state__icono i.ph-cloud-slash')).not.toBeNull();
      expect(error.querySelector('h2.load-state__titulo')!.textContent).toBe('No pudimos cargar la ficha');
      expect(error.querySelector('p.load-state__texto')!.textContent).toContain('Intentá de nuevo; si sigue, avisá a Soporte.');
      expect(botones(error.querySelector('.load-state__acciones')!)).toEqual(['Reintentar', 'Ir al listado']);
    });

    it('"Reintentar" vuelve a pedirla y, si llega, dibuja la ficha', () => {
      crear(throwError(() => new HttpErrorResponse({ status: 500 })));
      facade.getDetalle.and.returnValue(of(FICHA));

      el().querySelector<HTMLButtonElement>('.load-state__acciones button')!.click();
      fixture.detectChanges();

      expect(facade.getDetalle).toHaveBeenCalledTimes(2);
      expect(el().querySelector('.load-state')).toBeNull();
      expect(el().querySelector('.fichadet')).not.toBeNull();
    });

    it('si no existe, el ícono y los botones cambian: solo queda ir al listado', () => {
      crear(throwError(() => new HttpErrorResponse({ status: 404 })));

      const error = el().querySelector('.load-state[role="alert"]')!;
      expect(error.querySelector('.load-state__icono i.ph-file-x')).not.toBeNull();
      expect(error.querySelector('h2.load-state__titulo')!.textContent).toBe('Esa ficha no existe');
      expect(botones(error.querySelector('.load-state__acciones')!)).toEqual(['Ir al listado']);

      error.querySelector<HTMLButtonElement>('.load-state__acciones button')!.click();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledOnceWith(['/dashboard/tramites/fichas']);
    });
  });

  describe('publicada pero desactivada', () => {
    const INACTIVA: FichaLocalVM = { ...FICHA, estado: 'PUBLICADO', activa: false, adopcionNoVigente: 'vencida' };

    it('"Despublicar" la saca con el `DELETE` (sirve con el trámite vencido), avisa y relee', fakeAsync(() => {
      crear(of(INACTIVA), ['UPDATE_VARIANT']);
      const boton = Array.from(el().querySelectorAll<HTMLButtonElement>('.detail-header__actions button'));
      expect(boton.map((b) => b.textContent!.trim())).toEqual(['Despublicar']);

      facade.desactivar.and.returnValue(of(undefined));
      facade.getDetalle.and.returnValue(of({ ...INACTIVA, estado: 'DESPUBLICADO' }));
      boton[0].click();
      dibujarDialogos(dialog());
      expect(tituloDeConfirmacion()).toBe('¿Despublicar la ficha?');
      pulsarEnConfirmacion('Sí, despublicar');
      flush();
      fixture.detectChanges();

      expect(facade.desactivar).toHaveBeenCalledOnceWith('f-1');
      expect(facade.ejecutar).not.toHaveBeenCalled();
      expect(avisos.calls.mostRecent().args[0]).toBe('Ficha despublicada');
      expect(el().querySelector('.detail-header__actions button')).toBeNull();
    }));

    it('sin UPDATE_VARIANT no la ofrece', () => {
      crear(of(INACTIVA));
      expect(el().querySelector('.detail-header__actions button')).toBeNull();
    });
  });

  describe('acción de workflow', () => {
    beforeEach(() => crear(of(FICHA)));

    const pedir = (): void => {
      fixture.componentInstance.ejecutar(FICHA, 'enviar-a-revision');
      fixture.detectChanges();
    };

    it('pide confirmación y no ejecuta hasta confirmar', () => {
      pedir();

      expect(tituloDeConfirmacion()).toBe('¿Enviar la ficha a revisión?');
      expect(facade.ejecutar).not.toHaveBeenCalled();
    });

    it('al confirmar ejecuta, avisa y muestra la ficha que devolvió la acción sin volver a pedirla', fakeAsync(() => {
      facade.ejecutar.and.returnValue(of({ ...FICHA, estado: 'EN_REVISION', version: 4 }));
      pedir();

      pulsarEnConfirmacion('Sí, enviar');
      flush();
      fixture.detectChanges();

      expect(facade.ejecutar).toHaveBeenCalledOnceWith('f-1', 'enviar-a-revision');
      expect(avisos).toHaveBeenCalledOnceWith('Ficha enviada a revisión', 'OK', { duration: 3000, panelClass: 'snackbar-success' });
      expect(facade.getDetalle).toHaveBeenCalledTimes(1);
      expect(el().querySelector('header.detail-header')!.textContent).toContain('Versión 4');
    }));

    it('al cancelar sin haber intentado no ejecuta, no avisa y no relee', fakeAsync(() => {
      pedir();

      pulsarEnConfirmacion('Cancelar');
      flush();

      expect(facade.ejecutar).not.toHaveBeenCalled();
      expect(avisos).not.toHaveBeenCalled();
      expect(facade.getDetalle).toHaveBeenCalledTimes(1);
    }));

    it('si la acción falla el motivo queda en el diálogo; al cancelar después, la ficha se relee', fakeAsync(() => {
      facade.ejecutar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      pedir();

      pulsarEnConfirmacion('Sí, enviar');
      tick();
      fixture.detectChanges();

      expect(confirmacionAbierta()).not.toBeNull();
      expect(errorDeConfirmacion()).not.toBe('');
      expect(avisos).not.toHaveBeenCalled();

      pulsarEnConfirmacion('Cancelar');
      flush();

      expect(avisos).not.toHaveBeenCalled();
      expect(facade.getDetalle).toHaveBeenCalledTimes(2);
    }));
  });

  describe('foco después de una acción: el botón que la abrió ya no está (WCAG 2.4.3)', () => {
    const titulo = (): HTMLElement => el().querySelector<HTMLElement>('.detail-header__title')!;

    beforeEach(() => {
      crear(of(FICHA));
      document.body.append(fixture.nativeElement);
    });

    afterEach(() => fixture.nativeElement.remove());

    const CASOS = [
      ['enviar-a-revision', 'Sí, enviar', 'EN_REVISION'],
      ['publicar', 'Sí, publicar', 'PUBLICADO'],
      ['despublicar', 'Sí, despublicar', 'DESPUBLICADO'],
    ] as const;
    for (const [accion, boton, estado] of CASOS) {
      it(`${accion}: va al título de la ficha`, fakeAsync(() => {
        facade.ejecutar.and.returnValue(of({ ...FICHA, estado }));
        fixture.componentInstance.ejecutar(FICHA, accion);
        fixture.detectChanges();
        pulsarEnConfirmacion(boton);
        flush();
        expect(document.activeElement).toBe(titulo());
      }));
    }

    function desactivar(relectura$: Observable<FichaLocalVM>): void {
      facade.desactivar.and.returnValue(of(undefined));
      facade.getDetalle.and.returnValue(relectura$);
      fixture.componentInstance.desactivar(FICHA);
      fixture.detectChanges();
      pulsarEnConfirmacion('Sí, desactivar');
      flush();
      fixture.detectChanges();
    }

    it('desactivar: espera a la relectura y va al título', fakeAsync(() => {
      const relectura$ = new Subject<FichaLocalVM>();
      desactivar(relectura$);
      expect(el().querySelector('.loading-inline')).not.toBeNull();

      relectura$.next({ ...FICHA, activa: false });
      expect(document.activeElement).toBe(titulo());
      expect(el().querySelector('header.detail-header')!.textContent).toContain('Desactivada');
    }));

    it('si la relectura falla, va a "Reintentar"', fakeAsync(() => {
      desactivar(throwError(() => new HttpErrorResponse({ status: 500 })));
      expect(document.activeElement?.textContent).toContain('Reintentar');
    }));
  });

  describe('rechazar', () => {
    const EN_REVISION: FichaLocalVM = { ...FICHA, estado: 'EN_REVISION' };
    let cierre$: Subject<FichaLocalVM | undefined>;
    let datos: FormDialogData<FichaLocalVM>;

    beforeEach(async () => {
      crear(of(EN_REVISION));
      document.body.append(fixture.nativeElement);
      cierre$ = new Subject();
      const open = spyOn(dialog(), 'open').and.returnValue({ afterClosed: () => cierre$ } as never);
      fixture.componentInstance.ejecutar(EN_REVISION, 'rechazar');
      fixture.componentInstance.ejecutar(EN_REVISION, 'rechazar');
      await new Promise((listo) => setTimeout(listo, 50));
      expect(open).withContext('un doble clic no abre dos').toHaveBeenCalledTimes(1);
      datos = open.calls.mostRecent().args[1]!.data as FormDialogData<FichaLocalVM>;
    });

    afterEach(() => fixture.nativeElement.remove());

    it('con el motivo rechaza, avisa, muestra el motivo con el foco y el historial recibe la versión nueva', () => {
      facade.rechazar.and.returnValue(of({ ...FICHA, estado: 'RECHAZADO', motivoRechazo: 'Faltan los costos.', version: 4 }));
      datos.guardar({ motivo: 'Faltan los costos.' }).subscribe((rechazada) => cierre$.next(rechazada));
      fixture.detectChanges();

      expect(facade.rechazar).toHaveBeenCalledOnceWith('f-1', 'Faltan los costos.');
      expect(avisos).toHaveBeenCalledOnceWith('Ficha rechazada', 'OK', { duration: 3000, panelClass: 'snackbar-success' });
      const aviso = el().querySelector<HTMLElement>('[data-aviso="rechazada"]')!;
      expect(aviso.textContent).toContain('Faltan los costos.');
      expect(document.activeElement).toBe(aviso);
      expect(el().querySelector('app-historial-versiones')!.textContent).toBe('f-1 v4');
      expect(facade.getDetalle).toHaveBeenCalledTimes(1);
    });

    it('si falló y se cierra, la ficha se relee; si se cierra sin intentar, no', () => {
      cierre$.next(undefined);
      expect(facade.getDetalle).toHaveBeenCalledTimes(1);

      facade.rechazar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 4077 } })));
      datos.guardar({ motivo: 'x' }).subscribe({ error: () => cierre$.next(undefined) });
      expect(facade.getDetalle).toHaveBeenCalledTimes(2);
      expect(avisos).not.toHaveBeenCalled();
    });
  });

  describe('desactivar', () => {
    beforeEach(() => crear(of(FICHA)));

    const pedir = (): void => {
      fixture.componentInstance.desactivar(FICHA);
      fixture.detectChanges();
    };

    it('al confirmar desactiva, avisa y relee la ficha (el backend decide el estado final)', fakeAsync(() => {
      facade.desactivar.and.returnValue(of(undefined));
      pedir();
      expect(tituloDeConfirmacion()).toBe('¿Desactivar la ficha?');

      pulsarEnConfirmacion('Sí, desactivar');
      flush();

      expect(facade.desactivar).toHaveBeenCalledOnceWith('f-1');
      expect(avisos).toHaveBeenCalledOnceWith('Ficha desactivada', 'OK', { duration: 3000, panelClass: 'snackbar-success' });
      expect(facade.getDetalle).toHaveBeenCalledTimes(2);
    }));

    it('al cancelar no desactiva, no avisa y no relee', fakeAsync(() => {
      pedir();

      pulsarEnConfirmacion('Cancelar');
      flush();

      expect(facade.desactivar).not.toHaveBeenCalled();
      expect(avisos).not.toHaveBeenCalled();
      expect(facade.getDetalle).toHaveBeenCalledTimes(1);
    }));
  });
});
