import { Provider } from '@angular/core';
import { provideDataSource } from '@core/config/data-source.config';
import { FEEDBACK_DS } from './datasources/feedback.datasource';
import { FeedbackHttpDataSource } from './datasources/feedback.http.datasource';
import { FeedbackMockDataSource } from './datasources/feedback.mock.datasource';

/** Wiring del feature feedback. Va con la misma fuente que `fichas-locales`: las opiniones referencian fichas por id. */
export const provideFeedbackFeature = (): Provider[] => [
  provideDataSource(FEEDBACK_DS, 'feedback', FeedbackHttpDataSource, FeedbackMockDataSource),
];
