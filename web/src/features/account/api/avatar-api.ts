import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError } from '@/lib/api/errors';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

const avatarPath = '/api/v1/account/avatar';

export async function fetchAvatar(accountId: string, signal: AbortSignal) {
  const response = await fetchWithApiTelemetry(avatarPath, {
    signal, credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'image/png', 'X-Expected-Account': String(accountId) },
  });
  if (response.status === 404) return;
  if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'image/png') throw new ApiHttpError(response.status);
  return await response.blob();
}

export async function writeAvatar(accountId: string, avatar?: Blob, signal?: AbortSignal) {
  const headers = { Accept: 'application/json', 'X-Expected-Account': String(accountId), ...await csrfHeaders(signal) };
  const body = avatar ? new FormData() : undefined;
  if (avatar) body?.append('avatar', avatar, 'avatar.png');
  requireWorkspaceConnection();
  const response = await fetchWithApiTelemetry(avatarPath, { method: avatar ? 'POST' : 'DELETE', headers, body, signal, credentials: 'same-origin' });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}
