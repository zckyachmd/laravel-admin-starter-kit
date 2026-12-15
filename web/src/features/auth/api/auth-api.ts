import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';

export type Identity = operations['readAuthSession']['responses'][200]['content']['application/json']['data'];
type Credentials = operations['signIn']['requestBody']['content']['application/json'];

export class IdentityError extends Error {
  constructor(readonly status: number) {
    super(`Identity request failed (${status})`);
  }
}

export class PortalAccessDenied extends IdentityError {
  constructor() { super(403); }
}

export async function csrfHeaders(signal?: AbortSignal) {
  const { response } = await (signal
    ? api.GET('/api/v1/auth/csrf', { signal })
    : api.GET('/api/v1/auth/csrf'));
  if (response.status !== 204) throw new IdentityError(response.status);

  const cookie = document.cookie.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('XSRF-TOKEN='));
  try {
    const token = decodeURIComponent(cookie?.slice('XSRF-TOKEN='.length) ?? '');
    if (token) return { 'X-XSRF-TOKEN': token };
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  throw new IdentityError(419);
}

export async function readSession(signal?: AbortSignal): Promise<Identity | null> {
  const { response, data } = await api.GET('/api/v1/auth/session', { signal });
  if (response.status === 401) return null;
  if (response.status === 403) throw new PortalAccessDenied();
  if (response.status === 200 && data) return data.data;
  throw new IdentityError(response.status);
}

export async function signIn(body: Credentials) {
  const { data, response } = await api.POST('/api/v1/auth/login', {
    body,
    headers: await csrfHeaders(),
  });
  if (response.status !== 200 && response.status !== 409) {
    throw new IdentityError(response.status);
  }
  if (data?.two_factor === true) return data.recovery_code_available === true
    ? 'recovery-available' as const : 'authenticator-required' as const;
  return readSession();
}

export async function completeAuthenticator(code: string) {
  const { response } = await api.POST('/api/v1/auth/two-factor-challenge', {
    body: { code },
    headers: await csrfHeaders(),
  });
  if (response.status !== 204) throw new IdentityError(response.status);
  return readSession();
}

export async function redeemRecoveryCode(recoveryCode: string) {
  const { response } = await api.POST('/api/v1/auth/two-factor-recovery', {
    body: { recovery_code: recoveryCode }, headers: await csrfHeaders(),
  });
  if (response.status !== 204) throw new IdentityError(response.status);
  return readSession();
}

export async function signOut() {
  let headers: Awaited<ReturnType<typeof csrfHeaders>>;
  try {
    headers = await csrfHeaders();
  } catch (error) {
    if (error instanceof IdentityError && error.status === 401) return;
    throw error;
  }
  const { response } = await api.POST('/api/v1/auth/logout', { headers });
  if (response.status !== 204 && response.status !== 401) {
    throw new IdentityError(response.status);
  }
}

type Failure = 'authenticatorFailed' | 'checkFailed' | 'signInFailed' | 'signOutFailed';

export function authError<Fallback extends Failure | 'saveFailed'>(error: unknown, fallback: Fallback) {
  switch (error instanceof IdentityError ? error.status : undefined) {
    case 403: return 'forbidden';
    case 419: return 'csrf';
    case 422: return 'invalid';
    case 429: return 'limited';
    default: return fallback;
  }
}
