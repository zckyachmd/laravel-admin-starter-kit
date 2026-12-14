import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';

export type AccountSession = operations['listAccountSessions']['responses'][200]['content']['application/json']['data'][number];
type RevokeSession = operations['revokeAccountSession']['requestBody']['content']['application/json'];

export async function listAccountSessions(signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/account/sessions', { signal });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data.data;
}

export async function revokeAccountSession(body: RevokeSession) {
  try {
    const { response } = await api.POST('/api/v1/account/sessions/revoke', {
      body,
      headers: await csrfHeaders(),
    });
    if (response.status !== 204) throw new IdentityError(response.status);
  } catch (error) {
    if (error instanceof IdentityError && error.status === 419 && await readSession() === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
