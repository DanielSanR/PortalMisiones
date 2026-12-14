import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { SKIP_ERROR_INTERCEPTOR } from '@core/interceptors/http-error.interceptor';
import { AuditoriaHttpDataSource } from './auditoria.http.datasource';

const respuesta = <T>(data: T) => ({ code: 2013, details: null, data });

describe('AuditoriaHttpDataSource', () => {
  let ds: AuditoriaHttpDataSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), AuditoriaHttpDataSource],
    });
    ds = TestBed.inject(AuditoriaHttpDataSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('no es una fuente simulada', () => expect(ds.fuenteSimulada).toBeFalse());

  it('buscar manda página y filtros en la query, sin diálogo global, y desenvuelve la página', async () => {
    const pagina = firstValueFrom(ds.buscar({ filtros: { tipo: 'ROLE', actorId: 'u-1' }, pagina: 3, tamano: 20 }));
    const req = http.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/audit`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.toString()).toBe('page=3&size=20&entityType=ROLE&actorUserId=u-1');
    expect(req.request.context.get(SKIP_ERROR_INTERCEPTOR)).toBeTrue();
    req.flush(respuesta({
      content: [{ id: 'e-1', entityType: 'ROLE', entityId: 'r-1', action: 'CREATE', actorUserId: 'u-1', oldData: null, newData: '{"code":"X"}', createdAt: '2026-12-14T21:00:00' }],
      pageNumber: 3, pageSize: 20, totalElements: 61, totalPages: 4, last: true,
    }));
    const { eventos, total } = await pagina;
    expect(total).toBe(61);
    expect(eventos[0].despues).toEqual({ code: 'X' });
  });

  it('listarActores es un solo pedido al listado de usuarios, sin diálogo global, y se queda con id y email', async () => {
    const actores = firstValueFrom(ds.listarActores());
    const req = http.expectOne(`${environment.apiBaseUrl}/api/user`);
    expect(req.request.context.get(SKIP_ERROR_INTERCEPTOR)).toBeTrue();
    req.flush(respuesta([{ id: 'u-1', email: 'ana@misiones.gov.ar', accountActive: true, role: null }]));
    expect(await actores).toEqual([{ id: 'u-1', email: 'ana@misiones.gov.ar' }]);
  });
});
