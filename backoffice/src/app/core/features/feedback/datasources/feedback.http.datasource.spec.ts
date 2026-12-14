import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { SKIP_ERROR_INTERCEPTOR } from '@core/interceptors/http-error.interceptor';
import { ProcedureFeedbackResponseDTO } from '../models/feedback.dto';
import { FeedbackHttpDataSource } from './feedback.http.datasource';

const URL_BASE = `${environment.apiBaseUrl}/api/procedure-feedback`;
const DTO: ProcedureFeedbackResponseDTO = {
  id: 'fb-1', otlId: 'fl-1', organismId: 'org-1', useful: true, comment: 'Todo bien', moderationStatus: 'PENDING',
  submittedAt: '2026-12-14T21:00:00', reviewedById: null, reviewedAt: null,
};

describe('FeedbackHttpDataSource', () => {
  let ds: FeedbackHttpDataSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), FeedbackHttpDataSource],
    });
    ds = TestBed.inject(FeedbackHttpDataSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('no es una fuente simulada', () => expect(ds.fuenteSimulada).toBeFalse());

  it('list manda siempre el estado, y el organismo y la ficha solo si se filtran; sin diálogo global', async () => {
    const solo = firstValueFrom(ds.list({ estado: 'PENDING' }));
    const uno = http.expectOne((r) => r.url === URL_BASE);
    expect(uno.request.method).toBe('GET');
    expect(uno.request.params.toString()).toBe('status=PENDING');
    expect(uno.request.context.get(SKIP_ERROR_INTERCEPTOR)).toBeTrue();
    uno.flush({ code: 2013, details: null, data: [DTO] });
    expect((await solo).map((o) => o.id)).toEqual(['fb-1']);

    const filtrada = firstValueFrom(ds.list({ estado: 'REJECTED', organismoId: 'org-1', fichaId: 'fl-1' }));
    const dos = http.expectOne((r) => r.url === URL_BASE);
    expect(dos.request.params.toString()).toBe('status=REJECTED&organismId=org-1&otlId=fl-1');
    dos.flush({ code: 2013, details: null, data: null });
    expect(await filtrada).toEqual([]);
  });

  (['aprobar', 'rechazar'] as const).forEach((decision) => {
    it(`${decision} es un POST sin cuerpo a su endpoint, sin diálogo global`, async () => {
      const moderada = firstValueFrom(ds.moderar('fb-1', decision));
      const req = http.expectOne(`${URL_BASE}/fb-1/${decision === 'aprobar' ? 'moderate' : 'reject'}`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toBeNull();
      expect(req.request.context.get(SKIP_ERROR_INTERCEPTOR)).toBeTrue();
      const moderationStatus = decision === 'aprobar' ? 'APPROVED' : 'REJECTED';
      req.flush({ code: 2002, details: null, data: { ...DTO, moderationStatus } });
      expect((await moderada).estado).toBe(moderationStatus);
    });
  });
});
