import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';

vi.mock('@/lib/api/client', () => ({ api: { GET: vi.fn() } }));

const mockGet = vi.mocked(api.GET);
const closed = { portal_prefix: 'portal', password_recovery: 'off', passkey_sign_in: false, member_invitation: false };

beforeEach(() => {
  mockGet.mockReset();
  vi.resetModules();
});

it('uses uncached public presentation capabilities without mutating the session', async () => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  const enabled = { portal_prefix: 'workspace', password_recovery: 'email', passkey_sign_in: true, member_invitation: true };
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
  { ...closed, member_invitation: undefined },
])('refuses malformed capability data and keeps defaults closed', async (data) => {
  const { authCapabilities, loadAuthCapabilities } = await import('@/lib/api/auth-capabilities');
  mockGet.mockResolvedValue({ response: new Response(), data: { data } });

  await expect(loadAuthCapabilities()).rejects.toThrow('Invalid authentication capabilities');
  expect(authCapabilities()).toEqual(closed);
});
