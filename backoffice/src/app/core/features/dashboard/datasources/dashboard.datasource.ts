import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { DashboardHomeVM } from '../models/dashboard.vm';

/**
 * Fuente de los datos del Home SIN endpoint: solo existe la impl mock. Al que el backend le dé uno, sale de acá hacia el
 * feature que corresponda (así pasaron a `@features/analitica` los trámites más consultados).
 */
export abstract class DashboardDataSource {
  abstract getHome(): Observable<DashboardHomeVM>;
}

export const DASHBOARD_DS = new InjectionToken<DashboardDataSource>('DASHBOARD_DS');
