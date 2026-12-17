import { InvalidApiResponse } from '@/lib/api/errors';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { downloadDirectoryExport, requestDirectoryExport } from '@/features/users/api/users-exports-api';
import { listStatusHistory, listUsers, updateUserStatus, usersQuery } from '@/features/users/api/users-api';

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
    meta: { current_page: 2, last_page: 2, per_page: 25, total: 26, can_change_status: false, stats: { total: 26, active: 26, disabled: 0, requires_setup: 0 } },
  };
  const get = vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null), data });

  await expect(listUsers(query, signal)).resolves.toEqual(data);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/users', {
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

test('reads only the selected user’s history page with a cancellable request', async () => {
  const signal = new AbortController().signal;
  const result = {
    data: [{
      id: 12, actor_name: null, old_is_disabled: false, new_is_disabled: true, reason: null, reason_detail: null,
      occurred_at: '2026-12-14T13:00:00Z',
    }],
    meta: { current_page: 2, last_page: 2, per_page: 25, total: 26 },
  };
  const empty = { data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } };
  const request = vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(), data: result })
    .mockResolvedValueOnce({ response: new Response(), data: empty });

  await expect(listStatusHistory(member.id, 2, signal)).resolves.toEqual(result);
  await expect(listStatusHistory(3, 1, signal)).resolves.toEqual(empty);
  expect(request).toHaveBeenNthCalledWith(1, '/api/v1/users/status-history', { params: { query: { user_id: 2, page: 2 } }, signal });
  expect(request).toHaveBeenNthCalledWith(2, '/api/v1/users/status-history', { params: { query: { user_id: 3, page: 1 } }, signal });
});

test.each([401, 403, 404, 422, 500])('exposes HTTP %i for history error handling', async (status) => {
  const request = vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(listStatusHistory(member.id, 1, new AbortController().signal)).rejects.toMatchObject({ status });
  expect(request).toHaveBeenCalledTimes(1);
});

function csrfCookie() {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=example%2Btoken' });
  return vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 204 }) });
}

test.each([true, false])('submits is_disabled=%s once with the browser CSRF header', async (isDisabled) => {
  const get = csrfCookie();
  const data = { data: { ...member, is_disabled: isDisabled, status_revision: 4 } };
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({
    response: new Response(null),
    data,
  });

  await updateUserStatus(member.id, isDisabled, 'security', 'Synthetic change', 7, 3);

  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(patch).toHaveBeenCalledExactlyOnceWith('/api/v1/users/{user}/status', {
    params: { path: { user: member.id }, header: { 'X-XSRF-TOKEN': 'example+token', 'X-Expected-Account': '7' } },
    body: { is_disabled: isDisabled, reason: 'security', reason_detail: 'Synthetic change', status_revision: 3 },
  });
});

test.each([401, 403, 404, 409, 422, 429, 503, 500])('surfaces HTTP %i without retrying the write', async (status) => {
  const get = csrfCookie();
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status }), error: undefined });

  await expect(updateUserStatus(member.id, true, 'security', 'Synthetic change', 7, 3)).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(patch).toHaveBeenCalledTimes(1);
});

test('checks the session after a CSRF rejection without replaying the write', async () => {
  const get = csrfCookie().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
    .mockResolvedValueOnce({ response: new Response(null, { status: 401 }) });
  const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ response: new Response(null, { status: 419 }), error: undefined });

  await expect(updateUserStatus(member.id, true, 'security', 'Synthetic change', 7, 3)).rejects.toMatchObject({ status: 401 });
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

  await expect(updateUserStatus(member.id, true, 'security', 'Synthetic change', 7, 3)).rejects.toMatchObject({ status: 419 });
  expect(patch).not.toHaveBeenCalled();
});

test('closing the dialog while CSRF is in flight never sends the stale status change', async () => {
  const controller = new AbortController();
  csrfCookie().mockImplementationOnce(async () => {
    controller.abort();
    return { response: new Response(null, { status: 204 }) };
  });
  const patch = vi.spyOn(api, 'PATCH');
  await expect(updateUserStatus(member.id, true, 'security', 'Synthetic change', 7, 3, controller.signal))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(patch).not.toHaveBeenCalled();
});

test('requests the current filter set without paging and waits for acceptance', async () => {
  csrfCookie();
  const signal = new AbortController().signal;
  const filters = usersQuery(new URLSearchParams('q=Rina+%26+Agus&page=3&status=active'));
  const data = { id: 'fixture', status: 'queued', format: 'csv', expires_at: '2026-12-17T01:00:00Z' } as const;
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 202 }), data: { data } });
  await expect(requestDirectoryExport(filters, 'csv', 'id', 7, signal)).resolves.toEqual(data);
  expect(post).toHaveBeenCalledWith('/api/v1/users/exports', expect.objectContaining({
    signal, params: { header: expect.objectContaining({ 'X-Expected-Account': '7' }) },
    body: { q: 'Rina & Agus', status: 'active', team_id: undefined, sort: undefined, format: 'csv', locale: 'id' },
  }));
});

test('does not treat a non-file response as an export', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })));
  await expect(downloadDirectoryExport('fixture-export')).rejects.toBeInstanceOf(InvalidApiResponse);
});
