import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { api } from '@/lib/api/client';
import { isPublicEntityId } from '@/lib/public-entity-id';
import type { DecisionContext, InvitationDecision } from '../components/invitation-decision';

const statusValues = ['pending', 'accepted', 'declined', 'expired', 'revoked', 'unavailable'] as const;
type Status = typeof statusValues[number];
export type InAppInvitation = DecisionContext & { id: string; status: Status };

export function parseInvitation(value: unknown): InAppInvitation {
  if (!value || typeof value !== 'object' || !('id' in value) || !isPublicEntityId(value.id)
    || !('team_name' in value) || typeof value.team_name !== 'string' || !value.team_name.trim()
    || !('expires_at' in value) || typeof value.expires_at !== 'string' || !Number.isFinite(Date.parse(value.expires_at))
    || !('status' in value) || typeof value.status !== 'string') throw new InvalidApiResponse();
  const status = statusValues.find((item) => item === value.status);
  if (!status) throw new InvalidApiResponse();
  const inviterName = 'inviter_name' in value && typeof value.inviter_name === 'string' && value.inviter_name.trim() ? value.inviter_name : undefined;
  return { id: value.id, team_name: value.team_name, expires_at: value.expires_at, status, inviter_name: inviterName };
}

function requiredStatus(response: Response, expected: number) {
  if (response.status !== expected) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export async function readPendingInvitations(accountId: string, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/auth/team-invitations/in-app', {
    signal, cache: 'no-store', params: { header: { 'X-Expected-Account': accountId } },
  });
  requiredStatus(response, 200);
  if (!Array.isArray(data?.data)) throw new InvalidApiResponse();
  return data.data.map(parseInvitation).filter((item) => item.status === 'pending');
}

export async function readInAppInvitation(id: string, accountId: string, signal: AbortSignal) {
  if (!isPublicEntityId(id)) throw new InvalidApiResponse();
  const { response, data } = await api.GET('/api/v1/auth/team-invitations/in-app/{invitation}', {
    signal, cache: 'no-store', params: { path: { invitation: id }, header: { 'X-Expected-Account': accountId } },
  });
  requiredStatus(response, 200);
  const item = parseInvitation(data?.data);
  if (item.id !== id) throw new InvalidApiResponse();
  return item;
}

export async function decideInAppInvitation(id: string, accountId: string, decision: InvitationDecision, signal: AbortSignal) {
  if (!isPublicEntityId(id)) throw new InvalidApiResponse();
  const { response } = await api.POST('/api/v1/auth/team-invitations/in-app/{invitation}/{decision}', {
    signal, cache: 'no-store', params: { path: { invitation: id, decision }, header: {
      ...await csrfHeaders(signal), 'X-Expected-Account': accountId,
    } },
  });
  requiredStatus(response, 204);
}
