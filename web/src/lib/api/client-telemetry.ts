import type { Middleware } from 'openapi-fetch';
import { ApiHttpError } from './errors';
import type { operations } from './generated/v1';

type Report = operations['reportPortalClientError']['requestBody']['content']['application/json'];
type Page = NonNullable<Report['page']>;
type ReportDetails = Omit<Report, 'event_id'>;
const endpoint = '/api/v1/client-errors';
type Workspace = { page: Page; actor: string };
let activeWorkspace: Workspace | undefined;
const requestWorkspace = new WeakMap<Request, Workspace>();
let nextSend = 0;
const seen = new WeakSet<object>();

export function listenForClientErrors(module: Page, actor: string) {
  const workspace = { page: module, actor };
  activeWorkspace = workspace;
  const runtime = (event: ErrorEvent) => {
    if (event.error instanceof Error) reportRuntimeError(module, 'runtime_error', event.error);
  };
  const rejection = (event: PromiseRejectionEvent) => {
    reportRuntimeError(module, 'unhandled_rejection', event.reason);
  };
  window.addEventListener('error', runtime);
  window.addEventListener('unhandledrejection', rejection);
  return () => {
    if (activeWorkspace === workspace) activeWorkspace = undefined;
    window.removeEventListener('error', runtime);
    window.removeEventListener('unhandledrejection', rejection);
  };
}

export function reportRuntimeError(module: Page, kind: 'runtime_error' | 'render_error' | 'unhandled_rejection', error: unknown) {
  if (!activeWorkspace && kind !== 'render_error') return;
  // HTTP failures have their own observation; an unhandled promise must not send them twice.
  if (error instanceof ApiHttpError || (error instanceof Error && error.name === 'AbortError')) return;
  if (typeof error === 'object' && error !== null) {
    if (seen.has(error)) return;
    seen.add(error);
  }
  void sendReport({ module, kind });
}

function apiModule(path: string): Report['module'] | undefined {
  // Only known aliases under the API prefix are eligible. Never send the path.
  if (!path.startsWith('/api/v1/')) return;
  const [segment, child, resource] = path.slice('/api/v1/'.length).split('/');
  switch (segment) {
    case 'push': return 'notifications';
    case 'teams': return resource === 'notifications' ? 'notifications' : resource === 'audit-trail' ? 'audit' : 'access';
    case 'team-administration':
    case 'access-requests':
    case 'access-catalog': return 'access';
    case 'audit-trail': return 'audit';
    case 'auth': return child === 'team-invitations' ? 'access' : 'auth';
    // Visit reporting is already diagnostic traffic; do not observe it.
    case 'activity': return child === 'visits' ? undefined : 'activity';
    case 'account':
    case 'users':
    case 'settings':
    case 'diagnostics':
    case 'access':
    case 'health':
    case 'notifications': return segment;
  }
}

function observeApiResponse(workspace: Workspace | undefined, path: string, response: Response, signal?: AbortSignal | null) {
  if (!workspace || workspace.actor !== activeWorkspace?.actor || signal?.aborted || response.redirected
    || response.status < 500 || response.status > 599) return;
  const module = apiModule(path);
  if (!module) return;
  const requestId = response.headers.get('X-Request-ID');
  const api_request_id = requestId && /^[a-f0-9]{32}$/.test(requestId) ? requestId : undefined;
  void sendReport({ module, page: workspace.page, kind: 'api_server_error', status: response.status, api_request_id });
}

export const clientTelemetryMiddleware: Middleware = {
  onRequest({ request }) {
    if (activeWorkspace) requestWorkspace.set(request, activeWorkspace);
  },
  onResponse({ request, response, schemaPath }) {
    observeApiResponse(requestWorkspace.get(request), schemaPath, response, request.signal);
  },
};

/** Observe raw same-origin requests that need a binary or custom response contract. */
export async function fetchWithApiTelemetry(path: string, init?: RequestInit): Promise<Response> {
  const workspace = activeWorkspace;
  const response = await fetch(path, { ...init, redirect: 'error' });
  if (path.startsWith('/api/v1/')) {
    const pathname = new URL(path, 'https://api.invalid').pathname;
    observeApiResponse(workspace, pathname, response, init?.signal);
  }
  return response;
}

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
