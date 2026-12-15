import { afterEach, describe, expect, test, vi } from 'vitest';
import { readRoles, saveRole } from './roles-api';

vi.mock('@/features/auth', async (original) => ({
  ...await original<typeof import('@/features/auth')>(),
  csrfHeaders: vi.fn(async () => ({ 'X-XSRF-TOKEN': 'synthetic' })),
}));

afterEach(() => vi.unstubAllGlobals());

describe('role definition transport', () => {
  test.each([403, 404])('hides an unavailable or forbidden catalog (%i)', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(readRoles(new AbortController().signal)).resolves.toBeNull();
  });

  test.each([401, 500])('distinguishes session expiry and load error (%i)', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(readRoles(new AbortController().signal)).rejects.toMatchObject({ status });
  });

  test('loads the granted catalog and optional authenticator requirement', async () => {
    const data = { roles: [], permissions: ['users.view'], requires_totp: true };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data })));
    await expect(readRoles(new AbortController().signal)).resolves.toEqual(data);
  });

  test('uses CSRF and the exact definition endpoint for custom role edits', async () => {
    const data = { id: 5, name: 'Reviewers', permissions: ['users.view'], is_system: false };
    const fetcher = vi.fn().mockResolvedValue(Response.json({ data }));
    vi.stubGlobal('fetch', fetcher);
    const fields = { name: data.name, permissions: data.permissions, password: 'synthetic-password', totp_code: '123456' };
    await expect(saveRole(5, fields, new AbortController().signal)).resolves.toEqual(data);
    expect(fetcher).toHaveBeenCalledWith('/api/v1/access/roles/5', expect.objectContaining({
      method: 'PATCH', credentials: 'same-origin', body: JSON.stringify(fields),
      headers: expect.objectContaining({ 'X-XSRF-TOKEN': 'synthetic' }),
    }));
  });

  test('extracts a stable step-up field without retaining server error text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ errors: { totp_code: ['irrelevant raw text'] } }, { status: 422 })));
    await expect(saveRole(undefined, { name: 'Reviewers', permissions: [], password: 'synthetic-password' }, new AbortController().signal))
      .rejects.toMatchObject({ field: 'totp_code', status: 422 });
  });
});
