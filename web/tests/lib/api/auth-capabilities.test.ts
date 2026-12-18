import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';

vi.mock('@/lib/api/client', () => ({ api: { GET: vi.fn() } }));

const mockGet = vi.mocked(api.GET);
const closed = { app_name: 'Portal', display_timezone: 'Asia/Jakarta', portal_prefix: '', password_recovery: 'off', passkey_sign_in: false };

beforeEach(() => {
  mockGet.mockReset();
  vi.resetModules();
});

it('uses uncached public presentation capabilities without mutating the session', async () => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  const enabled = { app_name: 'Nusantara & Tim', display_timezone: 'Asia/Makassar', portal_prefix: 'workspace', password_recovery: 'email', passkey_sign_in: true };
  mockGet.mockResolvedValue({ response: new Response(), data: { data: enabled } });

  expect(authCapabilities()).toEqual(closed);
  await loadAuthCapabilities();
  expect(authCapabilities()).toEqual(enabled);
  expect(mockGet).toHaveBeenCalledWith('/api/v1/auth/capabilities', {
    cache: 'no-store',
    signal: expect.any(AbortSignal),
  });
});

it.each([
  { ...closed, portal_prefix: 'api' },
  { ...closed, portal_prefix: 'workspace/path' },
  { ...closed, password_recovery: 'true' },
  { ...closed, passkey_sign_in: 'true' },
])('refuses malformed capability data and keeps defaults closed', async (data) => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  mockGet.mockResolvedValue({ response: new Response(), data: { data } });

  await expect(loadAuthCapabilities()).rejects.toThrow('Invalid authentication capabilities');
  expect(authCapabilities()).toEqual(closed);
});

it.each([[15, false], [16, true], [64, true], [65, false]] as const)(
  'follows the OpenAPI realtime key bounds for %i characters', async (length, supported) => {
    const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
    const realtime = { key: 'a'.repeat(length), path: '/realtime' };
    mockGet.mockResolvedValue({ response: new Response(), data: { data: { ...closed, realtime } } });

    await loadAuthCapabilities();
    expect(authCapabilities().realtime).toEqual(supported ? realtime : undefined);
  },
);

it('does not recognize or retain the retired inbox capability', async () => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  mockGet.mockResolvedValue({ response: new Response(), data: { data: {
    ...closed, inbox_realtime: { key: 'a'.repeat(16), path: '/realtime' },
  } } });

  await loadAuthCapabilities();
  expect(authCapabilities().realtime).toBeUndefined();
  expect(authCapabilities()).not.toHaveProperty('inbox_realtime');
});

it.each([
  ['2.4.1-rc.2', '2.4.1-rc.2'],
  ['8f002491', undefined],
  ['1.2.3+private', undefined],
  ['1.2.3\n', undefined],
  [`${'1'.repeat(49)}.2.3`, undefined],
  [null, undefined],
])('filters optional release metadata without blocking login: %s', async (value, expected) => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  mockGet.mockResolvedValue({ response: new Response(), data: { data: { ...closed, app_version: value } } });

  await loadAuthCapabilities();
  expect(authCapabilities().app_version).toBe(expected);
  expect(authCapabilities().portal_prefix).toBe('');
});

it.each([true, false, 'true'])('only offers registration for an explicit boolean true: %s', async (registration) => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  mockGet.mockResolvedValue({ response: new Response(), data: { data: { ...closed, registration } } });
  await loadAuthCapabilities();
  expect(authCapabilities().registration).toBe(registration === true ? true : undefined);
});

it.each([undefined, 'Not/AZone', '+07:00'])('falls back to the Jakarta default for an unavailable app zone: %s', async (display_timezone) => {
  const { loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  const { resolveDisplayTimeZone } = await import('@/lib/display-time-zone');
  mockGet.mockResolvedValue({ response: new Response(), data: { data: { ...closed, display_timezone } } });
  await loadAuthCapabilities();
  expect(resolveDisplayTimeZone(null)).toBe('Asia/Jakarta');
  expect(resolveDisplayTimeZone('America/New_York')).toBe('America/New_York');
  expect(resolveDisplayTimeZone('Not/AZone')).toBe('Asia/Jakarta');
});

it('uses a configured application zone until the account explicitly overrides it', async () => {
  const { loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  const { resolveDisplayTimeZone } = await import('@/lib/display-time-zone');
  mockGet.mockResolvedValue({ response: new Response(), data: { data: { ...closed, display_timezone: 'America/Los_Angeles' } } });
  await loadAuthCapabilities();
  expect(resolveDisplayTimeZone(null)).toBe('America/Los_Angeles');
  expect(resolveDisplayTimeZone('UTC')).toBe('UTC');
});
