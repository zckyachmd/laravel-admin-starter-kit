import { afterEach, expect, test, vi } from 'vitest';
import type { Client } from 'openapi-fetch';
import type { paths } from '@/lib/api/generated/v1';
import { api } from '@/lib/api/client';
import { readPreferences, savePreferences, type Preferences } from '@/features/account/api/preferences-api';

const accountWrite = api as Client<Pick<paths, '/api/v1/account/preferences'>>;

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
  const defaults = { locale: 'en', theme: 'system', timezone: null } as const;
  const read = vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(), data: { data: defaults } });
  await expect(readPreferences(signal)).resolves.toEqual(defaults);
  expect(read).toHaveBeenCalledExactlyOnceWith(endpoint, { signal });
});

test('writes both preferences with CSRF and uses the returned values', async () => {
  const signal = new AbortController().signal;
  const get = mockCsrf();
  const stored = { ...preferences, theme: 'light', timezone: 'Asia/Jakarta' } as const;
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({ response: new Response(), data: { data: stored } });
  await expect(savePreferences(preferences, signal)).resolves.toEqual(stored);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf', { signal });
  expect(write).toHaveBeenCalledExactlyOnceWith(endpoint, { signal, params: { header: { 'X-XSRF-TOKEN': 'synthetic+token' } }, body: preferences });
});

test('an appearance change never overwrites the push preference or timezone from a stale tab', async () => {
  const signal = new AbortController().signal;
  mockCsrf();
  const current = { ...preferences, web_push_enabled: false, timezone: 'Asia/Jakarta' };
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({ response: new Response(), data: { data: current } });

  const stale = { ...preferences, web_push_enabled: true, timezone: 'UTC' };
  await expect(savePreferences(stale, signal)).resolves.toEqual(current);
  expect(write).toHaveBeenCalledExactlyOnceWith(endpoint, {
    signal, params: { header: { 'X-XSRF-TOKEN': 'synthetic+token' } }, body: preferences,
  });
});

test.each(['Asia/Jakarta', null])('writes the timezone only when explicitly changed (%s)', async (timezone) => {
  const signal = new AbortController().signal;
  mockCsrf();
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({
    response: new Response(), data: { data: { ...preferences, timezone } },
  });
  await expect(savePreferences(preferences, signal, { timezone })).resolves.toMatchObject({ timezone });
  expect(write).toHaveBeenCalledExactlyOnceWith(endpoint, {
    signal, params: { header: { 'X-XSRF-TOKEN': 'synthetic+token' } }, body: { ...preferences, timezone },
  });
});

test.each([false, true])('writes the explicit Web Push preference (%s)', async (web_push_enabled) => {
  const signal = new AbortController().signal;
  mockCsrf();
  const payload = { ...preferences, web_push_enabled };
  const stored = { ...payload, timezone: null };
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({
    response: new Response(), data: { data: stored },
  });
  await expect(savePreferences(preferences, signal, { web_push_enabled })).resolves.toEqual(stored);
  expect(write).toHaveBeenCalledExactlyOnceWith(endpoint, {
    signal, params: { header: { 'X-XSRF-TOKEN': 'synthetic+token' } }, body: payload,
  });
});

test.each([401, 403, 422, 500])('surfaces HTTP %i without replaying the write', async (status) => {
  const get = mockCsrf();
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({ error: undefined, response: new Response(null, { status }) });
  await expect(savePreferences(preferences, new AbortController().signal)).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledTimes(1);
});

test.each([200, 401])('checks for expiry after a CSRF rejection (session %i)', async (status) => {
  const signal = new AbortController().signal;
  const get = mockCsrf().mockResolvedValueOnce({
    response: new Response(null, { status }),
    data: status === 200 ? { data: { id: 1, name: 'Test Admin', email: 'admin@example.test' } } : undefined,
  });
  const write = vi.spyOn(accountWrite, 'PUT').mockResolvedValueOnce({ error: undefined, response: new Response(null, { status: 419 }) });
  await expect(savePreferences(preferences, signal)).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal });
  expect(write).toHaveBeenCalledTimes(1);
});

test('cancellation during CSRF acquisition prevents issuing a write', async () => {
  const controller = new AbortController();
  mockCsrf();
  const write = vi.spyOn(accountWrite, 'PUT');
  const save = savePreferences(preferences, controller.signal);
  controller.abort();
  await expect(save).rejects.toMatchObject({ name: 'AbortError' });
  expect(write).not.toHaveBeenCalled();
});
