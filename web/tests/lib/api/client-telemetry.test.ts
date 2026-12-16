import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Middleware } from 'openapi-fetch';
import { ApiHttpError } from '@/lib/api/errors';
import { clientTelemetryMiddleware, listenForClientErrors, reportRuntimeError } from '@/lib/api/client-telemetry';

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
  stop = listenForClientErrors('dashboard', 1);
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
  stop = listenForClientErrors('activity', 1);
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
  stop = listenForClientErrors('activity', 1);
  apiResponse(503, '/api/v1/notifications', '0123456789abcdef0123456789abcdef', request);
  expect(JSON.parse(String(fetchReport.mock.calls[0]?.[1]?.body))).toMatchObject({ page: 'dashboard', module: 'notifications' });
  vi.advanceTimersByTime(6_000);
  const oldAccount = beginApiRequest();
  stop();
  stop = listenForClientErrors('activity', 2);
  apiResponse(503, '/api/v1/notifications', '0123456789abcdef0123456789abcdef', oldAccount);
  expect(fetchReport).toHaveBeenCalledOnce();
});
