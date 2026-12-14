import { Provider } from '@angular/core';
import { provideDataSource } from '@core/config/data-source.config';
import { ANALITICA_DS } from './datasources/analitica.datasource';
import { AnaliticaHttpDataSource } from './datasources/analitica.http.datasource';
import { AnaliticaMockDataSource } from './datasources/analitica.mock.datasource';

/** Wiring del feature analítica: real solo en `environment.local.ts` (el motivo, en los `environment.*.ts`). */
export const provideAnaliticaFeature = (): Provider[] => [
  provideDataSource(ANALITICA_DS, 'analitica', AnaliticaHttpDataSource, AnaliticaMockDataSource),
];
