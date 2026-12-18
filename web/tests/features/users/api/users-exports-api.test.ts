import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { downloadDirectoryExport, requestDirectoryExport } from '@/features/users/api/users-exports-api';
import { api } from '@/lib/api/client';
import { InvalidApiResponse } from '@/lib/api/errors';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('queues only canonical filters, format and locale under the initiating account', async () => {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=synthetic%2Btoken' });
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 204 }) });
  const result = {
    id: '019b123a-4f2e-716c-a9eb-211d639efaa1',
    format: 'xlsx', status: 'queued', row_count: null, failure: null, expires_at: '2026-12-18T00:00:00Z',
  } as const;
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 202 }), data: { data: result } });
  const filters = { q: 'name & text', status: 'active', team_id: fixtureId(8), sort: 'name_desc', page: 2, pagination: 'cursor' } as const;
  const signal = new AbortController().signal;

  await expect(requestDirectoryExport(filters, 'xlsx', 'id', fixtureId(12), signal)).resolves.toEqual(result);
  expect(post).toHaveBeenCalledExactlyOnceWith('/api/v1/users/exports', {
    params: { header: { 'X-XSRF-TOKEN': 'synthetic+token', 'X-Expected-Account': fixtureId(12) } },
    body: { q: 'name & text', status: 'active', team_id: fixtureId(8), sort: 'name_desc', format: 'xlsx', locale: 'id' },
    signal,
  });
});

test.each([401, 403, 404, 410])('does not create a file download for HTTP %s', async (status) => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal('fetch', fetch);
  const signal = new AbortController().signal;
  await expect(downloadDirectoryExport('fixture', signal)).rejects.toMatchObject({ status });
  expect(fetch).toHaveBeenCalledWith('/api/v1/users/exports/fixture/download', expect.objectContaining({
    signal, credentials: 'same-origin', redirect: 'error',
  }));
});

test('a successful non-file response does not start a download', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', {
    headers: { 'Content-Type': 'text/html' },
  })));
  await expect(downloadDirectoryExport('fixture')).rejects.toBeInstanceOf(InvalidApiResponse);
});
