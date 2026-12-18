import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { listAccountSessions, revokeAccountSession, type AccountSession } from '@/features/account/api/sessions-api';

const body = { session_token: 'example-selector' };
const sessions: AccountSession[] = [{
  session_token: null,
  device_label: null,
  is_current: true,
  last_active_at: '2026-12-14T12:00:00Z',
}];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([[sessions], [[] as AccountSession[]]])('returns the typed list, including an empty list', async (data) => {
  const signal = new AbortController().signal;
  const get = vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null), data: { data } });
  await expect(listAccountSessions(signal)).resolves.toEqual(data);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/account/sessions', { signal });
});

test.each([401, 403, 503])('surfaces list failure HTTP %i', async (status) => {
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(listAccountSessions(new AbortController().signal)).rejects.toMatchObject({ status });
});

function mockCsrf() {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=example%2Bvalue' });
  return vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
}

test.each([204, 401, 403, 404, 409, 422, 429, 503])('sends one revoke POST for HTTP %i', async (status) => {
  const get = mockCsrf();
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });

  const result = revokeAccountSession(body);
  if (status === 204) await expect(result).resolves.toBeUndefined();
  else await expect(result).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(post).toHaveBeenCalledExactlyOnceWith('/api/v1/account/sessions/revoke', {
    body,
    params: { header: { 'X-XSRF-TOKEN': 'example+value' } },
  });
});

test.each([200, 401])('checks identity after a CSRF failure (session HTTP %i) without replay', async (status) => {
  const get = mockCsrf().mockResolvedValueOnce({
    response: new Response(null, { status }),
    data: status === 200 ? { data: { id: fixtureId(1), name: 'Example Admin', email: 'admin@example.test' } } : undefined,
  });
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 419 }) });

  await expect(revokeAccountSession(body)).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenLastCalledWith('/api/v1/auth/session', { signal: undefined });
  expect(post).toHaveBeenCalledTimes(1);
});
