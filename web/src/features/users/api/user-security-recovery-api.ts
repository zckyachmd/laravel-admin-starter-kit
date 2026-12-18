import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/generated/v1';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';

export async function readUserSecurityRecovery(user: string, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/users/{user}/security-recovery', { params: { path: { user } }, signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (typeof data?.data?.can_resend_verification !== 'boolean') throw new InvalidApiResponse();
  return data.data;
}

export async function requestUserVerificationEmail(user: string, accountId: string, signal: AbortSignal, reason?: string) {
  requireWorkspaceConnection();
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  signal.throwIfAborted();
  requireWorkspaceConnection();
  const { response } = await api.POST('/api/v1/users/{user}/security-recovery/resend-verification', {
    params: { path: { user }, header }, body: reason ? { reason } : {}, signal,
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export type FactorApproval = components['schemas']['UserFactorRecoveryApproval'];
export type RecoveryFactor = FactorApproval['factor'];
export type FactorRemoval = components['schemas']['DisableUserSignInFactorRequest'];

async function proofHeaders(accountId: string, signal: AbortSignal) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  signal.throwIfAborted();
  return header;
}

export async function requestFactorApproval(user: string, factor: RecoveryFactor, accountId: string, signal: AbortSignal, reason?: string) {
  const { response, data } = await api.POST('/api/v1/users/{user}/security-recovery/requests', {
    params: { path: { user }, header: await proofHeaders(accountId, signal) }, body: { factor, ...(reason ? { reason } : {}) }, signal,
  });
  if (response.status !== 202) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data?.data || data.data.factor !== factor) throw new InvalidApiResponse();
  return data.data;
}

export async function checkFactorApproval(user: string, factor: RecoveryFactor, approval: string, accountId: string, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/users/{user}/security-recovery/requests/{approval}/{factor}', {
    params: { path: { user, approval, factor }, header: { 'X-Expected-Account': String(accountId) } }, signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (data?.data?.id !== approval || data.data.factor !== factor) throw new InvalidApiResponse();
  return data.data;
}

export async function completeFactorRecovery(user: string, factor: RecoveryFactor, body: FactorRemoval, accountId: string, signal: AbortSignal) {
  const path = factor === 'passkeys' ? '/api/v1/users/{user}/security-recovery/disable-passkeys' : '/api/v1/users/{user}/security-recovery/disable-totp';
  const { response } = await api.POST(path, {
    params: { path: { user }, header: await proofHeaders(accountId, signal) }, body, signal,
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}
