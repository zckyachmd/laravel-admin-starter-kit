import { fixtureId } from '../../../support/fixture-id';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { api } from '@/lib/api/client';
import { readRoles, saveRole } from '@/features/users/api/roles-api';

vi.mock('@/lib/api/csrf', () => ({
  csrfHeaders: vi.fn(async () => ({ 'X-XSRF-TOKEN': 'synthetic' })),
}));
vi.mock('@/features/auth/api/auth-api', () => ({ sessionConfirmedExpired: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

describe('role definition transport', () => {
  test.each([403, 404])('hides an unavailable or forbidden catalog (%i)', async (status) => {
    vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status }) });
    await expect(readRoles(new AbortController().signal)).resolves.toBeNull();
  });

  test.each([401, 500])('distinguishes session expiry and load error (%i)', async (status) => {
    vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status }) });
    await expect(readRoles(new AbortController().signal)).rejects.toMatchObject({ status });
  });

  test('loads the granted catalog and authenticator requirement', async () => {
    const data = { roles: [], permissions: ['users.read'], requires_totp: true };
    vi.spyOn(api, 'GET').mockResolvedValue({ data: { data }, response: new Response() });
    await expect(readRoles(new AbortController().signal)).resolves.toEqual({ catalog: data, lastPage: 1 });
  });

  test('uses CSRF and the exact definition endpoint for custom role edits', async () => {
    const data = { id: 5, name: 'reviewer', permissions: ['users.read'], is_system: false, definition_revision: 4 };
    const patch = vi.spyOn(api, 'PATCH').mockResolvedValue({ data: { data }, response: new Response() });
    const fields = { name: data.name, permissions: data.permissions, password: 'synthetic-password', totp_code: '123456' };
    const { signal } = new AbortController();
    await expect(saveRole(data, fields, fixtureId(7), signal)).resolves.toEqual(data);
    expect(patch).toHaveBeenCalledExactlyOnceWith('/api/v1/access/roles/{role}', {
      params: { path: { role: 5 }, header: { 'X-XSRF-TOKEN': 'synthetic', 'X-Expected-Account': fixtureId(7), 'If-Match': '"4"' } }, body: fields, signal,
    });
  });

  test('extracts a stable step-up field without retaining server error text', async () => {
    vi.spyOn(api, 'POST').mockResolvedValue({
      error: { errors: { totp_code: ['irrelevant raw text'] } }, response: new Response(null, { status: 422 }),
    });
    await expect(saveRole(undefined, { name: 'reviewer', permissions: [], password: 'synthetic-password' }, fixtureId(7), new AbortController().signal))
      .rejects.toMatchObject({ field: 'totp_code', status: 422 });
  });

  test.each([true, false])('checks whether the session is still valid on 419 (%s) without resubmitting', async (valid) => {
    vi.mocked(sessionConfirmedExpired).mockResolvedValueOnce(!valid);
    const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 419 }) });
    await expect(saveRole(undefined, { name: 'reviewer', permissions: [], password: 'synthetic-password' }, fixtureId(7), new AbortController().signal))
      .rejects.toMatchObject({ status: valid ? 419 : 401 });
    expect(post).toHaveBeenCalledTimes(1);
  });
});
