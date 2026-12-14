import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { httpErrorInterceptor } from '@core/interceptors/http-error.interceptor';
import { HttpErrorService } from '@core/services/http-error.service';
import { LocalidadesHttpDataSource } from './localidades.http.datasource';

/** De punta a punta: datasource real → `httpErrorInterceptor` real. */
describe('LocalidadesHttpDataSource — diálogo global', () => {
  ([[undefined, 1], [{ avisaLaPantalla: true }, 0]] as const).forEach(([opciones, dialogos]) => {
    it(`las localidades que fallan ${dialogos ? 'abren el diálogo global' : 'no lo abren si avisa la pantalla'}`, async () => {
      const errores = jasmine.createSpyObj<HttpErrorService>('HttpErrorService', ['handleHttpError']);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(withInterceptors([httpErrorInterceptor])),
          provideHttpClientTesting(),
          { provide: HttpErrorService, useValue: errores },
        ],
      });
      const ds = new LocalidadesHttpDataSource(TestBed.inject(HttpClient));
      const pedido = firstValueFrom(ds.getLocalidades(opciones)).then(() => null, (e: unknown) => e as { status: number });
      TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/api/location'))
        .flush({ code: 5000 }, { status: 500, statusText: 'Error' });
      expect((await pedido)?.status).toBe(500);
      expect(errores.handleHttpError).toHaveBeenCalledTimes(dialogos);
    });
  });
});
