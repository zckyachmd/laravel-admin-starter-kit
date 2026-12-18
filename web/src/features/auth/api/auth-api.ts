import { isPublicEntityId } from '@/lib/public-entity-id';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';

export type Identity = operations['readAuthSession']['responses'][200]['content']['application/json']['data'];
export type IdentityPatch = Partial<Omit<Identity, 'id'>>;
type Credentials = operations['signIn']['requestBody']['content']['application/json'];

export class PortalAccessDenied extends ApiHttpError {
  constructor(public readonly accountId?: string) { super(403); }
}

export async function readSession(signal?: AbortSignal): Promise<Identity | null> {
  return (await readSessionDetails(signal))?.data ?? null;
}

export async function sessionConfirmedExpired(signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false;
  try {
    return await readSession(signal) === null;
  } catch {
    // A timeout, denied route or network failure is not proof that the session expired.
    return false;
  }
}

export async function readSessionDetails(signal?: AbortSignal, includePreferences = false) {
  const result = await readAuthSessionState(signal, includePreferences);
  return result && 'data' in result ? result : null;
}

export async function readAuthSessionState(signal?: AbortSignal, includePreferences = false) {
  const params = includePreferences ? { header: { Prefer: 'include-account-preferences' as const } } : undefined;
  const { response, data, error } = await api.GET('/api/v1/auth/session', { signal, params });
  if (response.status === 401) {
    return error && 'two_factor' in error && error.two_factor === true && typeof error.recovery_code_available === 'boolean'
      ? { twoFactor: true as const, recoveryAvailable: error.recovery_code_available }
      : null;
  }
  if (response.status === 403) {
    const id = error && 'account_id' in error ? error.account_id : undefined;
    throw new PortalAccessDenied(isPublicEntityId(id) ? id : undefined);
  }
  if (response.status === 200) {
    if (!data || !isPublicEntityId(data.data?.id)) throw new InvalidApiResponse();
    return data;
  }
  throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export async function signIn(body: Credentials) {
  const { data, response } = await api.POST('/api/v1/auth/login', {
    body,
    params: { header: await csrfHeaders() },
  });
  if (response.status === 409) return 'session-already-active' as const;
  if (response.status !== 200) {
    throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  }
  if (data?.two_factor === true) return data.recovery_code_available === true
    ? 'recovery-available' as const : 'authenticator-required' as const;
  return readSession();
}

export async function cancelAuthenticator() {
  const { response } = await api.POST('/api/v1/auth/two-factor-challenge/cancel', {
    params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export async function completeAuthenticator(code: string) {
  const { response } = await api.POST('/api/v1/auth/two-factor-challenge', {
    body: { code },
    params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  return readSession();
}

export async function redeemRecoveryCode(recoveryCode: string) {
  const { response } = await api.POST('/api/v1/auth/two-factor-recovery', {
    body: { recovery_code: recoveryCode }, params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  return readSession();
}

export async function signOut(accountId: string) {
  let headers: Awaited<ReturnType<typeof csrfHeaders>>;
  try {
    headers = await csrfHeaders();
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 401) return;
    throw error;
  }
  const { response } = await api.POST('/api/v1/auth/logout', { params: { header: { ...headers, 'X-Expected-Account': String(accountId) } } });
  if (response.status !== 204 && response.status !== 401) {
    throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  }
}

type Failure = 'authenticatorCancelFailed' | 'authenticatorFailed' | 'checkFailed' | 'signInFailed' | 'signOutFailed';

export function authError<Fallback extends Failure | 'saveFailed'>(error: unknown, fallback: Fallback) {
  switch (error instanceof ApiHttpError ? error.status : undefined) {
    case 403: return 'forbidden';
    case 419: return 'csrf';
    case 422: return 'invalid';
    case 429: return 'limited';
    default: return fallback;
  }
}
