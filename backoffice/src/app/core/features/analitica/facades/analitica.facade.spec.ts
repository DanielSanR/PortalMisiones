import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, firstValueFrom, of } from 'rxjs';
import { AuthUser, OrganismoDeSesion, SessionScope } from '@core/models/auth.model';
import { AuthTokenService } from '@core/services/auth-token.service';
import { SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';
import { AnaliticaRepository } from '../repositories/analitica.repository';
import { AnaliticaFacade } from './analitica.facade';

const IPS: OrganismoDeSesion = { id: 'o-ips', nombre: 'Instituto de Previsión Social', sigla: 'IPS' };
const tramite = (organismoId: string): TramiteConsultadoVM => ({ tramiteId: 't', titulo: 'T', organismoId, organismoNombre: organismoId, consultas: 1 });
const opinion = (organismoId: string): SatisfaccionVM => ({ tramiteId: 't', titulo: 'T', organismoId, organismoNombre: organismoId, opiniones: 1, utiles: 1, porcentajeUtil: 100 });

describe('AnaliticaFacade', () => {
  let organismo: OrganismoDeSesion | null;
  let usuario$: BehaviorSubject<AuthUser | null>;
  let simulada: boolean;
  let repo: jasmine.SpyObj<AnaliticaRepository>;
  let facade: AnaliticaFacade;

  beforeEach(() => {
    organismo = null;
    simulada = false;
    usuario$ = new BehaviorSubject<AuthUser | null>(null);
    conAlcance('global');
    repo = jasmine.createSpyObj<AnaliticaRepository>('AnaliticaRepository', ['tramitesMasConsultados', 'busquedasFrecuentes', 'satisfaccion']);
    Object.defineProperty(repo, 'fuenteSimulada', { get: () => simulada });
    repo.tramitesMasConsultados.and.returnValue(of([tramite('o-ips'), tramite('o-otro')]));
    repo.busquedasFrecuentes.and.returnValue(of([{ termino: 'dni', busquedas: 2 }]));
    repo.satisfaccion.and.returnValue(of([opinion('o-otro'), opinion('o-ips')]));
    TestBed.configureTestingModule({
      providers: [
        { provide: AnaliticaRepository, useValue: repo },
        { provide: AuthTokenService, useValue: { getUserOrganismo: () => organismo, getCurrentUser: () => usuario$.value, getCurrentUser$: () => usuario$ } },
      ],
    });
    facade = TestBed.inject(AnaliticaFacade);
    // Las 22 h del 14/12 en Argentina: en el servidor ya es 15/12.
    jasmine.clock().install().mockDate(new Date('2026-12-15T01:00:00Z'));
  });

  afterEach(() => jasmine.clock().uninstall());

  const conAlcance = (scope: SessionScope | null): void => usuario$.next({ id: 'u-1', scope } as AuthUser);

  it('con alcance global pide todos, de los últimos 30 días del servidor, y no descarta nada', async () => {
    const metrica = await firstValueFrom(facade.tramitesMasConsultados());

    const desde = new Date('2026-11-16T00:00:00Z');
    expect(repo.tramitesMasConsultados).toHaveBeenCalledOnceWith({ desde, organismoId: null, limite: 5 });
    expect(metrica.desde).toEqual(desde);
    expect(metrica.organismo).toBeNull();
    expect(metrica.filas.length).toBe(2);
  });

  it('con organismo lo manda en las tres métricas y dice cuál es', async () => {
    organismo = IPS;
    for (const metrica of ['tramitesMasConsultados', 'busquedasFrecuentes', 'satisfaccion'] as const) {
      const { organismo: nombre } = await firstValueFrom<{ organismo: string | null }>(facade[metrica]());
      expect(repo[metrica].calls.mostRecent().args[0].organismoId).withContext(metrica).toBe('o-ips');
      expect(nombre).toBe('Instituto de Previsión Social (IPS)');
    }
  });

  it('con organismo, una fila ajena no se presenta como propia', async () => {
    organismo = IPS;
    expect((await firstValueFrom(facade.tramitesMasConsultados())).filas.map((f) => f.organismoId)).toEqual(['o-ips']);
    expect((await firstValueFrom(facade.satisfaccion())).filas.map((f) => f.organismoId)).toEqual(['o-ips']);
  });

  for (const scope of [null, 'organismo'] as const) {
    it(`sin organismo y con alcance ${scope ?? 'desconocido'} no pide nada: "todos" podría ser de otro`, async () => {
      conAlcance(scope);
      for (const metrica of ['tramitesMasConsultados', 'busquedasFrecuentes', 'satisfaccion'] as const) {
        await expectAsync(firstValueFrom<unknown>(facade[metrica]())).toBeRejected();
        expect(repo[metrica]).not.toHaveBeenCalled();
      }
      expect(await firstValueFrom(facade.alcanceDesconocido$)).toBeTrue();
    });
  }

  it('el aviso de alcance desconocido sigue a la sesión', () => {
    const vistos: boolean[] = [];
    const sub = facade.alcanceDesconocido$.subscribe((v) => vistos.push(v));
    conAlcance(null);
    organismo = IPS;
    conAlcance('organismo');
    sub.unsubscribe();
    expect(vistos).toEqual([false, true, false]);
  });

  it('los números de ejemplo no se atribuyen al organismo de la cuenta ni dependen de su alcance', async () => {
    simulada = true;
    organismo = IPS;
    const metrica = await firstValueFrom(facade.satisfaccion());
    expect(repo.satisfaccion.calls.mostRecent().args[0].organismoId).toBeNull();
    expect(metrica.organismo).toBeNull();
    expect(metrica.filas.length).toBe(2);

    organismo = null;
    conAlcance(null);
    expect(await firstValueFrom(facade.alcanceDesconocido$)).toBeFalse();
    expect((await firstValueFrom(facade.satisfaccion())).filas.length).toBe(2);
  });

  it('lee la sesión en cada pedido: el facade es único y la cuenta puede cambiar', async () => {
    const metrica$ = facade.satisfaccion();
    await firstValueFrom(metrica$);
    organismo = IPS;
    await firstValueFrom(metrica$);
    expect(repo.satisfaccion.calls.allArgs().map(([c]) => c.organismoId)).toEqual([null, 'o-ips']);
  });
});
