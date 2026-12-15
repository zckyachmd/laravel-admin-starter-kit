import createClient from 'openapi-fetch';
import type { paths } from './generated/v1';
import { clientTelemetryMiddleware } from './client-telemetry';

export const api = createClient<paths>({
  baseUrl: '',
  headers: { Accept: 'application/json' },
  credentials: 'same-origin',
});

api.use(clientTelemetryMiddleware);
