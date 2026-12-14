import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { readSession, signIn, signOut } from './auth-api';
import { authCopy, authError } from './auth-copy';

const credentials = { email: 'admin@example.test', password: 'test-only' };
const identity = { id: 1, name: 'Example Admin', email: credentials.email };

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
  expect(get).toHaveBeenCalledWith('/api/v1/identity/session', { signal });
});

test('session access denied remains a distinct failure', async () => {
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 403 }) });
  await expect(readSession()).rejects.toMatchObject({ status: 403 });
});

test.each([200, 409])('login status %i resolves through the authoritative session read', async (status) => {
  const get = csrf().mockResolvedValueOnce({
    response: new Response(null, { status: 200 }), data: { data: identity },
  });
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(signIn(credentials)).resolves.toEqual(identity);
  expect(get).toHaveBeenNthCalledWith(1, '/api/v1/identity/csrf');
  expect(post).toHaveBeenCalledWith('/api/v1/identity/login', {
    body: credentials, headers: { 'X-XSRF-TOKEN': 'token+value=' },
  });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/identity/session', { signal: undefined });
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

test.each(['', 'XSRF-TOKEN=', 'XSRF-TOKEN=%XX'])('missing or malformed CSRF cookie blocks login (%s)', async (cookie) => {
  csrf(cookie);
  const post = vi.spyOn(api, 'POST');
  await expect(signIn(credentials)).rejects.toMatchObject({ status: 419 });
  expect(post).not.toHaveBeenCalled();
});

test.each([204, 401])('logout status %i leaves the user signed out', async (status) => {
  csrf('XSRF-TOKEN=rotated%3D');
  const post = vi.spyOn(api, 'POST').mockResolvedValue({ response: new Response(null, { status }) });
  await expect(signOut()).resolves.toBeUndefined();
  expect(post).toHaveBeenCalledWith('/api/v1/identity/logout', {
    headers: { 'X-XSRF-TOKEN': 'rotated=' },
  });
});

test('logout only retries 419 after another explicit attempt, with fresh CSRF', async () => {
  const get = csrf().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
  const post = vi.spyOn(api, 'POST')
    .mockResolvedValueOnce({ response: new Response(null, { status: 419 }) })
    .mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });
  await expect(signOut()).rejects.toMatchObject({ status: 419 });
  expect(post).toHaveBeenCalledTimes(1);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=fresh' });
  await expect(signOut()).resolves.toBeUndefined();
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenLastCalledWith('/api/v1/identity/logout', { headers: { 'X-XSRF-TOKEN': 'fresh' } });
});
