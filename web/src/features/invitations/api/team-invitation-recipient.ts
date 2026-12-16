import { ApiHttpError } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

export type TeamInvitationContext = { team_name: string; expires_at: string };

async function postInvitation(path: string, body: { token: string }, signal: AbortSignal) {
  return fetchWithApiTelemetry(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...await csrfHeaders(signal) },
    body: JSON.stringify(body),
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal,
  });
}

export async function readTeamInvitation(token: string, signal: AbortSignal): Promise<TeamInvitationContext> {
  const response = await postInvitation('/api/v1/auth/team-invitations/context', { token }, signal);
  if (response.status !== 200) throw new ApiHttpError(response.status);
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('data' in body) || !body.data || typeof body.data !== 'object'
    || !('team_name' in body.data) || typeof body.data.team_name !== 'string' || !body.data.team_name.trim()
    || !('expires_at' in body.data) || typeof body.data.expires_at !== 'string' || !Number.isFinite(Date.parse(body.data.expires_at))) {
    throw new ApiHttpError(502);
  }
  return { team_name: body.data.team_name, expires_at: body.data.expires_at };
}

export async function decideTeamInvitation(token: string, decision: 'accept' | 'decline', signal: AbortSignal): Promise<void> {
  const response = await postInvitation(`/api/v1/auth/team-invitations/${decision}`, { token }, signal);
  if (response.status !== 204) throw new ApiHttpError(response.status);
}
