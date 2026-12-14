import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { listUsers, usersQuery } from './users-api';

afterEach(() => vi.restoreAllMocks());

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
