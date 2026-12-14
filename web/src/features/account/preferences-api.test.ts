import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { readPreferences, savePreferences, type Preferences } from './preferences-api';

const preferences: Preferences = { locale: 'id', theme: 'dark' };
const endpoint = '/api/v1/account/preferences';

function mockCsrf() {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=synthetic%2Btoken' });
  return vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('reads the current account preferences without sending a write', async () => {
  const signal = new AbortController().signal;
  const defaults = { locale: 'en', theme: 'system' };
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: defaults }));
  vi.stubGlobal('fetch', fetch);
  await expect(readPreferences(signal)).resolves.toEqual(defaults);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(endpoint, {
    signal, credentials: 'same-origin', headers: { Accept: 'application/json' },
  });
});

test('writes both preferences with CSRF and only uses the returned values', async () => {
  const signal = new AbortController().signal;
  const get = mockCsrf();
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: { ...preferences, theme: 'light' } }));
  vi.stubGlobal('fetch', fetch);
  await expect(savePreferences(preferences, signal)).resolves.toEqual({ ...preferences, theme: 'light' });
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf', { signal });
  expect(fetch).toHaveBeenCalledExactlyOnceWith(endpoint, {
    method: 'PUT', signal, credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'synthetic+token' },
    body: '{"locale":"id","theme":"dark"}',
  });
});

test.each([401, 403, 422, 500])('surfaces HTTP %i without replaying the write', async (status) => {
  const get = mockCsrf();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal('fetch', fetch);
  await expect(savePreferences(preferences, new AbortController().signal)).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([200, 401])('checks for expiry after a CSRF rejection (session %i)', async (status) => {
  const signal = new AbortController().signal;
  const get = mockCsrf().mockResolvedValueOnce({
    response: new Response(null, { status }),
    data: status === 200 ? { data: { id: 1, name: 'Test Admin', email: 'admin@example.test' } } : undefined,
  });
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 419 }));
  vi.stubGlobal('fetch', fetch);
  await expect(savePreferences(preferences, signal)).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('cancellation during CSRF acquisition prevents issuing a write', async () => {
  const controller = new AbortController();
  mockCsrf();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const save = savePreferences(preferences, controller.signal);
  controller.abort();
  await expect(save).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetch).not.toHaveBeenCalled();
});
