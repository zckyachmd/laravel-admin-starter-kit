import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { completeAuthenticator, readSession, redeemRecoveryCode, signIn, signOut } from '@/features/auth/api/auth-api';
import { authError } from '@/features/auth/api/auth-api';
import { authCopy } from '@/locales/auth';

const credentials = { email: 'admin@example.test', password: 'test-only' };
const identity = { id: fixtureId(1), name: 'Example Admin', email: credentials.email };

function csrf(cookie = 'unrelated=first; XSRF-TOKEN=token%2Bvalue%3D') {
  vi.stubGlobal('document', { cookie });
  return vi.spyOn(api, 'GET').mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a 401 session response renders the signed-out state through a null identity', async () => {
  const get = vi.spyOn(api, 'GET').mockResolvedValue({
    response: new Response(null, { status: 401 }),
  });
  const { signal } = new AbortController();
  await expect(readSession(signal)).resolves.toBeNull();
  expect(get).toHaveBeenCalledWith('/api/v1/auth/session', { signal });
});

test('session access denied remains a distinct failure', async () => {
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 403 }) });
  await expect(readSession()).rejects.toMatchObject({ status: 403 });
});

test('successful login resolves through the authoritative session read', async () => {
  const get = csrf().mockResolvedValueOnce({
    response: new Response(null, { status: 200 }), data: { data: identity },
  });
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 200 }) });
  await expect(signIn(credentials)).resolves.toEqual(identity);
  expect(get).toHaveBeenNthCalledWith(1, '/api/v1/auth/csrf');
  expect(post).toHaveBeenCalledWith('/api/v1/auth/login', {
    body: credentials, params: { header: { 'X-XSRF-TOKEN': 'token+value=' } },
  });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal: undefined });
});

test('active-session conflict does not adopt another tab as an interactive login success', async () => {
  const get = csrf();
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 409 }) });
  await expect(signIn(credentials)).resolves.toBe('session-already-active');
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/auth/csrf');
  expect(post).toHaveBeenCalledTimes(1);
});

test.each([
  [419, 'csrf'],
  [422, 'invalid'],
  [429, 'limited'],
] as const)('login status %i maps to localized copy without replaying the request', async (status, key) => {
  const get = csrf();
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });
  const error: unknown = await signIn(credentials).catch((failure: unknown) => failure);
  expect(error).toMatchObject({ status });
  expect(authError(error, 'signInFailed')).toBe(key);
  expect(authCopy.en[key]).not.toBe(authCopy.id[key]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);
});

test('login preserves an authoritative Retry-After without replaying the request', async () => {
  csrf();
  const post = vi.spyOn(api, 'POST').mockResolvedValue({
    response: new Response(null, { status: 429, headers: { 'Retry-After': '17' } }),
  });
  await expect(signIn(credentials)).rejects.toMatchObject({ status: 429, retryAfter: '17' });
  expect(post).toHaveBeenCalledOnce();
});

test.each(['', 'XSRF-TOKEN=', 'XSRF-TOKEN=%XX'])('missing or malformed CSRF cookie blocks login (%s)', async (cookie) => {
  csrf(cookie);
  const post = vi.spyOn(api, 'POST');
  await expect(signIn(credentials)).rejects.toMatchObject({ status: 419 });
  expect(post).not.toHaveBeenCalled();
});

test.each([204, 401])('logout status %i leaves the user signed out', async (status) => {
  csrf('XSRF-TOKEN=rotated%3D');
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(signOut(fixtureId(42))).resolves.toBeUndefined();
  expect(post).toHaveBeenCalledWith('/api/v1/auth/logout', {
    params: { header: { 'X-XSRF-TOKEN': 'rotated=', 'X-Expected-Account': fixtureId(42) } },
  });
});

test('logout only retries 419 after another explicit attempt, with fresh CSRF', async () => {
  const get = csrf().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
  const post = vi.spyOn(api, 'POST')
    .mockResolvedValueOnce({ response: new Response(null, { status: 419 }) })
    .mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
  await expect(signOut(fixtureId(42))).rejects.toMatchObject({ status: 419 });
  expect(post).toHaveBeenCalledTimes(1);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=fresh' });
  await expect(signOut(fixtureId(42))).resolves.toBeUndefined();
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenLastCalledWith('/api/v1/auth/logout', { params: { header: { 'X-XSRF-TOKEN': 'fresh', 'X-Expected-Account': fixtureId(42) } } });
});

test('a native challenge response waits for the authenticator and does not read an authenticated session', async () => {
  const get = csrf();
  vi.spyOn(api, 'POST').mockResolvedValue({
    response: new Response(null, { status: 200 }), data: { two_factor: true },
  });
  await expect(signIn(credentials)).resolves.toBe('authenticator-required');
  expect(get).toHaveBeenCalledTimes(1);
});

test('authenticator verification sends fresh CSRF and reads the authoritative admin session', async () => {
  const get = csrf().mockResolvedValueOnce({
    response: new Response(null, { status: 200 }), data: { data: identity },
  });
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status: 204 }) });
  const code = '012345'; // Mock form input, not an actual credential.
  await expect(completeAuthenticator(code)).resolves.toEqual(identity);
  expect(post).toHaveBeenCalledWith('/api/v1/auth/two-factor-challenge', {
    body: { code }, params: { header: { 'X-XSRF-TOKEN': 'token+value=' } },
  });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/auth/session', { signal: undefined });
});

test.each([401, 419, 422, 429])('challenge status %i is returned to the UI without automatic replay', async (status) => {
  const get = csrf();
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(completeAuthenticator('012345')).rejects.toMatchObject({ status });
  expect(get).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);
});

test('only an opted-in password challenge advertises recovery; redemption reads the authenticated session', async () => {
  const get = csrf()
    .mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
    .mockResolvedValueOnce({ response: new Response(null, { status: 200 }), data: { data: identity } });
  const post = vi.spyOn(api, 'POST')
    .mockResolvedValueOnce({
      response: new Response(null, { status: 200 }), data: { two_factor: true, recovery_code_available: true },
    })
    .mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
  await expect(signIn(credentials)).resolves.toBe('recovery-available');
  expect(get).toHaveBeenCalledTimes(1);
  const code = 'abcdefghij-klmnopqrst';
  await expect(redeemRecoveryCode(code)).resolves.toEqual(identity);
  expect(post).toHaveBeenLastCalledWith('/api/v1/auth/two-factor-recovery', {
    body: { recovery_code: code }, params: { header: { 'X-XSRF-TOKEN': 'token+value=' } },
  });
});
