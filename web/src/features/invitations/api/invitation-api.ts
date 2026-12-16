import { ApiHttpError } from '@/lib/api/errors';
import { parseLocale } from '@/locales';
import type { paths } from '../../../lib/api/generated/v1';
import { csrfHeaders } from '../../auth';
import { workspacePaths } from '../../../app/portal-paths';

type IssueBody = paths['/api/v1/users/{user}/invitation']['post']['requestBody']['content']['application/json'];
type AcceptBody = paths['/api/v1/auth/accept-invitation']['post']['requestBody']['content']['application/json'];
export type InvitationChannel = IssueBody['channel'];
type NewPassword = Omit<AcceptBody, 'token'>;

export function invitationToken(hash: string): string | undefined {
  const [token, ...duplicates] = new URLSearchParams(hash.slice(1)).getAll('token');
  return token && !duplicates.length && /^[0-9a-f]{64}$/.test(token) ? token : undefined;
}

export function consumeInvitationLocation(location: Pick<Location, 'pathname' | 'search' | 'hash'>, history: Pick<History, 'state' | 'replaceState'>, path: string = workspacePaths.invitation) {
  if (location.pathname.replace(/\/$/, '') !== path) return undefined;
  const token = invitationToken(location.hash);
  const language = parseLocale(new URLSearchParams(location.search).get('lang'));
  const search = language ? `?lang=${language}` : '';
  if (location.hash || location.search !== search) history.replaceState(history.state, '', location.pathname + search);
  return token;
}

function safeInvitationUrl(value: unknown, origin: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value, origin);
    const language = parseLocale(url.searchParams.get('lang'));
    if (url.origin !== origin || url.pathname !== workspacePaths.invitation
      || url.username || url.password || !invitationToken(url.hash)) return undefined;
    url.search = language ? `?lang=${language}` : '';
    const token = invitationToken(url.hash);
    if (!token) return undefined;
    url.hash = new URLSearchParams({ token }).toString();
    return url.toString();
  } catch {
    return undefined;
  }
}

export async function postInvitation(path: string, body: object, signal?: AbortSignal) {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...await csrfHeaders(signal) },
    body: JSON.stringify(body),
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal,
  });
}

export async function issueInvitation(userId: number, channel: InvitationChannel, signal?: AbortSignal) {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new ApiHttpError(400);
  const response = await postInvitation(`/api/v1/users/${userId}/invitation`, { channel }, signal);
  if (response.status !== 201) throw new ApiHttpError(response.status);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !payload.data || typeof payload.data !== 'object'
    || !('expires_at' in payload.data) || typeof payload.data.expires_at !== 'string') throw new ApiHttpError(502);
  const expiresAt = Date.parse(payload.data.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new ApiHttpError(502);

  // The email channel must never reveal a link to the operator.
  if (channel === 'email') {
    const delivery = 'delivery' in payload.data ? payload.data.delivery : undefined;
    return { expiresAt, delivery: delivery === 'preview_log' || delivery === 'email' ? delivery : undefined } as const;
  }
  const url = safeInvitationUrl('url' in payload.data ? payload.data.url : undefined, window.location.origin);
  if (!url) throw new ApiHttpError(502);
  return { expiresAt, url } as const;
}

export class InvitationAcceptanceError extends ApiHttpError {
  constructor(status: number, readonly field?: 'token' | 'password') {
    super(status);
  }
}

export async function acceptInvitation(token: string, password: NewPassword, signal?: AbortSignal) {
  const response = await postInvitation('/api/v1/auth/accept-invitation', {
    token,
    password: password.password,
    password_confirmation: password.password_confirmation,
  }, signal);
  if (response.status === 204) return;
  let field: 'token' | 'password' | undefined;
  if (response.status === 422) {
    const payload: unknown = await response.json().catch(() => undefined);
    if (payload && typeof payload === 'object' && 'errors' in payload && payload.errors && typeof payload.errors === 'object') {
      if ('token' in payload.errors) field = 'token';
      else if ('password' in payload.errors || 'password_confirmation' in payload.errors) field = 'password';
    }
  }
  throw new InvitationAcceptanceError(response.status, field);
}
