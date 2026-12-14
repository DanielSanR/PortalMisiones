import { Injectable } from '@angular/core';
import { Observable, defer, distinctUntilChanged, map, throwError } from 'rxjs';
import { AuthTokenService } from '@core/services/auth-token.service';
import { medianocheDelServidor } from '@core/utils/hora-del-servidor.utils';
import { etiquetaDeOrganismo } from '@core/utils/session.utils';
import { AnaliticaRepository } from '../repositories/analitica.repository';
import { BusquedaFrecuenteVM, ConsultaDeAnalitica, MetricaVM, SatisfaccionVM, TramiteConsultadoVM } from '../models/analitica.vm';

/** Hoy y los 29 días anteriores. Siempre se manda: sin fecha, el backend cuenta todo el historial. */
const DIAS = 30;
const LIMITE = 5;

/**
 * Facade de las métricas del portal. Cada lectura es independiente (un panel puede fallar y reintentarse solo) y arma su
 * período y su organismo al suscribirse.
 *
 * Excepción documentada: sesión en facades (`.claude/rules/arquitectura-capas.md`). Se consulta SOLO para pedir las
 * métricas del organismo de la cuenta, o las de todos si su alcance es global. Es una comodidad, no una protección: el
 * backend no lo exige.
 */
@Injectable({ providedIn: 'root' })
export class AnaliticaFacade {
  /**
   * No se sabe si la cuenta es global o de un organismo (p. ej. falló `GET /api/auth/me` al entrar): no se pide nada,
   * porque pedir "todos" podría mostrar datos ajenos. Los números de ejemplo no dependen del alcance.
   */
  readonly alcanceDesconocido$: Observable<boolean> = defer(() => this.auth.getCurrentUser$()).pipe(
    map(() => !this.fuenteSimulada && this.alcanceDesconocido()),
    distinctUntilChanged(),
  );

  constructor(
    private analitica: AnaliticaRepository,
    private auth: AuthTokenService,
  ) {}

  /** Los números son de ejemplo (la fuente no es el backend): la pantalla lo avisa en cada panel. */
  get fuenteSimulada(): boolean {
    return this.analitica.fuenteSimulada;
  }

  tramitesMasConsultados(): Observable<MetricaVM<TramiteConsultadoVM>> {
    return this.medir((consulta) => this.soloDelOrganismo(this.analitica.tramitesMasConsultados(consulta), consulta));
  }

  busquedasFrecuentes(): Observable<MetricaVM<BusquedaFrecuenteVM>> {
    return this.medir((consulta) => this.analitica.busquedasFrecuentes(consulta));
  }

  satisfaccion(): Observable<MetricaVM<SatisfaccionVM>> {
    return this.medir((consulta) => this.soloDelOrganismo(this.analitica.satisfaccion(consulta), consulta));
  }

  private medir<T>(leer: (consulta: ConsultaDeAnalitica) => Observable<T[]>): Observable<MetricaVM<T>> {
    return defer(() => {
      if (!this.fuenteSimulada && this.alcanceDesconocido()) return throwError(() => new Error('Alcance de la sesión desconocido'));
      const organismo = this.fuenteSimulada ? null : this.auth.getUserOrganismo();
      const desde = medianocheDelServidor(new Date(), DIAS - 1);
      return leer({ desde, organismoId: organismo?.id ?? null, limite: LIMITE }).pipe(
        map((filas) => ({ desde, organismo: organismo && etiquetaDeOrganismo(organismo), filas })),
      );
    });
  }

  /** `getUserOrganismo()` es `null` en los dos casos: solo el `scope` distingue una cuenta global de una sin informar. */
  private alcanceDesconocido(): boolean {
    return !this.auth.getUserOrganismo() && this.auth.getCurrentUser()?.scope !== 'global';
  }

  /** Una fila de otro organismo no se puede presentar como propia: si el backend mandara alguna, se descarta. */
  private soloDelOrganismo<T extends { organismoId: string }>(filas$: Observable<T[]>, { organismoId }: ConsultaDeAnalitica): Observable<T[]> {
    return organismoId ? filas$.pipe(map((filas) => filas.filter((fila) => fila.organismoId === organismoId))) : filas$;
  }
}
