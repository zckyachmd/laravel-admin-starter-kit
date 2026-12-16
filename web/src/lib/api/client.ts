import createClient from 'openapi-fetch';
import type { paths } from './generated/v1';
import { requireWorkspaceConnection } from './session-write-gate';
import { clientTelemetryMiddleware } from './client-telemetry';

export const api = createClient<paths>({
  baseUrl: '',
  headers: { Accept: 'application/json' },
  credentials: 'same-origin',
});

api.use({
  onRequest({ request }) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) requireWorkspaceConnection();
  },
}, clientTelemetryMiddleware);
