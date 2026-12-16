import { afterEach, expect, test, vi } from 'vitest';
import { readInstanceSettings, updateInstanceSettings } from '@/features/settings/api/settings-api';

vi.mock('@/lib/api/csrf', () => ({
  csrfHeaders: vi.fn(async () => ({ 'X-XSRF-TOKEN': 'fixture' })),
}));

vi.mock('openapi-fetch', async (original) => {
  const module = await original<typeof import('openapi-fetch')>();
  const createClient: typeof module.default = (options) =>
    module.default({ ...options, baseUrl: 'http://portal.example.test', fetch: (request) => globalThis.fetch(request) });
  return { ...module, default: createClient };
});

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

const signal = new AbortController().signal;
const settings = {
  team_invitations: { enabled: false, available: false },
  team_direct_add: { enabled: false, available: false },
  role_definitions: { enabled: true, available: true },
  role_assignments: { enabled: true, available: true },
};
const proof = { settings: { role_assignments: true }, password: 'fixture-password' };

function mock(reply: Response) {
  const fetch = vi.fn().mockResolvedValue(reply);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test.each([401, 403, 404])('preserves the distinct read status (%i)', async (status) => {
  mock(new Response(null, { status }));
  await expect(readInstanceSettings(signal)).rejects.toMatchObject({ status });
});

test('saves through the typed settings endpoint and returns only authoritative data', async () => {
  const data = { requires_totp: true, settings };
  const fetch = mock(Response.json({ data }));
  await expect(updateInstanceSettings({ ...proof, totp_code: '123456' }, signal)).resolves.toEqual(data);
  const request = fetch.mock.calls[0]?.[0] as Request;
  expect(new URL(request.url).pathname).toBe('/api/v1/settings');
  expect(request.method).toBe('PATCH');
  expect(request.headers.get('X-XSRF-TOKEN')).toBe('fixture');
  expect(await request.json()).toEqual({ ...proof, totp_code: '123456' });
});

test.each([401, 403, 503, 'network'] as const)('checks the session once without replaying a settings write (%s)', async (status) => {
  const fetch = mock(new Response(null, { status: 419 }));
  fetch.mockResolvedValueOnce(new Response(null, { status: 419 }));
  if (status === 'network') fetch.mockRejectedValueOnce(new TypeError('Network unavailable'));
  else fetch.mockResolvedValueOnce(new Response(null, { status }));
  await expect(updateInstanceSettings(proof, signal)).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  const requests = fetch.mock.calls.map(([value]) => {
    const request = value as Request;
    return [request.method, new URL(request.url).pathname];
  });
  expect(requests).toEqual([['PATCH', '/api/v1/settings'], ['GET', '/api/v1/auth/session']]);
});

test('recognizes authenticator proof errors without displaying arbitrary response messages', async () => {
  mock(Response.json({ errors: { totp_code: ['Rejected.'] } }, { status: 422 }));
  await expect(updateInstanceSettings(proof, signal)).rejects.toMatchObject({ status: 422, field: 'totp_code' });
});
