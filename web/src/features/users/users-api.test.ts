import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { listUsers, updateUserStatus, usersQuery } from './users-api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each(['', 'q=++&status=all&page=0', 'status=unknown&page=10001', 'page=2.5', 'page=1e2'])(
  'uses directory defaults for absent or invalid filters (%s)', (search) => {
    expect(usersQuery(new URLSearchParams(search))).toEqual({ q: undefined, status: undefined, page: 1 });
  },
);

test('passes literal lookup, status, page and cancellation to the typed API', async () => {
  const signal = new AbortController().signal;
  const query = usersQuery(new URLSearchParams('lang=id&q=+a%25%2B%40example.test+&status=active&page=2'));
  const data = {
    data: [{ id: 2, name: 'Example Member', email: 'a%+@example.test', is_admin: false, is_disabled: false }],
    meta: { current_page: 2, last_page: 2, per_page: 25, total: 26 },
  };
  const get = vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null), data });

  await expect(listUsers(query, signal)).resolves.toEqual(data);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/admin/users', {
    params: { query: { q: 'a%+@example.test', status: 'active', page: 2 } }, signal,
  });
});

test('bounds a direct URL lookup without splitting a Unicode code point', () => {
  const q = 'a'.repeat(99) + '😀';
  expect(usersQuery(new URLSearchParams({ q: q + 'b' })).q).toBe(q);
});

test.each([401, 403, 422, 500])('exposes HTTP %i for directory error handling', async (status) => {
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(listUsers({ page: 1 }, new AbortController().signal)).rejects.toMatchObject({ status });
});

const member = { id: 2, name: 'Example Member', email: 'member@example.test', is_admin: false };

function csrfCookie() {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=example%2Btoken' });
  return vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 204 }) });
}

test.each([true, false])('submits is_disabled=%s once with the browser CSRF header', async (isDisabled) => {
  const get = csrfCookie();
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({
    response: new Response(null),
    data: { data: { ...member, is_disabled: isDisabled } },
  });

  await updateUserStatus(member.id, isDisabled);

  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(patch).toHaveBeenCalledExactlyOnceWith('/api/v1/admin/users/{user}/status', {
    params: { path: { user: member.id } },
    body: { is_disabled: isDisabled },
    headers: { 'X-XSRF-TOKEN': 'example+token' },
  });
});

test.each([401, 403, 404, 409, 422, 429, 503, 500])('surfaces HTTP %i without retrying the write', async (status) => {
  const get = csrfCookie();
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status }), error: undefined });

  await expect(updateUserStatus(member.id, true)).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(patch).toHaveBeenCalledTimes(1);
});

test('checks the session after a CSRF rejection without replaying the write', async () => {
  const get = csrfCookie().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
    .mockResolvedValueOnce({ response: new Response(null, { status: 401 }) });
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status: 419 }), error: undefined });

  await expect(updateUserStatus(member.id, true)).rejects.toMatchObject({ status: 401 });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal: undefined });
  expect(patch).toHaveBeenCalledTimes(1);
});

test('requires a CSRF cookie before attempting the write', async () => {
  csrfCookie().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
    .mockResolvedValueOnce({
      response: new Response(null),
      data: { data: { id: 1, name: 'Example Admin', email: 'admin@example.test' } },
    });
  vi.stubGlobal('document', { cookie: '' });
  const patch = vi.spyOn(api, 'PATCH');

  await expect(updateUserStatus(member.id, true)).rejects.toMatchObject({ status: 419 });
  expect(patch).not.toHaveBeenCalled();
});
