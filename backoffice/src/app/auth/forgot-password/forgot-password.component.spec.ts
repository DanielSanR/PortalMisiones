import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CuentaFacade } from '@features/cuenta';
import { ForgotPasswordComponent } from './forgot-password.component';

describe('ForgotPasswordComponent', () => {
  let fixture: ComponentFixture<ForgotPasswordComponent>;
  let facade: jasmine.SpyObj<Pick<CuentaFacade, 'requestRecovery'>>;
  const texto = (selector: string): string | undefined =>
    (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();

  beforeEach(async () => {
    facade = jasmine.createSpyObj('CuentaFacade', ['requestRecovery']);
    await TestBed.configureTestingModule({
      imports: [ForgotPasswordComponent],
      providers: [provideRouter([]), provideNoopAnimations(), { provide: CuentaFacade, useValue: facade }],
    }).compileComponents();
    fixture = TestBed.createComponent(ForgotPasswordComponent);
    fixture.componentInstance.form.setValue({ email: 'ana@misiones.gob.ar' });
  });

  async function enviar(): Promise<void> {
    await fixture.componentInstance.onSubmit();
    fixture.detectChanges();
  }

  it('429: avisa cuánto esperar y conserva el correo para reintentar', async () => {
    facade.requestRecovery.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, headers: new HttpHeaders({ 'Retry-After': '25' }), error: { code: 429, message: 'Too many requests.' },
    })));
    await enviar();

    expect(texto('[role="alert"] .form-error-banner__detail'))
      .toBe('Hubo demasiados intentos seguidos. Esperá 25 segundos y volvé a intentar.');
    expect(fixture.componentInstance.form.value.email).toBe('ana@misiones.gob.ar');
  });

  it('después de esperar, el envío correcto reemplaza el error por el aviso de éxito', async () => {
    facade.requestRecovery.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    await enviar();
    facade.requestRecovery.and.returnValue(of({ code: 2007, message: 'ok', details: null }));
    await enviar();

    expect(texto('[role="alert"]')).toBeUndefined();
    expect(texto('[role="status"]')).toContain('te enviamos las instrucciones');
  });
});
