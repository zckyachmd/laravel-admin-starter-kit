import { fixtureId } from '../../support/fixture-id';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Middleware } from 'openapi-fetch';
import { ApiHttpError } from '@/lib/api/errors';
import { clientTelemetryMiddleware, fetchWithApiTelemetry, listenForClientErrors, reportRuntimeError } from '@/lib/api/client-telemetry';

const fetchReport = vi.fn<typeof fetch>();
const fakeWindow = new EventTarget();
let stop: () => void;
let fakeTime = Date.now();


beforeEach(() => {
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=fixture%2Ftoken; other=secret' });
  vi.stubGlobal('fetch', fetchReport);
  fetchReport.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.useFakeTimers();
  fakeTime += 60_000;
  vi.setSystemTime(fakeTime);
  stop = listenForClientErrors('dashboard', fixtureId(1));
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function beginApiRequest() {
  const request = new Request('https://example.test/private?id=secret');
  clientTelemetryMiddleware.onRequest?.({ request } as Parameters<NonNullable<Middleware['onRequest']>>[0]);
  return request;
}

function apiResponse(status: number, schemaPath: string, id = '0123456789abcdef0123456789abcdef', request = beginApiRequest()) {
  const response = new Response(null, { status, headers: { 'X-Request-ID': id } });
  clientTelemetryMiddleware.onResponse?.({ request, response, schemaPath } as Parameters<NonNullable<Middleware['onResponse']>>[0]);
}

test('sends an authenticated same-origin report containing only a bounded runtime classification', () => {
  reportRuntimeError('dashboard', 'render_error', new Error('secret test message'));
  expect(fetchReport).toHaveBeenCalledOnce();
  const [endpoint, init] = fetchReport.mock.calls[0] ?? [];
  expect(endpoint).toBe('/api/v1/client-errors');
  expect(init).toMatchObject({ credentials: 'same-origin', redirect: 'error', headers: { 'X-XSRF-TOKEN': 'fixture/token' } });
  expect(JSON.parse(String(init?.body))).toEqual({
    kind: 'render_error', module: 'dashboard', event_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test('correlates API 5xx and never reports expected authentication or its own failure', () => {
  for (const status of [401, 403, 419, 422, 429]) apiResponse(status, '/api/v1/account');
  apiResponse(503, '/api/v1/client-errors');
  apiResponse(503, '/api/v1/activity/visits');
  reportRuntimeError('dashboard', 'unhandled_rejection', new ApiHttpError(401));
  expect(fetchReport).not.toHaveBeenCalled();
  apiResponse(503, '/api/v1/notifications/{notification}/read');
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).toEqual({
    module: 'notifications', page: 'dashboard', kind: 'api_server_error', event_id: expect.any(String), status: 503,
    api_request_id: '0123456789abcdef0123456789abcdef',
  });
});

test('drops aborts, malformed correlation, duplicates, and reports after teardown', () => {
  reportRuntimeError('dashboard', 'unhandled_rejection', new DOMException('abort', 'AbortError'));
  expect(fetchReport).not.toHaveBeenCalled();
  apiResponse(500, '/api/v1/auth/session', 'not-a-server-id');
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).not.toHaveProperty('api_request_id');
  vi.advanceTimersByTime(6_000);
  const error = new Error('sample');
  reportRuntimeError('dashboard', 'runtime_error', error);
  vi.advanceTimersByTime(6_000);
  reportRuntimeError('dashboard', 'runtime_error', error);
  stop();
  apiResponse(500, '/api/v1/auth/session');
  expect(fetchReport).toHaveBeenCalledTimes(2);
});

test('a failing delivery does not recurse or throw', async () => {
  fetchReport.mockRejectedValueOnce(new Error('cannot reach reporter'));
  reportRuntimeError('dashboard', 'runtime_error', new Error('example'));
  await Promise.resolve();
  expect(fetchReport).toHaveBeenCalledOnce();
});

test('keeps the page independent of API modules and names Activity runtime errors directly', () => {
  stop();
  stop = listenForClientErrors('activity', fixtureId(1));
  apiResponse(503, '/api/v1/access-requests');
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).toMatchObject({
    page: 'activity', module: 'access', kind: 'api_server_error',
  });
  vi.advanceTimersByTime(6_000);
  apiResponse(503, '/api/v1/health');
  expect(JSON.parse(String(fetchReport.mock.calls[1]?.[1]?.body))).toMatchObject({
    page: 'activity', module: 'health',
  });
  vi.advanceTimersByTime(6_000);
  reportRuntimeError('activity', 'runtime_error', new Error('private test message'));
  expect(JSON.parse(String(fetchReport.mock.calls[2]?.[1]?.body))).toMatchObject({
    module: 'activity', kind: 'runtime_error',
  });
});

test('attributes a slow response to its originating page, and never to a switched account', () => {
  const request = beginApiRequest();
  stop();
  stop = listenForClientErrors('activity', fixtureId(1));
  apiResponse(503, '/api/v1/notifications', '0123456789abcdef0123456789abcdef', request);
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).toMatchObject({ page: 'dashboard', module: 'notifications' });
  vi.advanceTimersByTime(6_000);
  const oldAccount = beginApiRequest();
  stop();
  stop = listenForClientErrors('activity', fixtureId(2));
  apiResponse(503, '/api/v1/notifications', '0123456789abcdef0123456789abcdef', oldAccount);
  expect(fetchReport).toHaveBeenCalledOnce();
});

test.each([
  ['/api/v1/teams/{team}/members', 'access'],
  ['/api/v1/team-administration', 'access'],
  ['/api/v1/auth/team-invitations/accept', 'access'],
  ['/api/v1/teams/{team}/notifications/broadcast-auth', 'notifications'],
  ['/api/v1/auth/session/broadcast-auth', 'auth'],
])('uses the semantic module for %s', (path, module) => {
  apiResponse(502, path);
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).toMatchObject({ module, status: 502 });
});

test('observes a raw write once with just its status and server correlation ID', async () => {
  const id = '0123456789abcdef0123456789abcdef';
  const request = '/api/v1/account/email/confirm?source=private';
  const xhr = new Response('sensitive response', { status: 503, headers: { 'X-Request-ID': id, 'X-Private': 'header' } });
  fetchReport.mockResolvedValueOnce(xhr);
  expect(await fetchWithApiTelemetry(request, { method: 'POST', body: 'private-token' })).toBe(xhr);
  expect(fetchReport).toHaveBeenCalledTimes(2);
  expect(fetchReport.mock.calls[0]?.[0]).toBe(request);
  expect(fetchReport.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
  expect(fetchReport.mock.calls[1]?.[0]).toBe('/api/v1/client-errors');
  expect(JSON.parse(String(fetchReport.mock.calls[1]?.[1]?.body))).toEqual({
    kind: 'api_server_error', module: 'account', page: 'dashboard', status: 503, api_request_id: id, event_id: expect.any(String),
  });
});

test('does not report raw network errors, aborted requests, or out-of-scope URLs', async () => {
  const failure = new TypeError('network failure detail');
  fetchReport.mockRejectedValueOnce(failure);
  await expect(fetchWithApiTelemetry('/api/v1/account/avatar')).rejects.toBe(failure);
  expect(fetchReport).toHaveBeenCalledOnce();
  const cancelled = AbortSignal.abort();
  fetchReport.mockResolvedValue(new Response(null, { status: 503 }));
  await fetchWithApiTelemetry('/api/v1/account/avatar', { signal: cancelled });
  await fetchWithApiTelemetry('/api/v1/client-errors/?do-not-report');
  await fetchWithApiTelemetry('https://example.test/api/v1/account/avatar');
  expect(fetchReport).toHaveBeenCalledTimes(4);
});

test('ignores a raw response from another actor even if it resolves after switching', async () => {
  let resolve: (response: Response) => void = () => {};
  fetchReport.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  const pending = fetchWithApiTelemetry('/api/v1/account/avatar');
  stop();
  stop = listenForClientErrors('account', fixtureId(2));
  resolve(new Response(null, { status: 500 }));
  await pending;
  expect(fetchReport).toHaveBeenCalledOnce();
});
