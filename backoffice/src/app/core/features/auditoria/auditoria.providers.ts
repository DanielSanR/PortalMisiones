import { Provider } from '@angular/core';
import { provideDataSource } from '@core/config/data-source.config';
import { AUDITORIA_DS } from './datasources/auditoria.datasource';
import { AuditoriaHttpDataSource } from './datasources/auditoria.http.datasource';
import { AuditoriaMockDataSource } from './datasources/auditoria.mock.datasource';

/** Wiring del feature auditoría: real solo en `environment.local.ts` (el motivo, en los `environment.*.ts`). */
export const provideAuditoriaFeature = (): Provider[] => [
  provideDataSource(AUDITORIA_DS, 'auditoria', AuditoriaHttpDataSource, AuditoriaMockDataSource),
];
