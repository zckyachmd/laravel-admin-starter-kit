import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { InvalidApiResponse } from '@/lib/api/errors';
import { readDirectoryPresence } from '@/features/users/api/directory-presence-api';
import { fixtureId } from '../../../support/fixture-id';

afterEach(() => vi.restoreAllMocks());

test('presence proof and bounded snapshot IDs remain canonical UUID strings', async () => {
  const account = fixtureId(7);
  const requested = fixtureId(42);
  const signal = new AbortController().signal;
  const row = { id: requested, presence: null, last_seen_at: null };
  const get = vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(), data: { data: [
    row, { ...row, id: fixtureId(43) }, { ...row, id: '42' }, { ...row, id: requested.toUpperCase() },
  ] } });

  await expect(readDirectoryPresence(account, [requested], signal)).resolves.toEqual([row]);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/users/presence', {
    signal, cache: 'no-store',
    params: { query: { 'ids[]': [requested] }, header: { 'X-Expected-Account': account } },
  });
  for (const invalid of [[], ['42'], [requested, requested], Array.from({ length: 51 }, (_, i) => fixtureId(i + 100))]) {
    await expect(readDirectoryPresence(account, invalid, signal)).rejects.toBeInstanceOf(InvalidApiResponse);
  }
  await expect(readDirectoryPresence('7', [requested], signal)).rejects.toBeInstanceOf(InvalidApiResponse);
  expect(get).toHaveBeenCalledTimes(1);
});
