import { fixtureId } from '../../../support/fixture-id';
import { InvalidApiResponse } from '@/lib/api/errors';
import { afterEach, expect, test, vi } from 'vitest';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { readRoleAssignments, writeRoleAssignment } from '@/features/users/api/role-assignment-api';

vi.mock('@/lib/api/csrf', () => ({
  csrfHeaders: vi.fn(async () => ({ 'X-XSRF-TOKEN': 'synthetic-header' })),
}));
vi.mock('@/features/auth/api/auth-api', () => ({ sessionConfirmedExpired: vi.fn() }));

vi.mock('openapi-fetch', async (original) => {
  const module = await original<typeof import('openapi-fetch')>();
  const createClient: typeof module.default = (options) =>
    module.default({ ...options, baseUrl: 'http://portal.example.test', fetch: (request) => globalThis.fetch(request) });
  return { ...module, default: createClient };
});

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

const signal = new AbortController().signal;
function response(reply: Response) {
  const fetchMock = vi.fn().mockResolvedValue(reply);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

test.each([401, 403, 404])('preserves server availability and session states (%i)', async (status) => {
  response(Response.json({ message: 'Not available' }, { status }));
  await expect(readRoleAssignments(fixtureId(4), signal)).rejects.toMatchObject({ status });
});

test('returns assigned and assignable separately from authenticator requirement', async () => {
  const data = { roles: [{ id: 2, name: 'reviewer', permissions: [], assigned: true, assignable: false }], requires_totp: true };
  response(Response.json({ data }));
  await expect(readRoleAssignments(fixtureId(4), signal)).resolves.toEqual({ assignments: data, lastPage: 1 });
});

test.each([true, false])('confirms authoritative assignment result and forwards proof for assigned=%s', async (assigned) => {
  const data = { role_id: 2, assigned };
  const fetchMock = response(Response.json({ data }));
  const body = { password: 'fixture-password', totp_code: '123456' };
  await expect(writeRoleAssignment(fixtureId(4), 2, assigned, body, fixtureId(7), signal)).resolves.toEqual(data);
  const sent = fetchMock.mock.calls[0]?.[0] as Request;
  expect(new URL(sent.url).pathname).toBe(`/api/v1/users/${fixtureId(4)}/custom-roles/2`);
  expect(sent.method).toBe(assigned ? 'PUT' : 'DELETE');
  expect(sent.headers.get('X-XSRF-TOKEN')).toBe('synthetic-header');
  expect(sent.headers.get('X-Expected-Account')).toBe(fixtureId(7));
  expect(await sent.json()).toEqual(body);
});

test('does not accept an inconsistent server result', async () => {
  response(Response.json({ data: { role_id: 3, assigned: true } }));
  await expect(writeRoleAssignment(fixtureId(4), 2, true, { password: 'fixture-password' }, fixtureId(7), signal)).rejects.toBeInstanceOf(InvalidApiResponse);
});

test.each([419, 401])('distinguishes stale CSRF from expired session (%i)', async (status) => {
  response(Response.json({ message: 'CSRF check' }, { status: 419 }));
  vi.mocked(sessionConfirmedExpired).mockResolvedValue(status === 401);
  await expect(writeRoleAssignment(fixtureId(4), 2, true, { password: 'fixture-password' }, fixtureId(7), signal)).rejects.toMatchObject({ status });
});
