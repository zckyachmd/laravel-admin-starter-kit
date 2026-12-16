import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';

export type AccountSession = operations['listAccountSessions']['responses'][200]['content']['application/json']['data'][number];
type RevokeSession = operations['revokeAccountSession']['requestBody']['content']['application/json'];

export async function listAccountSessions(signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/account/sessions', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function revokeAccountSession(body: RevokeSession) {
  try {
    const { response } = await api.POST('/api/v1/account/sessions/revoke', {
      body,
      params: { header: await csrfHeaders() },
    });
    if (response.status !== 204) throw new ApiHttpError(response.status);
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 419 && await sessionConfirmedExpired()) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}
