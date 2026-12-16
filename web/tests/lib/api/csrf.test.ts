import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('bootstraps once with the caller signal and decodes the fresh cookie into a header', async () => {
  const signal = new AbortController().signal;
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=old' });
  const bootstrap = vi.spyOn(api, 'GET').mockImplementationOnce(async () => {
    document.cookie = 'other=value; XSRF-TOKEN=token%2Bvalue%3D';
    return { response: new Response(null, { status: 204 }) };
  });

  await expect(csrfHeaders(signal)).resolves.toEqual({ 'X-XSRF-TOKEN': 'token+value=' });
  expect(bootstrap).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf', { signal });
});

test.each(['other=value', 'XSRF-TOKEN=', 'XSRF-TOKEN=%XX'])(
  'treats missing, empty or malformed cookies as 419 (%s)',
  async (cookie) => {
    vi.stubGlobal('document', { cookie });
    const bootstrap = vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

    await expect(csrfHeaders()).rejects.toMatchObject({ status: 419 });
    expect(bootstrap).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  },
);

test('propagates a bootstrap failure even if a token cookie already exists', async () => {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=stale' });
  vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });

  await expect(csrfHeaders()).rejects.toMatchObject({ status: 503 });
});
