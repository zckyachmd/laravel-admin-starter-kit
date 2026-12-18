import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { updateProfile } from '@/features/account/api/profile-api';

const identity = { id: fixtureId(1), name: 'Saved Name', email: 'admin@example.test' };

function mockCsrf(cookie = 'XSRF-TOKEN=token%2Bvalue%3D') {
  vi.stubGlobal('document', { cookie });
  return vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('sends only the name and decoded CSRF token, then returns the saved identity', async () => {
  const get = mockCsrf();
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({
    response: new Response(), data: { data: identity },
  });

  await expect(updateProfile('Requested Name', fixtureId(7))).resolves.toEqual(identity);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(patch).toHaveBeenCalledExactlyOnceWith('/api/v1/account/profile', {
    body: { name: 'Requested Name' },
    params: { header: { 'X-Expected-Account': fixtureId(7), 'X-XSRF-TOKEN': 'token+value=' } },
  });
});

test.each([401, 403, 422, 429, 500])('reports HTTP %i without replaying the write', async (status) => {
  const get = mockCsrf();
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status }), error: undefined });

  await expect(updateProfile('Requested Name', fixtureId(7))).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(patch).toHaveBeenCalledTimes(1);
});

test.each([200, 401, 403, 503])('checks the session after a 419 without replaying the write (session %i)', async (status) => {
  const get = mockCsrf().mockResolvedValueOnce({
    response: new Response(null, { status }), data: status === 200 ? { data: identity } : undefined,
  });
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status: 419 }), error: undefined });

  await expect(updateProfile('Requested Name', fixtureId(7))).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal: undefined });
  expect(patch).toHaveBeenCalledTimes(1);
});

test('a missing CSRF cookie prevents the write', async () => {
  mockCsrf('').mockResolvedValueOnce({ response: new Response(null, { status: 401 }) });
  const patch = vi.spyOn(api, 'PATCH');

  await expect(updateProfile('Requested Name', fixtureId(7))).rejects.toMatchObject({ status: 401 });
  expect(patch).not.toHaveBeenCalled();
});

test('a network failure surfaces without replaying the write', async () => {
  mockCsrf();
  const failure = new TypeError('Network unavailable');
  const patch = vi.spyOn(api, 'PATCH').mockRejectedValue(failure);

  await expect(updateProfile('Requested Name', fixtureId(7))).rejects.toBe(failure);
  expect(patch).toHaveBeenCalledTimes(1);
});
