import createClient from 'openapi-fetch';
import type { paths } from './generated/v1';
import { requireWorkspaceConnection } from './session-write-gate';
import { clientTelemetryMiddleware } from './client-telemetry';
import { apiServiceFailureEvent } from '@/lib/connectivity-events';

export const api = createClient<paths>({
  baseUrl: '',
  headers: { Accept: 'application/json' },
  credentials: 'same-origin',
  redirect: 'error',
});

api.use({
  onRequest({ request }) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) requireWorkspaceConnection();
  },
  onResponse({ request, response, schemaPath }) {
    if (typeof window !== 'undefined' && !request.signal.aborted && schemaPath !== '/api/v1/health'
      && [502, 503, 504].includes(response.status)) {
      window.dispatchEvent(new Event(apiServiceFailureEvent));
    }
  },
}, clientTelemetryMiddleware);
