import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';

export type SessionControl = { can_end_all: boolean; requires_totp: boolean; active_sessions: number | null };

export function sessionControl(detail: unknown): SessionControl | undefined {
  if (!detail || typeof detail !== 'object' || !('session_control' in detail)) return;
  const control = detail.session_control;
  if (!control || typeof control !== 'object' || !('can_end_all' in control) || typeof control.can_end_all !== 'boolean'
    || !('requires_totp' in control) || typeof control.requires_totp !== 'boolean') return;
  const raw = 'active_sessions' in control ? control.active_sessions : undefined;
  const active_sessions = typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
  return { can_end_all: control.can_end_all, requires_totp: control.requires_totp, active_sessions };
}

export function safePasskeyCount(security: unknown): number | undefined {
  if (!security || typeof security !== 'object' || !('passkey_count' in security)) return;
  const value = security.passkey_count;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
}

export async function endUserSessions(user: number, accountId: number,
  body: operations['endUserSessions']['requestBody']['content']['application/json'], signal: AbortSignal) {
  requireWorkspaceConnection();
  const csrf = await csrfHeaders(signal);
  signal.throwIfAborted();
  requireWorkspaceConnection();
  const { response, data } = await api.POST('/api/v1/users/{user}/sessions/end-all', {
    params: { path: { user }, header: { ...csrf, 'X-Expected-Account': String(accountId) } }, body, signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  const count = data?.data.sessions_ended;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new InvalidApiResponse();
  return count;
}
