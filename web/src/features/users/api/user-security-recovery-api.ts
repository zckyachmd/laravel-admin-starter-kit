import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';

export async function readUserSecurityRecovery(user: number, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/users/{user}/security-recovery', { params: { path: { user } }, signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (typeof data?.data.can_resend_verification !== 'boolean') throw new InvalidApiResponse();
  return data.data;
}

export async function requestUserVerificationEmail(user: number, accountId: number, signal: AbortSignal) {
  requireWorkspaceConnection();
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  signal.throwIfAborted();
  requireWorkspaceConnection();
  const { response } = await api.POST('/api/v1/users/{user}/security-recovery/resend-verification', {
    params: { path: { user }, header }, body: {}, signal,
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}
