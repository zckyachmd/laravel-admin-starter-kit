import type { Middleware } from 'openapi-fetch';
import { ApiHttpError } from './errors';
import type { operations } from './generated/v1';

type Report = operations['reportPortalClientError']['requestBody']['content']['application/json'];
type Module = Report['module'];
type ReportDetails = Omit<Report, 'event_id'>;
const endpoint = '/api/v1/client-errors';
let active = false;
let nextSend = 0;
const seen = new WeakSet<object>();

export function listenForClientErrors(module: Module) {
  active = true;
  const runtime = (event: ErrorEvent) => {
    if (event.error instanceof Error) reportRuntimeError(module, 'runtime_error', event.error);
  };
  const rejection = (event: PromiseRejectionEvent) => {
    reportRuntimeError(module, 'unhandled_rejection', event.reason);
  };
  window.addEventListener('error', runtime);
  window.addEventListener('unhandledrejection', rejection);
  return () => {
    active = false;
    window.removeEventListener('error', runtime);
    window.removeEventListener('unhandledrejection', rejection);
  };
}

export function reportRuntimeError(module: Module, kind: 'runtime_error' | 'render_error' | 'unhandled_rejection', error: unknown) {
  if (!active && kind !== 'render_error') return;
  // HTTP failures have their own observation; an unhandled promise must not send them twice.
  if (error instanceof ApiHttpError || (error instanceof Error && error.name === 'AbortError')) return;
  if (typeof error === 'object' && error !== null) {
    if (seen.has(error)) return;
    seen.add(error);
  }
  void sendReport({ module, kind });
}

export const clientTelemetryMiddleware: Middleware = {
  onResponse({ request, response, schemaPath }) {
    if (!active || request.signal.aborted || response.status < 500 || response.status > 599 || schemaPath === endpoint || schemaPath === '/api/v1/activity/visits') return;
    const [, , , firstSegment] = schemaPath.split('/');
    const module = firstSegment === 'notifications' || firstSegment === 'push' ? 'notifications'
      : firstSegment === 'access' || firstSegment === 'access-requests' ? 'users'
      : firstSegment === 'health' ? 'diagnostics'
      : firstSegment === 'account' || firstSegment === 'auth' || firstSegment === 'users' || firstSegment === 'settings' || firstSegment === 'dashboard'
        ? firstSegment : 'portal';
    const requestId = response.headers.get('X-Request-ID');
    const api_request_id = requestId && /^[a-f0-9]{32}$/.test(requestId) ? requestId : undefined;
    void sendReport({ module, kind: 'api_server_error', status: response.status, api_request_id });
  },
};

async function sendReport(details: ReportDetails) {
  try {
    if (Date.now() < nextSend || !navigator.onLine || typeof crypto.randomUUID !== 'function') return;
    const cookie = document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('XSRF-TOKEN='));
    if (!cookie) return;
    const token = decodeURIComponent(cookie.slice('XSRF-TOKEN='.length));
    if (!token) return;
    nextSend = Date.now() + 6_000;
    const body: Report = { ...details, event_id: crypto.randomUUID() };
    // Use a bounded, non-retrying sender; it must not observe its own failure.
    await fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'error',
      keepalive: true,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify(body),
    });
  } catch {
    // Diagnostics are best-effort and must not create a recursive error.
  }
}
