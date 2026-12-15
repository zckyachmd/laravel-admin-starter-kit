import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { readHealth } from '@/features/health/health-api';

afterEach(() => vi.restoreAllMocks());

test('only the contracted positive response is healthy', async () => {
  const request = vi.spyOn(api, 'GET').mockResolvedValue({
    response: new Response(null, { status: 200 }), data: { data: { status: 'ok' } },
  });
  await expect(readHealth()).resolves.toBe(true);
  expect(request).toHaveBeenCalledWith('/api/v1/health', { signal: undefined, cache: 'no-store', credentials: 'omit' });
});

test('a failed HTTP response is not healthy', async () => {
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 503 }), error: undefined });
  await expect(readHealth()).resolves.toBe(false);
});
