import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable, firstValueFrom } from 'rxjs';
import { HttpErrorService } from '@core/services/http-error.service';
import { httpErrorInterceptor } from '@core/interceptors/http-error.interceptor';
import { AsignacionFormValue } from '../models/asignacion.vm';
import { AsignacionesHttpDataSource } from './asignaciones.http.datasource';

const FORM: AsignacionFormValue = {
  plantillaId: 'p-1', organismoId: 'o-1', activa: true, vigenteDesde: new Date(2026, 2, 1), vigenteHasta: null,
};
const REQUEST = { procedureTemplateId: 'p-1', organismId: 'o-1', active: true, effectiveFrom: '2026-03-01T00:00:00', effectiveTo: null };
const DTO = { ...REQUEST, id: 'as-1', adoptionStatus: 'PENDIENTE' };
const BASE = /\/api\/procedure-template-assignment$/;

describe('AsignacionesHttpDataSource', () => {
  let ds: AsignacionesHttpDataSource;
  let backend: HttpTestingController;
  let errores: jasmine.SpyObj<HttpErrorService>;

  beforeEach(() => {
    errores = jasmine.createSpyObj<HttpErrorService>('HttpErrorService', ['handleHttpError']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([httpErrorInterceptor])), provideHttpClientTesting(),
        { provide: HttpErrorService, useValue: errores },
      ],
    });
    ds = new AsignacionesHttpDataSource(TestBed.inject(HttpClient));
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('lista con los filtros que le pasan, y sin filtros no manda parámetros', async () => {
    const filtrada = firstValueFrom(ds.list({ plantillaId: 'p-1', organismoId: 'o-1' }));
    const pedido = backend.expectOne((req) => BASE.test(req.url));
    expect(pedido.request.params.toString()).toBe('procedureTemplateId=p-1&organismId=o-1');
    pedido.flush({ data: [DTO] });
    expect((await filtrada).map((a) => a.id)).toEqual(['as-1']);

    const todas = firstValueFrom(ds.list());
    const sinFiltro = backend.expectOne((req) => BASE.test(req.url));
    expect(sinFiltro.request.params.keys()).toEqual([]);
    sinFiltro.flush({ data: null });
    expect(await todas).toEqual([]);
  });

  it('crea con POST, edita con PUT y revoca con DELETE', async () => {
    const alta = firstValueFrom(ds.create(FORM));
    const post = backend.expectOne((req) => req.method === 'POST' && BASE.test(req.url));
    expect(post.request.body).toEqual(REQUEST);
    post.flush({ data: DTO });
    expect((await alta).id).toBe('as-1');

    const edicion = firstValueFrom(ds.update('as-1', { ...FORM, activa: false }));
    const put = backend.expectOne((req) => req.method === 'PUT' && req.url.endsWith('/as-1'));
    expect(put.request.body).toEqual({ ...REQUEST, active: false });
    put.flush({ data: DTO });
    await edicion;

    const baja = firstValueFrom(ds.revocar('as-1'));
    backend.expectOne((req) => req.method === 'DELETE' && req.url.endsWith('/as-1')).flush({ data: null });
    expect(await baja).toBeUndefined();
  });

  it('adoptar es un POST sin cuerpo y devuelve el id del trámite creado', async () => {
    const tramite = firstValueFrom(ds.adoptar('as-1'));
    const post = backend.expectOne((req) => req.method === 'POST' && req.url.endsWith('/as-1/adopt'));
    expect(post.request.body).toBeNull();
    post.flush({ data: { id: 'op-9', assignmentId: 'as-1' } }, { status: 201, statusText: 'Created' });
    expect(await tramite).toBe('op-9');
  });

  it('ningún rechazo abre el diálogo global: lo cuenta la pantalla', async () => {
    const pedidos: Observable<unknown>[] = [
      ds.list(), ds.getById('as-1'), ds.create(FORM), ds.update('as-1', FORM), ds.revocar('as-1'), ds.adoptar('as-1'),
    ];
    for (const pedido of pedidos) {
      const resultado = firstValueFrom(pedido).then(() => null, (e: unknown) => e as { status: number });
      backend.expectOne(() => true).flush({ code: 4080, message: 'crudo' }, { status: 409, statusText: 'Conflict' });
      expect((await resultado)?.status).toBe(409);
    }
    expect(errores.handleHttpError).not.toHaveBeenCalled();
  });
});
