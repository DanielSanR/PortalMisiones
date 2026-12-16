import { Provider } from '@angular/core';
import { provideDataSource } from '@core/config/data-source.config';
import { ASIGNACIONES_DS } from './datasources/asignaciones.datasource';
import { AsignacionesHttpDataSource } from './datasources/asignaciones.http.datasource';
import { AsignacionesMockDataSource } from './datasources/asignaciones.mock.datasource';

/** Wiring del feature asignaciones: `/api/procedure-template-assignment` real o mock según `featureOverrides`. */
export const provideAsignacionesFeature = (): Provider[] => [
  provideDataSource(ASIGNACIONES_DS, 'asignaciones', AsignacionesHttpDataSource, AsignacionesMockDataSource),
];
