import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import type { Client } from 'openapi-fetch';
import type { paths } from '@/lib/api/generated/v1';
import { api } from '@/lib/api/client';
import { changePassword, passwordError } from '@/features/account/api/password-api';

const accountWrite = api as Client<Pick<paths, '/api/v1/account/password'>>;

const body = {
  current_password: 'example current password',
  password: 'example replacement password',
  password_confirmation: 'example replacement password',
};

function mockCsrf() {
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=token%2Bvalue%3D' });
  return vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('uses the typed PUT and decoded CSRF token once on success', async () => {
  const get = mockCsrf();
  const put = vi.spyOn(accountWrite, 'PUT').mockResolvedValue({ data: undefined, response: new Response(null, { status: 204 }) });

  await expect(changePassword(body)).resolves.toBeUndefined();
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(put).toHaveBeenCalledExactlyOnceWith('/api/v1/account/password', {
    body,
    params: { header: { 'X-XSRF-TOKEN': 'token+value=' } },
  });
});

test.each([401, 403, 422, 429, 500])('reports HTTP %i without replaying the write', async (status) => {
  const get = mockCsrf();
  const put = vi.spyOn(accountWrite, 'PUT').mockResolvedValue({ data: undefined, response: new Response(null, { status }) });

  await expect(changePassword(body)).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(put).toHaveBeenCalledTimes(1);
});

test.each([200, 401, 503])('checks the session after a 419 (session %i)', async (status) => {
  const get = mockCsrf().mockResolvedValueOnce({
    response: new Response(null, { status }),
    data: status === 200 ? { data: { id: fixtureId(1), name: 'Example Admin', email: 'admin@example.test' } } : undefined,
  });
  const put = vi.spyOn(accountWrite, 'PUT').mockResolvedValue({ data: undefined, response: new Response(null, { status: 419 }) });

  await expect(changePassword(body)).rejects.toMatchObject({ status: status === 401 ? 401 : 419 });
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenLastCalledWith('/api/v1/auth/session', { signal: undefined });
  expect(put).toHaveBeenCalledTimes(1);
});

test('a failed session probe preserves the original 419 and does not replay the write', async () => {
  const get = mockCsrf().mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
  const put = vi.spyOn(accountWrite, 'PUT').mockResolvedValue({ data: undefined, response: new Response(null, { status: 419 }) });
  await expect(changePassword(body)).rejects.toMatchObject({ status: 419 });
  expect(get).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenCalledTimes(1);
});

test.each([
  ['😀'.repeat(7), 'tooShort'],
  ['😀'.repeat(8), undefined],
  ['é'.repeat(36), undefined],
  ['é'.repeat(37), 'tooLong'],
  [body.password + '\0', 'invalidFormat'],
  [body.current_password, 'unchanged'],
] as const)('validates the new password against the contract', (password, expected) => {
  expect(passwordError({ ...body, password, password_confirmation: password })).toBe(expected);
});

test('requires the current password and matching confirmation', () => {
  expect(passwordError({ ...body, current_password: '' })).toBe('currentRequired');
  expect(passwordError({ ...body, password_confirmation: '' })).toBe('mismatch');
});
