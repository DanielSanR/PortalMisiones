import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { SKIP_ERROR_INTERCEPTOR } from '@core/interceptors/http-error.interceptor';
import { ConsultaDeAnalitica } from '../models/analitica.vm';
import { AnaliticaHttpDataSource } from './analitica.http.datasource';

const TODOS: ConsultaDeAnalitica = { desde: new Date('2026-11-15T00:00:00Z'), organismoId: null, limite: 5 };
const respuesta = <T>(data: T) => ({ code: 2013, details: 'Consulta realizada con éxito.', data });

describe('AnaliticaHttpDataSource', () => {
  let ds: AnaliticaHttpDataSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), AnaliticaHttpDataSource] });
    ds = TestBed.inject(AnaliticaHttpDataSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function pedido(metrica: string): TestRequest {
    const req = http.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/analytics/${metrica}`);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(SKIP_ERROR_INTERCEPTOR)).withContext('sin diálogo global').toBeTrue();
    return req;
  }

  it('no es una fuente simulada', () => expect(ds.fuenteSimulada).toBeFalse());

  it('trámites más consultados: período y límite en la query, y las filas mapeadas en el orden del servidor', async () => {
    const filas = firstValueFrom(ds.tramitesMasConsultados(TODOS));
    const req = pedido('top-procedures');
    expect(req.request.params.toString()).toBe('from=2026-11-15&limit=5');
    req.flush(respuesta([{ procedureId: 'p-1', title: 'Obtener el carnet', organismId: 'o-1', organismName: 'IPS', views: 12 }]));
    expect(await filas).toEqual([{ tramiteId: 'p-1', titulo: 'Obtener el carnet', organismoId: 'o-1', organismoNombre: 'IPS', consultas: 12 }]);
  });

  it('búsquedas frecuentes: con organismo, lo manda; el texto llega tal como se escribió', async () => {
    const filas = firstValueFrom(ds.busquedasFrecuentes({ ...TODOS, organismoId: 'o-1' }));
    const req = pedido('frequent-searches');
    expect(req.request.params.toString()).toBe('from=2026-11-15&organismId=o-1&limit=5');
    req.flush(respuesta([{ searchTerm: ' DNI', searches: 3 }]));
    expect(await filas).toEqual([{ termino: ' DNI', busquedas: 3 }]);
  });

  it('satisfacción: conserva los totales y el porcentaje sin redondear', async () => {
    const filas = firstValueFrom(ds.satisfaccion(TODOS));
    pedido('satisfaction').flush(respuesta([{
      procedureId: 'p-1', title: 'Obtener el carnet', organismId: 'o-1', organismName: 'IPS',
      totalResponses: 3, usefulResponses: 2, notUsefulResponses: 1, satisfactionRate: 66.66666666666667,
    }]));
    expect(await filas).toEqual([{
      tramiteId: 'p-1', titulo: 'Obtener el carnet', organismoId: 'o-1', organismoNombre: 'IPS', opiniones: 3, utiles: 2, porcentajeUtil: 66.66666666666667,
    }]);
  });

  it('sin `data`, ninguna fila', async () => {
    const filas = firstValueFrom(ds.satisfaccion(TODOS));
    pedido('satisfaction').flush(respuesta(null));
    expect(await filas).toEqual([]);
  });
});
